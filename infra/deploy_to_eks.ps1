$Region = "ap-south-1"
$AccountId = "787182418761"
$ClusterName = "smartretailx-cluster"

Write-Host "=== SmartRetailX EKS Deployment ===" -ForegroundColor Cyan

# 1. Ensure kubectl is connected to the right cluster
Write-Host "`n[1/6] Updating kubeconfig for EKS cluster..."
aws eks update-kubeconfig --name $ClusterName --region $Region

# 2. Create real SQS queues on AWS
Write-Host "`n[2/6] Creating SQS queues on AWS..."
aws sqs create-queue --queue-name catalogue-queue --region $Region 2>$null
aws sqs create-queue --queue-name inventory-queue --region $Region 2>$null
aws sqs create-queue --queue-name order-queue     --region $Region 2>$null
Write-Host "   Queues ready."

# 3. Create real SNS topic on AWS
Write-Host "`n[3/6] Creating SNS topic on AWS..."
$TopicArn = (aws sns create-topic --name smartretailx-events --region $Region --query TopicArn --output text)
Write-Host "   Topic ARN: $TopicArn"

# 4. Subscribe queues to SNS topic
Write-Host "`n[4/6] Subscribing SQS queues to SNS topic..."
$CatalogueQueueArn = (aws sqs get-queue-attributes --queue-url "https://sqs.${Region}.amazonaws.com/${AccountId}/catalogue-queue" --attribute-names QueueArn --query Attributes.QueueArn --output text --region $Region)
$InventoryQueueArn = (aws sqs get-queue-attributes --queue-url "https://sqs.${Region}.amazonaws.com/${AccountId}/inventory-queue" --attribute-names QueueArn --query Attributes.QueueArn --output text --region $Region)
$OrderQueueArn     = (aws sqs get-queue-attributes --queue-url "https://sqs.${Region}.amazonaws.com/${AccountId}/order-queue"     --attribute-names QueueArn --query Attributes.QueueArn --output text --region $Region)
aws sns subscribe --topic-arn $TopicArn --protocol sqs --notification-endpoint $CatalogueQueueArn --region $Region | Out-Null
aws sns subscribe --topic-arn $TopicArn --protocol sqs --notification-endpoint $InventoryQueueArn --region $Region | Out-Null
aws sns subscribe --topic-arn $TopicArn --protocol sqs --notification-endpoint $OrderQueueArn     --region $Region | Out-Null
Write-Host "   Subscriptions set up."

# 5. Create DynamoDB orders table
Write-Host "`n[5/6] Creating DynamoDB orders table..."
aws dynamodb create-table `
  --table-name smartretailx-orders `
  --attribute-definitions AttributeName=orderId,AttributeType=S `
  --key-schema AttributeName=orderId,KeyType=HASH `
  --billing-mode PAY_PER_REQUEST `
  --region $Region 2>$null
Write-Host "   DynamoDB table ready."

# 6. Deploy to Kubernetes
Write-Host "`n[6/6] Deploying to Kubernetes..."
$K8sDir = Join-Path $PSScriptRoot "..\k8s"

# Patch secrets.yaml with actual AWS keys
$AccessKey = aws configure get aws_access_key_id
$SecretKey = aws configure get aws_secret_access_key

(Get-Content "$K8sDir\secrets.yaml") `
  -replace "REPLACE_WITH_YOUR_ACCESS_KEY_ID", $AccessKey `
  -replace "REPLACE_WITH_YOUR_SECRET_ACCESS_KEY", $SecretKey |
  Set-Content "$K8sDir\secrets.yaml"

# Apply all manifests in order
kubectl apply -f "$K8sDir\postgres-init-configmap.yaml"
kubectl apply -f "$K8sDir\configmap.yaml"
kubectl apply -f "$K8sDir\secrets.yaml"
kubectl apply -f "$K8sDir\postgres.yaml"
kubectl apply -f "$K8sDir\catalogue-deployment.yaml"
kubectl apply -f "$K8sDir\catalogue-service.yaml"
kubectl apply -f "$K8sDir\inventory-deployment.yaml"
kubectl apply -f "$K8sDir\inventory-service.yaml"
kubectl apply -f "$K8sDir\order-deployment.yaml"
kubectl apply -f "$K8sDir\order-service.yaml"
kubectl apply -f "$K8sDir\payment-deployment.yaml"
kubectl apply -f "$K8sDir\payment-service.yaml"
kubectl apply -f "$K8sDir\dashboard.yaml"
kubectl apply -f "$K8sDir\ingress.yaml"
kubectl apply -f "$K8sDir\hpa.yaml"

Write-Host "`n=== Deployment complete! ===" -ForegroundColor Green
Write-Host "Waiting for pods to start (30s)..."
Start-Sleep -Seconds 30

kubectl get pods
Write-Host "`nGetting Load Balancer address..."
kubectl get ingress
kubectl get svc
