$ErrorActionPreference = "Stop"
$Region = "ap-south-1"
$Domain = "yasasretail.cfd"

Write-Host "=== Deploying API Gateway & SES ===" -ForegroundColor Cyan

# 1. SES Domain Verification
Write-Host "`n[1/4] Verifying Domain in SES..."
$HostedZoneId = (aws route53 list-hosted-zones-by-name --dns-name $Domain --query "HostedZones[0].Id" --output text).Replace("/hostedzone/", "")

$VerifyDomain = aws ses verify-domain-identity --domain $Domain | ConvertFrom-Json
$VerifyDkim = aws ses verify-domain-dkim --domain $Domain | ConvertFrom-Json

$Changes = @()
$Changes += @{
    Action = "UPSERT"
    ResourceRecordSet = @{
        Name = "_amazonses.$Domain"
        Type = "TXT"
        TTL = 300
        ResourceRecords = @( @{ Value = "`"$($VerifyDomain.VerificationToken)`"" } )
    }
}

foreach ($Token in $VerifyDkim.DkimTokens) {
    $Changes += @{
        Action = "UPSERT"
        ResourceRecordSet = @{
            Name = "$Token._domainkey.$Domain"
            Type = "CNAME"
            TTL = 300
            ResourceRecords = @( @{ Value = "$Token.dkim.amazonses.com" } )
        }
    }
}

$ChangeBatch = @{ Comment = "SES Verification"; Changes = $Changes } | ConvertTo-Json -Depth 5
[IO.File]::WriteAllText("$PWD\ses-dns.json", $ChangeBatch)
aws route53 change-resource-record-sets --hosted-zone-id $HostedZoneId --change-batch file://ses-dns.json > $null
Write-Host "SES DNS records added."

# 2. Find ACM Certificate
Write-Host "`n[2/4] Finding ACM Certificate..."
$CertArn = aws acm list-certificates --region $Region --query "CertificateSummaryList[?DomainName=='$Domain'].CertificateArn | [0]" --output text
Write-Host "Using Cert ARN: $CertArn"

# 3. Create HTTP API
Write-Host "`n[3/4] Creating API Gateway HTTP API..."
# Check if API exists
$ApiId = aws apigatewayv2 get-apis --region $Region --query "Items[?Name=='smartretailx-api'].ApiId | [0]" --output text
if (-not $ApiId -or $ApiId -eq "None") {
    $ApiId = aws apigatewayv2 create-api --name "smartretailx-api" --protocol-type HTTP --region $Region --query "ApiId" --output text
    $StageId = aws apigatewayv2 create-stage --api-id $ApiId --stage-name '$default' --auto-deploy --region $Region --query "StageName" --output text
}

# 4. Map Services
Write-Host "`n[4/4] Mapping Microservices to API Gateway..."
$Services = @("catalogue", "order", "inventory", "payment")
$DnsChanges = @()

foreach ($Svc in $Services) {
    $SubDomain = "$Svc.$Domain"
    $ElbHost = (aws route53 list-resource-record-sets --hosted-zone-id $HostedZoneId --query "ResourceRecordSets[?Name=='$SubDomain.'].ResourceRecords[0].Value" --output text)
    
    if (-not $ElbHost -or $ElbHost -match "execute-api") {
        Write-Host "Skipping $Svc - ELB hostname not found or already on API Gateway ($ElbHost)."
        continue
    }

    Write-Host "Mapping $Svc ($ElbHost) -> API Gateway"

    # Check if domain exists
    $DomainQuery = aws apigatewayv2 get-domain-name --domain-name $SubDomain --region $Region 2>&1
    if ($DomainQuery -match "NotFoundException") {
        # Sleep to avoid TooManyRequestsException
        Start-Sleep -Seconds 20
        $CustomDomain = aws apigatewayv2 create-domain-name --domain-name $SubDomain --domain-name-configurations "CertificateArn=$CertArn,EndpointType=REGIONAL" --region $Region | ConvertFrom-Json
        $ApiGatewayHost = $CustomDomain.DomainNameConfigurations[0].ApiGatewayDomainName
    } else {
        $CustomDomain = $DomainQuery | ConvertFrom-Json
        $ApiGatewayHost = $CustomDomain.DomainNameConfigurations[0].ApiGatewayDomainName
    }

    aws apigatewayv2 create-api-mapping --domain-name $SubDomain --api-id $ApiId --stage '$default' --region $Region > $null

    $IntegrationId = aws apigatewayv2 create-integration --api-id $ApiId --integration-type HTTP_PROXY --integration-uri "http://$ElbHost/{proxy}" --integration-method ANY --payload-format-version 1.0 --region $Region --query "IntegrationId" --output text
    
    # We create a specific route for each subdomain using the host header, or we can just let API gateway route based on API Mapping
    # Since we mapped the domain to the API, we can just use ANY /{proxy+}
    aws apigatewayv2 create-route --api-id $ApiId --route-key "ANY /{proxy+}" --target "integrations/$IntegrationId" --region $Region > $null

    $DnsChanges += @{
        Action = "UPSERT"
        ResourceRecordSet = @{
            Name = $SubDomain
            Type = "CNAME"
            TTL = 300
            ResourceRecords = @( @{ Value = $ApiGatewayHost } )
        }
    }
}

if ($DnsChanges.Count -gt 0) {
    $ChangeBatch = @{ Comment = "API Gateway Routing"; Changes = $DnsChanges } | ConvertTo-Json -Depth 5
    [IO.File]::WriteAllText("$PWD\apigw-dns.json", $ChangeBatch)
    aws route53 change-resource-record-sets --hosted-zone-id $HostedZoneId --change-batch file://apigw-dns.json > $null
    Write-Host "Route 53 updated to point to API Gateway!"
}

Write-Host "`n=== Phase 2 Deployment Complete! ===" -ForegroundColor Green
