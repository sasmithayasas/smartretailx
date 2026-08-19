Set-Location "C:\project\cloud sem\smartretailx\infra\terraform"

Write-Host "Running terraform apply..."
terraform apply -auto-approve
if ($LASTEXITCODE -ne 0) { Write-Host "Terraform apply failed!"; exit 1 }

Set-Location "C:\project\cloud sem\smartretailx\infra"

Write-Host "Building and pushing Docker images to ECR..."
.\push_to_ecr.ps1
if ($LASTEXITCODE -ne 0) { Write-Host "push_to_ecr.ps1 failed!"; exit 1 }

Write-Host "Running deploy_to_eks.ps1..."
.\deploy_to_eks.ps1
if ($LASTEXITCODE -ne 0) { Write-Host "deploy_to_eks.ps1 failed!"; exit 1 }

Write-Host "Running deploy_lambda.ps1..."
.\deploy_lambda.ps1
Write-Host "Full AWS Deployment Completed!"
