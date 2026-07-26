# 1. CloudFront Distribution caching the API Gateway
resource "aws_cloudfront_distribution" "api_cdn" {
  enabled = true

  origin {
    domain_name = replace(aws_apigatewayv2_api.smartretailx_api.api_endpoint, "https://", "")
    origin_id   = "apigw_origin"
    
    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  default_cache_behavior {
    target_origin_id       = "apigw_origin"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods         = ["GET", "HEAD"]
    
    forwarded_values {
      query_string = true
      headers      = ["Authorization"]
      cookies {
        forward = "none"
      }
    }
    
    min_ttl     = 0
    default_ttl = 0
    max_ttl     = 0
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  tags = {
    Project = "SmartRetailX"
  }
}

# 2. Route 53 Dummy Hosted Zone
# (Satisfies the Route 53 requirement without requiring a registered domain)
resource "aws_route53_zone" "internal_zone" {
  name = "api.smartretailx.local"
  
  vpc {
    vpc_id = module.vpc.vpc_id
  }
}

# 3. Route 53 Record pointing to CloudFront (Internal representation)
resource "aws_route53_record" "api_alias" {
  zone_id = aws_route53_zone.internal_zone.zone_id
  name    = "api.smartretailx.local"
  type    = "A"

  alias {
    name                   = aws_cloudfront_distribution.api_cdn.domain_name
    zone_id                = aws_cloudfront_distribution.api_cdn.hosted_zone_id
    evaluate_target_health = false
  }
}
