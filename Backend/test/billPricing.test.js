import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getBillTotalAmount, getBillVatAmount } from '../utils/billPricing.js';

test('fixed VAT applies only to electricity and Pay TV', () => {
  assert.equal(getBillVatAmount('Electricity'), 100);
  assert.equal(getBillVatAmount('Pay TV'), 100);
  assert.equal(getBillVatAmount('Airtime'), 0);
  assert.equal(getBillVatAmount('Data'), 0);
});

test('bill total includes VAT and remains compatible with existing records', () => {
  assert.equal(getBillTotalAmount({ amount: 1500, vatAmount: 100 }), 1600);
  assert.equal(getBillTotalAmount({ amount: 1500 }), 1500);
});
