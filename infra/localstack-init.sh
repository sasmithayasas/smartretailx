#!/bin/bash
set -e

awslocal dynamodb create-table \
    --table-name smartretailx-orders \
    --attribute-definitions AttributeName=orderId,AttributeType=S \
    --key-schema AttributeName=orderId,KeyType=HASH \
    --billing-mode PAY_PER_REQUEST

awslocal sns create-topic --name smartretailx-events
awslocal sqs create-queue --queue-name inventory-queue

awslocal sns subscribe \
    --topic-arn arn:aws:sns:eu-west-2:000000000000:smartretailx-events \
    --protocol sqs \
    --notification-endpoint arn:aws:sqs:eu-west-2:000000000000:inventory-queue

awslocal cognito-idp create-user-pool --pool-name smartretailx-pool
