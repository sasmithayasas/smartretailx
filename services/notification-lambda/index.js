'use strict';

/**
 * SmartRetailX — Notification Lambda
 * 
 * Triggered by: SNS → smartretailx-events topic
 * 
 * Handles the following event types:
 *   - OrderPlaced      → sends order confirmation email
 *   - PaymentConfirmed → sends payment receipt email
 *   - LowStock         → sends low-stock alert to admin
 */

const { SESClient, SendEmailCommand } = require('@aws-sdk/client-ses');

const ses = new SESClient({ region: process.env.AWS_REGION || 'ap-south-1' });

const ADMIN_EMAIL   = process.env.ADMIN_EMAIL   || 'admin@yasasretail.cfd';
const FROM_EMAIL    = process.env.FROM_EMAIL    || 'noreply@yasasretail.cfd';

// ── Helpers ──────────────────────────────────────────────────────────────────

async function sendEmail({ to, subject, body }) {
  const command = new SendEmailCommand({
    Source: FROM_EMAIL,
    Destination: { ToAddresses: [to] },
    Message: {
      Subject: { Data: subject, Charset: 'UTF-8' },
      Body:    { Text: { Data: body, Charset: 'UTF-8' } }
    }
  });
  await ses.send(command);
  console.log(`Email sent to ${to}: ${subject}`);
}

// ── Event Handlers ────────────────────────────────────────────────────────────

async function handleOrderPlaced(event) {
  const { orderId, userId, totalAmount } = event;
  // In production, look up user email from Cognito/Firebase using userId
  const userEmail = process.env.TEST_USER_EMAIL || ADMIN_EMAIL;

  await sendEmail({
    to: userEmail,
    subject: `SmartRetailX — Order Confirmed #${orderId}`,
    body: [
      `Thank you for your order!`,
      ``,
      `Order ID    : ${orderId}`,
      `Total Amount: £${totalAmount.toFixed(2)}`,
      `Status      : Pending Payment`,
      ``,
      `You will receive another email once your payment is confirmed.`,
      ``,
      `— SmartRetailX Team`
    ].join('\n')
  });
}

async function handlePaymentConfirmed(event) {
  const { orderId, amount, transactionId } = event;
  const userEmail = process.env.TEST_USER_EMAIL || ADMIN_EMAIL;

  await sendEmail({
    to: userEmail,
    subject: `SmartRetailX — Payment Received for Order #${orderId}`,
    body: [
      `Your payment has been confirmed!`,
      ``,
      `Order ID      : ${orderId}`,
      `Transaction ID: ${transactionId}`,
      `Amount Charged: £${Number(amount).toFixed(2)}`,
      ``,
      `Your order is now being prepared for dispatch.`,
      ``,
      `— SmartRetailX Team`
    ].join('\n')
  });
}

async function handleLowStock(event) {
  const { sku, stock } = event;

  await sendEmail({
    to: ADMIN_EMAIL,
    subject: `⚠️ SmartRetailX — Low Stock Alert: ${sku}`,
    body: [
      `URGENT: Low stock detected!`,
      ``,
      `SKU          : ${sku}`,
      `Current Stock: ${stock} units`,
      ``,
      `Please replenish inventory immediately to avoid stockouts.`,
      ``,
      `— SmartRetailX Inventory System`
    ].join('\n')
  });
}

// ── Lambda Handler ────────────────────────────────────────────────────────────

exports.handler = async (snsEvent) => {
  console.log('Received SNS event:', JSON.stringify(snsEvent, null, 2));

  const results = await Promise.allSettled(
    snsEvent.Records.map(async (record) => {
      let event;
      try {
        event = JSON.parse(record.Sns.Message);
      } catch (err) {
        console.error('Failed to parse SNS message:', record.Sns.Message);
        return;
      }

      console.log(`Processing event type: ${event.eventType}`);

      switch (event.eventType) {
        case 'OrderPlaced':
          return handleOrderPlaced(event);
        case 'PaymentConfirmed':
          return handlePaymentConfirmed(event);
        case 'LowStock':
          return handleLowStock(event);
        default:
          console.log(`No handler for event type: ${event.eventType} — ignoring`);
      }
    })
  );

  // Log any failures (Lambda will not retry — failures are logged for CloudWatch)
  results.forEach((result, i) => {
    if (result.status === 'rejected') {
      console.error(`Record ${i} failed:`, result.reason);
    }
  });

  return { statusCode: 200, body: `Processed ${snsEvent.Records.length} record(s)` };
};
