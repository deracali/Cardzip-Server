import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Payment from '../model/paymentModel.js';
import PushAdCampaign from '../model/pushAdCampaignModel.js';
import { requestPushAdRefund } from '../utils/pushAdRefund.js';

const originalPaymentFindOne = Payment.findOne;
const originalCampaignUpdateOne = PushAdCampaign.updateOne;
const originalFetch = globalThis.fetch;
const originalPaystackSecret = process.env.PAYSTACK_SECRET_KEY;

afterEach(() => {
  Payment.findOne = originalPaymentFindOne;
  PushAdCampaign.updateOne = originalCampaignUpdateOne;
  globalThis.fetch = originalFetch;
  if (originalPaystackSecret === undefined) delete process.env.PAYSTACK_SECRET_KEY;
  else process.env.PAYSTACK_SECRET_KEY = originalPaystackSecret;
});

test('requests a full Paystack refund for a rejected push ad and records its reference', async () => {
  process.env.PAYSTACK_SECRET_KEY = 'test-secret';
  const updates = [];
  Payment.findOne = async () => ({
    _id: 'payment-id',
    reference: 'CZ-PUSH-REF',
    providerReference: 'CZ-PUSH-REF',
    amount: 1200,
    processingFee: 50,
  });
  PushAdCampaign.updateOne = async (_filter, update) => { updates.push(update.$set); };
  globalThis.fetch = async (_url, options) => {
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), { transaction: 'CZ-PUSH-REF', amount: 125000 });
    return {
      ok: true,
      json: async () => ({ status: true, data: { reference: 'RF-123', status: 'pending' } }),
    };
  };

  await requestPushAdRefund({ _id: 'campaign-id' });

  assert.equal(updates[0].refundStatus, 'pending');
  assert.equal(updates[1].refundReference, 'RF-123');
});

test('marks refund failure and reports that it needs support', async () => {
  process.env.PAYSTACK_SECRET_KEY = 'test-secret';
  const updates = [];
  Payment.findOne = async () => ({
    reference: 'CZ-PUSH-REF',
    providerReference: 'CZ-PUSH-REF',
    amount: 1200,
    processingFee: 0,
  });
  PushAdCampaign.updateOne = async (_filter, update) => { updates.push(update.$set); };
  globalThis.fetch = async () => ({
    ok: false,
    json: async () => ({ status: false, message: 'Refund unavailable.' }),
  });

  await assert.rejects(
    requestPushAdRefund({ _id: 'campaign-id' }),
    /refund could not be confirmed.*Refund unavailable/i,
  );
  assert.equal(updates[1].refundStatus, 'failed');
  assert.match(updates[1].refundFailureReason, /Contact Cardzip support/);
});
