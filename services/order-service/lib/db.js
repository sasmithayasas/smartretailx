'use strict';
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient } = require('@aws-sdk/lib-dynamodb');

const ddbConfig = { region: process.env.AWS_REGION || 'ap-south-1' };
if (process.env.DYNAMODB_ENDPOINT) {
  ddbConfig.endpoint = process.env.DYNAMODB_ENDPOINT;
}

const ddbClient = new DynamoDBClient(ddbConfig);
const docClient = DynamoDBDocumentClient.from(ddbClient);
const TABLE_NAME = process.env.DYNAMODB_ORDERS_TABLE || 'smartretailx-orders';

async function initDb() {
  // DynamoDB tables are usually created externally or via init scripts
  console.log('Order Service DynamoDB initialized. Using table:', TABLE_NAME);
}

module.exports = { docClient, TABLE_NAME, initDb };
