output "vpc_id" {
  description = "The ID of the VPC"
  value       = module.vpc.vpc_id
}

output "eks_cluster_name" {
  description = "The name of the EKS cluster"
  value       = module.eks.cluster_name
}

output "api_gateway_endpoint" {
  description = "The HTTP API Gateway URL"
  value       = aws_apigatewayv2_api.smartretailx_api.api_endpoint
}

output "cloudfront_domain_name" {
  description = "The public CloudFront CDN domain"
  value       = aws_cloudfront_distribution.api_cdn.domain_name
}
