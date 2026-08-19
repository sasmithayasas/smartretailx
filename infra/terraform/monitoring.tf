# 1. CloudWatch Dashboard for the Microservices Architecture
resource "aws_cloudwatch_dashboard" "smartretailx_dashboard" {
  dashboard_name = "SmartRetailX-System-Health"

  dashboard_body = jsonencode({
    widgets = [
      {
        type   = "metric"
        x      = 0
        y      = 0
        width  = 12
        height = 6
        properties = {
          metrics = [
            ["AWS/Lambda", "Invocations", "FunctionName", aws_lambda_function.notification.function_name],
            [".", "Errors", ".", "."]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "Notification Lambda Executions & Errors"
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 0
        width  = 12
        height = 6
        properties = {
          metrics = [
            ["AWS/SNS", "NumberOfMessagesPublished", "TopicName", aws_sns_topic.events.name]
          ]
          view    = "timeSeries"
          stacked = false
          region  = var.aws_region
          title   = "SNS Event Bus Traffic"
        }
      }
    ]
  })
}

# 2. CloudWatch Alarm for High Error Rate in Lambda
resource "aws_cloudwatch_metric_alarm" "lambda_errors_alarm" {
  alarm_name          = "SmartRetailX-Notification-Errors"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "1"
  metric_name         = "Errors"
  namespace           = "AWS/Lambda"
  period              = "60"
  statistic           = "Sum"
  threshold           = "1"
  alarm_description   = "This metric monitors Lambda execution errors"
  treat_missing_data  = "notBreaching"

  dimensions = {
    FunctionName = aws_lambda_function.notification.function_name
  }

  alarm_actions = [aws_sns_topic.events.arn]
}
