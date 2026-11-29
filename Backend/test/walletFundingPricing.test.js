import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateWalletFundingProcessingFee } from '../utils/walletFundingPricing.js';

test('wallet funding fee applies the local Paystack rate, fixed-fee waiver, and cap', () => {
  assert.equal(calculateWalletFundingProcessingFee(1000), 15);
  assert.equal(calculateWalletFundingProcessingFee(2499), 37);
  assert.equal(calculateWalletFundingProcessingFee(2500), 138);
  assert.equal(calculateWalletFundingProcessingFee(10000), 250);
  assert.equal(calculateWalletFundingProcessingFee(5000000), 2000);
});

test('wallet funding fee rejects invalid amounts', () => {
  assert.throws(() => calculateWalletFundingProcessingFee(-1), RangeError);
  assert.throws(() => calculateWalletFundingProcessingFee(100.5), RangeError);
});
