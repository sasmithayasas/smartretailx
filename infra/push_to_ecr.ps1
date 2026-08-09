$Region = "ap-south-1"
$AccountId = "787182418761"
$Registry = "${AccountId}.dkr.ecr.${Region}.amazonaws.com"
$Services = @("catalogue", "order", "inventory", "payment", "dashboard")

Write-Host "1. Building Docker images using docker compose..."
docker compose build

Write-Host "2. Logging into AWS ECR..."
aws ecr get-login-password --region $Region | docker login --username AWS --password-stdin $Registry

foreach ($svc in $Services) {
    $RepoName = "smartretailx-${svc}"
    
    if ($svc -eq "dashboard") {
        $LocalImage = "infra-dashboard"
    } else {
        $LocalImage = "infra-${svc}-service"
    }

    Write-Host "3. Processing ${svc}..."
    Write-Host "   Ensuring repository $RepoName exists..."
    
    aws ecr describe-repositories --repository-names $RepoName --region $Region 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "   Creating repository $RepoName..."
        aws ecr create-repository --repository-name $RepoName --region $Region | Out-Null
        Write-Host "   Created."
    }

    $RemoteImage = "${Registry}/${RepoName}:latest"
    Write-Host "   Tagging ${LocalImage} as ${RemoteImage}"
    docker tag "${LocalImage}:latest" $RemoteImage

    Write-Host "   Pushing to ECR..."
    docker push $RemoteImage
    Write-Host "   Done."
}

Write-Host ""
Write-Host "All images successfully pushed to AWS ECR!"
