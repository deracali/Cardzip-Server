import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateCompanyProfit } from '../utils/companyLedger.js';

test('gift-card profit is ₦30 per denomination unit', () => {
  assert.equal(calculateCompanyProfit(100, 'gift_card_trade'), 3000);
  assert.equal(calculateCompanyProfit(50, 'gift_card_trade'), 1500);
});

test('website and app sale profit keeps the 30% company share', () => {
  assert.equal(calculateCompanyProfit(10000, 'seller_digital_sale'), 3000);
});

test('Paystack top-ups and monthly maintenance add their fixed company income', () => {
  assert.equal(calculateCompanyProfit(1, 'paystack_topup_fee'), 50);
  assert.equal(calculateCompanyProfit(1, 'wallet_maintenance_fee'), 100);
});

test('electricity and TV VAT is recorded as full company income', () => {
  assert.equal(calculateCompanyProfit(100, 'bill_vat_fee'), 100);
});
