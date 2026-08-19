#!/bin/bash
set -e

echo "Waiting for LocalStack services to be ready..."
until awslocal sqs list-queues > /dev/null 2>&1; do
  echo "SQS not ready yet, retrying in 2s..."
  sleep 2
done
echo "LocalStack is ready, creating resources..."

awslocal dynamodb create-table \
    --table-name smartretailx-orders \
    --attribute-definitions AttributeName=orderId,AttributeType=S \
    --key-schema AttributeName=orderId,KeyType=HASH \
    --billing-mode PAY_PER_REQUEST \
    --region ap-south-1

awslocal sns create-topic --name smartretailx-events --region ap-south-1
awslocal sqs create-queue --queue-name inventory-queue --region ap-south-1
awslocal sqs create-queue --queue-name catalogue-queue --region ap-south-1
awslocal sqs create-queue --queue-name order-queue --region ap-south-1

awslocal sns subscribe \
    --topic-arn arn:aws:sns:ap-south-1:000000000000:smartretailx-events \
    --protocol sqs \
    --notification-endpoint arn:aws:sqs:ap-south-1:000000000000:inventory-queue \
    --region ap-south-1

awslocal sns subscribe \
    --topic-arn arn:aws:sns:ap-south-1:000000000000:smartretailx-events \
    --protocol sqs \
    --notification-endpoint arn:aws:sqs:ap-south-1:000000000000:catalogue-queue \
    --region ap-south-1

awslocal sns subscribe \
    --topic-arn arn:aws:sns:ap-south-1:000000000000:smartretailx-events \
    --protocol sqs \
    --notification-endpoint arn:aws:sqs:ap-south-1:000000000000:order-queue \
    --region ap-south-1

echo "All LocalStack resources created successfully!"
