# 1. API Gateway HTTP API
resource "aws_apigatewayv2_api" "smartretailx_api" {
  name          = "smartretailx-api"
  protocol_type = "HTTP"
  description   = "API Gateway for SmartRetailX Microservices"
}

# 2. VPC Link to connect API Gateway to Private EKS cluster
resource "aws_apigatewayv2_vpc_link" "eks_vpc_link" {
  name               = "smartretailx-vpc-link"
  security_group_ids = [module.eks.node_security_group_id]
  subnet_ids         = module.vpc.private_subnets
}

# 3. Integration with the internal Network Load Balancer (NLB) created by EKS
# Note: The actual NLB ARN would normally be looked up via a data source after EKS ingresses are deployed.
# For demonstration purposes, we assume a variable or a placeholder.
resource "aws_apigatewayv2_integration" "eks_integration" {
  api_id           = aws_apigatewayv2_api.smartretailx_api.id
  integration_type = "HTTP_PROXY"
  integration_uri  = "arn:aws:elasticloadbalancing:${var.aws_region}:123456789012:listener/net/dummy-nlb/1234567890123456/1234567890123456" # Placeholder
  integration_method = "ANY"
  connection_type    = "VPC_LINK"
  connection_id      = aws_apigatewayv2_vpc_link.eks_vpc_link.id
}

# 4. Route all traffic to the EKS integration
resource "aws_apigatewayv2_route" "default_route" {
  api_id    = aws_apigatewayv2_api.smartretailx_api.id
  route_key = "ANY /{proxy+}"
  target    = "integrations/${aws_apigatewayv2_integration.eks_integration.id}"
}

# 5. API Gateway Stage
resource "aws_apigatewayv2_stage" "default_stage" {
  api_id      = aws_apigatewayv2_api.smartretailx_api.id
  name        = "$default"
  auto_deploy = true
}
