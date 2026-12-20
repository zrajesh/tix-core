const crypto = require('crypto');
const BaseGateway = require('./base.gateway');
const logger = require('../../config/logger');

/**
 * Local development gateway. No money moves and no external API is called.
 * Enable with PAYMENT_GATEWAY=mock (never in production).
 *
 * Signatures work like Razorpay's: HMAC-SHA256 of "orderId|paymentId",
 * signed with MOCK_SIGNING_KEY, so the verification path is still exercised.
 */
const MOCK_SIGNING_KEY = 'tix-core-mock-gateway';

class MockGateway extends BaseGateway {
     constructor() {
          super('mock');
     }

     sign(payload) {
          return crypto.createHmac('sha256', MOCK_SIGNING_KEY).update(payload).digest('hex');
     }

     safeEqual(expected, actual) {
          try {
               return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(String(actual), 'hex'));
          } catch {
               return false;
          }
     }

     async createOrder(amount, currency, receipt, notes = {}) {
          const gatewayOrderId = `order_mock_${crypto.randomBytes(8).toString('hex')}`;
          logger.info(`Mock order created: ${gatewayOrderId}`, { receipt, amount });

          return {
               gatewayOrderId,
               amount,
               currency,
               receipt,
               rawResponse: { id: gatewayOrderId, amount: Math.round(amount * 100), currency, receipt, notes, status: 'created' },
          };
     }

     verifyPaymentSignature(orderId, paymentId, signature) {
          return this.safeEqual(this.sign(`${orderId}|${paymentId}`), signature);
     }

     verifyWebhookSignature(rawBody, signature) {
          const body = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
          return this.safeEqual(this.sign(body), signature);
     }

     async fetchPayment(paymentId) {
          return { status: 'captured', amount: 0, method: 'mock', rawResponse: { id: paymentId, status: 'captured' } };
     }

     async initiateRefund(paymentId, amount, notes = {}) {
          const gatewayRefundId = `rfnd_mock_${crypto.randomBytes(8).toString('hex')}`;
          logger.info(`Mock refund initiated: ${gatewayRefundId}`, { paymentId, amount });

          return {
               gatewayRefundId,
               status: 'processed',
               amount,
               rawResponse: { id: gatewayRefundId, payment_id: paymentId, amount: Math.round(amount * 100), notes, status: 'processed' },
          };
     }

     async fetchRefund(paymentId, refundId) {
          return { status: 'processed', amount: 0, rawResponse: { id: refundId, payment_id: paymentId, status: 'processed' } };
     }
}

module.exports = MockGateway;
