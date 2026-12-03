import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateGiftCardPayoutRate } from '../utils/giftCardPricing.js';

test('gift-card payout rate deducts ₦60 from the source rate', () => {
  assert.equal(calculateGiftCardPayoutRate(1600), 1540);
});

test('gift-card payout rate does not become negative', () => {
  assert.equal(calculateGiftCardPayoutRate(60), 0);
  assert.equal(calculateGiftCardPayoutRate(40), 0);
});

test('gift-card payout rate rejects invalid source rates', () => {
  assert.throws(() => calculateGiftCardPayoutRate(-1), RangeError);
  assert.throws(() => calculateGiftCardPayoutRate(Number.NaN), RangeError);
});
