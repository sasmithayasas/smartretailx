# 1. API Gateway HTTP API
resource "aws_apigatewayv2_api" "smartretailx_api" {
  name          = "smartretailx-api"
  protocol_type = "HTTP"
  description   = "API Gateway for SmartRetailX Microservices"
}

# 2. API Gateway Stage
resource "aws_apigatewayv2_stage" "default_stage" {
  api_id      = aws_apigatewayv2_api.smartretailx_api.id
  name        = "$default"
  auto_deploy = true
}

# 3. Custom Domain Name configuration
resource "aws_apigatewayv2_domain_name" "api_domain" {
  domain_name = "api.yasasretail.cfd"

  domain_name_configuration {
    certificate_arn = "arn:aws:acm:ap-south-1:787182418761:certificate/3aa43cb5-7fc0-4f23-b1e8-9bf575925268"
    endpoint_type   = "REGIONAL"
    security_policy = "TLS_1_2"
  }
}

# 4. API Mapping (Connect API to Domain)
resource "aws_apigatewayv2_api_mapping" "api_mapping" {
  api_id      = aws_apigatewayv2_api.smartretailx_api.id
  domain_name = aws_apigatewayv2_domain_name.api_domain.id
  stage       = aws_apigatewayv2_stage.default_stage.id
}

# 5. Route 53 DNS Record
data "aws_route53_zone" "primary" {
  name = "yasasretail.cfd."
}

resource "aws_route53_record" "api_gateway_alias" {
  zone_id = data.aws_route53_zone.primary.zone_id
  name    = "api.yasasretail.cfd"
  type    = "A"

  alias {
    name                   = aws_apigatewayv2_domain_name.api_domain.domain_name_configuration[0].target_domain_name
    zone_id                = aws_apigatewayv2_domain_name.api_domain.domain_name_configuration[0].hosted_zone_id
    evaluate_target_health = false
  }
}

# 6. Proxy Integration to NGINX Load Balancer
resource "aws_apigatewayv2_integration" "eks_proxy" {
  api_id           = aws_apigatewayv2_api.smartretailx_api.id
  integration_type = "HTTP_PROXY"
  integration_uri  = "http://a220a9bc257004b4e84790ee49e3851c-125957821.ap-south-1.elb.amazonaws.com/{proxy}"
  integration_method = "ANY"
}

resource "aws_apigatewayv2_route" "default_route" {
  api_id    = aws_apigatewayv2_api.smartretailx_api.id
  route_key = "ANY /{proxy+}"
  target    = "integrations/${aws_apigatewayv2_integration.eks_proxy.id}"
}

# Dashboard Domain
resource "aws_apigatewayv2_domain_name" "dashboard_domain" {
  domain_name = "dashboard.yasasretail.cfd"

  domain_name_configuration {
    certificate_arn = "arn:aws:acm:ap-south-1:787182418761:certificate/3aa43cb5-7fc0-4f23-b1e8-9bf575925268"
    endpoint_type   = "REGIONAL"
    security_policy = "TLS_1_2"
  }
}

resource "aws_apigatewayv2_api_mapping" "dashboard_mapping" {
  api_id      = aws_apigatewayv2_api.smartretailx_api.id
  domain_name = aws_apigatewayv2_domain_name.dashboard_domain.id
  stage       = aws_apigatewayv2_stage.default_stage.id
}

resource "aws_route53_record" "dashboard_alias" {
  zone_id = data.aws_route53_zone.primary.zone_id
  name    = "dashboard.yasasretail.cfd"
  allow_overwrite = true
  type    = "A"

  alias {
    name                   = aws_apigatewayv2_domain_name.dashboard_domain.domain_name_configuration[0].target_domain_name
    zone_id                = aws_apigatewayv2_domain_name.dashboard_domain.domain_name_configuration[0].hosted_zone_id
    evaluate_target_health = false
  }
}
