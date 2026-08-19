# ── Notification Lambda + SES ─────────────────────────────────────────────────

# IAM role for the Lambda function
resource "aws_iam_role" "notification_lambda_role" {
  name = "smartretailx-notification-lambda-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = {
    Service = "notification-lambda"
  }
}

resource "aws_iam_role_policy" "notification_lambda_policy" {
  name = "smartretailx-notification-lambda-policy"
  role = aws_iam_role.notification_lambda_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "arn:aws:logs:*:*:*"
      },
      {
        Effect   = "Allow"
        Action   = ["ses:SendEmail", "ses:SendRawEmail"]
        Resource = "*"
      },
      {
        Effect   = "Allow"
        Action   = ["xray:PutTraceSegments", "xray:PutTelemetryRecords"]
        Resource = "*"
      }
    ]
  })
}

# Lambda function — deployed from a zip of services/notification-lambda/
resource "aws_lambda_function" "notification" {
  function_name    = "smartretailx-notification"
  role             = aws_iam_role.notification_lambda_role.arn
  handler          = "index.handler"
  runtime          = "nodejs20.x"
  filename         = "${path.module}/../../services/notification-lambda/notification-lambda.zip"
  source_code_hash = filebase64sha256("${path.module}/../../services/notification-lambda/notification-lambda.zip")

  timeout     = 30
  memory_size = 128

  tracing_config {
    mode = "Active"  # Enable X-Ray tracing on the Lambda
  }

  environment {
    variables = {
      CUSTOM_AWS_REGION = var.aws_region
      ADMIN_EMAIL      = "admin@yasasretail.cfd"
      FROM_EMAIL       = "noreply@yasasretail.cfd"
    }
  }

  tags = {
    Service = "notification-lambda"
  }
}

# Allow SNS to invoke the Lambda
resource "aws_lambda_permission" "sns_invoke" {
  statement_id  = "AllowSNSInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.notification.function_name
  principal     = "sns.amazonaws.com"
  source_arn    = aws_sns_topic.events.arn
}

# SNS Topic (used by all services for event fan-out)
resource "aws_sns_topic" "events" {
  name = "smartretailx-events"
}

# Subscribe the Lambda to the SNS topic
resource "aws_sns_topic_subscription" "lambda_subscription" {
  topic_arn = aws_sns_topic.events.arn
  protocol  = "lambda"
  endpoint  = aws_lambda_function.notification.arn
}

# SQS Queues — moved here from the shell script for proper IaC
resource "aws_sqs_queue" "inventory_queue" {
  name                       = "inventory-queue"
  visibility_timeout_seconds = 60
  message_retention_seconds  = 86400
}

resource "aws_sqs_queue" "catalogue_queue" {
  name                       = "catalogue-queue"
  visibility_timeout_seconds = 60
  message_retention_seconds  = 86400
}

resource "aws_sqs_queue" "order_queue" {
  name                       = "order-queue"
  visibility_timeout_seconds = 60
  message_retention_seconds  = 86400
}

# SNS → SQS subscriptions
resource "aws_sns_topic_subscription" "inventory_sub" {
  topic_arn = aws_sns_topic.events.arn
  protocol  = "sqs"
  endpoint  = aws_sqs_queue.inventory_queue.arn
}

resource "aws_sns_topic_subscription" "catalogue_sub" {
  topic_arn = aws_sns_topic.events.arn
  protocol  = "sqs"
  endpoint  = aws_sqs_queue.catalogue_queue.arn
}

resource "aws_sns_topic_subscription" "order_sub" {
  topic_arn = aws_sns_topic.events.arn
  protocol  = "sqs"
  endpoint  = aws_sqs_queue.order_queue.arn
}

# SQS policies allowing SNS to send messages
resource "aws_sqs_queue_policy" "inventory_policy" {
  queue_url = aws_sqs_queue.inventory_queue.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "sns.amazonaws.com" }
      Action    = "sqs:SendMessage"
      Resource  = aws_sqs_queue.inventory_queue.arn
      Condition = { ArnEquals = { "aws:SourceArn" = aws_sns_topic.events.arn } }
    }]
  })
}

resource "aws_sqs_queue_policy" "catalogue_policy" {
  queue_url = aws_sqs_queue.catalogue_queue.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "sns.amazonaws.com" }
      Action    = "sqs:SendMessage"
      Resource  = aws_sqs_queue.catalogue_queue.arn
      Condition = { ArnEquals = { "aws:SourceArn" = aws_sns_topic.events.arn } }
    }]
  })
}

resource "aws_sqs_queue_policy" "order_policy" {
  queue_url = aws_sqs_queue.order_queue.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "sns.amazonaws.com" }
      Action    = "sqs:SendMessage"
      Resource  = aws_sqs_queue.order_queue.arn
      Condition = { ArnEquals = { "aws:SourceArn" = aws_sns_topic.events.arn } }
    }]
  })
}

# DynamoDB table for orders (moved from shell script for proper IaC)
resource "aws_dynamodb_table" "orders" {
  name         = "smartretailx-orders"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "orderId"

  attribute {
    name = "orderId"
    type = "S"
  }

  point_in_time_recovery {
    enabled = true
  }

  tags = {
    Service = "order-service"
  }
}

# Outputs for use by deploy_to_eks.ps1
output "sns_topic_arn" {
  value = aws_sns_topic.events.arn
}

output "inventory_queue_url" {
  value = aws_sqs_queue.inventory_queue.id
}

output "catalogue_queue_url" {
  value = aws_sqs_queue.catalogue_queue.id
}

output "order_queue_url" {
  value = aws_sqs_queue.order_queue.id
}

output "notification_lambda_arn" {
  value = aws_lambda_function.notification.arn
}
