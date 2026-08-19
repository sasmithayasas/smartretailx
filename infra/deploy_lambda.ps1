$Region = "ap-south-1"
$AccountId = "787182418761"
$LambdaName = "smartretailx-notification-service"
$RoleName = "smartretailx-lambda-exec-role"
$TopicArn = "arn:aws:sns:${Region}:${AccountId}:smartretailx-events"

Write-Host "=== Deploying AWS Lambda & CloudWatch Monitoring ===" -ForegroundColor Cyan

# 1. Create IAM Role for Lambda
Write-Host "`n[1/6] Creating IAM Role for Lambda..."
$AssumeRolePolicy = @"
{
    "Version": "2012-10-17",
    "Statement": [
        {
            "Effect": "Allow",
            "Principal": { "Service": "lambda.amazonaws.com" },
            "Action": "sts:AssumeRole"
        }
    ]
}
"@
$AssumeRolePolicy | Out-File -FilePath assume-role.json -Encoding utf8

$RoleExists = (aws iam get-role --role-name $RoleName 2>&1) -match "NoSuchEntity"
if ($RoleExists) {
    aws iam create-role --role-name $RoleName --assume-role-policy-document file://assume-role.json
}
aws iam attach-role-policy --role-name $RoleName --policy-arn "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
aws iam attach-role-policy --role-name $RoleName --policy-arn "arn:aws:iam::aws:policy/AmazonSESFullAccess"

Start-Sleep -Seconds 10 # Wait for IAM role to propagate

# 2. Package and Deploy Lambda
Write-Host "`n[2/6] Packaging and deploying Lambda..."
cd ../services/notification-lambda
Compress-Archive -Path * -DestinationPath notification-lambda.zip -Force

$LambdaExists = (aws lambda get-function --function-name $LambdaName --region $Region 2>&1) -match "ResourceNotFoundException"
if ($LambdaExists) {
    aws lambda create-function --function-name $LambdaName `
        --runtime nodejs20.x --role "arn:aws:iam::${AccountId}:role/${RoleName}" `
        --handler index.handler --zip-file fileb://notification-lambda.zip `
        --region $Region --timeout 15 `
        --environment "Variables={ADMIN_EMAIL=admin@yasasretail.cfd,FROM_EMAIL=noreply@yasasretail.cfd}"
} else {
    aws lambda update-function-code --function-name $LambdaName --zip-file fileb://notification-lambda.zip --region $Region
}

# 3. Subscribe Lambda to SNS Topic
Write-Host "`n[3/6] Granting SNS permission and Subscribing..."
aws lambda add-permission --function-name $LambdaName --statement-id AllowSNSInvoke --action "lambda:InvokeFunction" --principal sns.amazonaws.com --source-arn $TopicArn --region $Region 2>$null
aws sns subscribe --topic-arn $TopicArn --protocol lambda --notification-endpoint "arn:aws:lambda:${Region}:${AccountId}:function:${LambdaName}" --region $Region 2>$null

# 4. Create CloudWatch Alarm for Lambda Errors
Write-Host "`n[4/6] Creating CloudWatch Alarm..."
aws cloudwatch put-metric-alarm --alarm-name "SmartRetailX-Notification-Errors" `
    --metric-name "Errors" --namespace "AWS/Lambda" `
    --statistic "Sum" --period 60 --threshold 1 --comparison-operator "GreaterThanThreshold" `
    --evaluation-periods 1 --alarm-actions $TopicArn `
    --dimensions "Name=FunctionName,Value=${LambdaName}" --region $Region

# 5. Create CloudWatch Dashboard
Write-Host "`n[5/6] Creating CloudWatch Dashboard..."
$DashboardBody = @"
{
    "widgets": [
        {
            "type": "metric",
            "x": 0, "y": 0, "width": 12, "height": 6,
            "properties": {
                "metrics": [
                    [ "AWS/Lambda", "Invocations", "FunctionName", "$LambdaName" ],
                    [ ".", "Errors", ".", "." ]
                ],
                "view": "timeSeries",
                "stacked": false,
                "region": "$Region",
                "title": "Lambda Executions & Errors"
            }
        },
        {
            "type": "metric",
            "x": 12, "y": 0, "width": 12, "height": 6,
            "properties": {
                "metrics": [
                    [ "AWS/SNS", "NumberOfMessagesPublished", "TopicName", "smartretailx-events" ]
                ],
                "view": "timeSeries",
                "stacked": false,
                "region": "$Region",
                "title": "SNS Event Bus Traffic"
            }
        }
    ]
}
"@

$DashboardBody | Out-File -FilePath dashboard.json -Encoding utf8
aws cloudwatch put-dashboard --dashboard-name "SmartRetailX-System-Health" --dashboard-body file://dashboard.json --region $Region

Write-Host "`n=== Deployment Complete! ===" -ForegroundColor Green
