import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  calculateGiftCardPayoutRate,
  getGiftCardCountryName,
  getGiftCardRateForAmount,
} from '../utils/giftCardPricing.js';

test('gift-card payout rate uses the catalog rate without a deduction', () => {
  assert.equal(calculateGiftCardPayoutRate(1600), 1600);
});

test('gift-card payout rate preserves zero rates', () => {
  assert.equal(calculateGiftCardPayoutRate(0), 0);
});

test('gift-card payout rate rejects invalid source rates', () => {
  assert.throws(() => calculateGiftCardPayoutRate(-1), RangeError);
  assert.throws(() => calculateGiftCardPayoutRate(Number.NaN), RangeError);
});

test('gift-card country names omit catalog amount categories', () => {
  assert.equal(getGiftCardCountryName('Spain/All multiple (1(1~500))'), 'Spain');
});

test('gift-card amount selects its matching catalog rate tier', () => {
  const rates = [
    { country: 'Spain/All multiple (1(1~49))', rate: 100 },
    { country: 'Spain/All multiple (1(50~100))', rate: 200 },
    { country: 'Spain/All multiple (10(100+))', rate: 300 },
  ];

  assert.equal(getGiftCardRateForAmount(rates, 50), rates[1]);
  assert.equal(getGiftCardRateForAmount(rates, 110), rates[2]);
  assert.equal(getGiftCardRateForAmount(rates, 101), null);
});

test('gift-card range tiers accept all card values in their declared range', () => {
  const rates = [
    { country: 'Mexico/All range (1-499, 500)', rate: 150 },
  ];

  assert.equal(getGiftCardRateForAmount(rates, 250), rates[0]);
  assert.equal(getGiftCardRateForAmount(rates, 500), rates[0]);
  assert.equal(getGiftCardRateForAmount(rates, 501), null);
});

test('gift-card card type selects its matching physical or code rate', () => {
  const rates = [
    { country: 'Spain/Physical fixed (50)', rate: 100 },
    { country: 'Spain/Code fixed (50)', rate: 200 },
    { country: 'Spain/All fixed (50)', rate: 50 },
  ];

  assert.equal(getGiftCardRateForAmount(rates, 50, 'Physical card'), rates[0]);
  assert.equal(getGiftCardRateForAmount(rates, 50, 'E-code / Digital'), rates[1]);
});

test('gift-card card type does not fall back to all-card rates when its amount is unsupported', () => {
  const rates = [
    { country: 'Spain/Physical fixed (100)', rate: 100 },
    { country: 'Spain/All fixed (50)', rate: 50 },
  ];

  assert.equal(getGiftCardRateForAmount(rates, 50, 'Physical card'), null);
});

test('gift-card card type does not use the opposite physical or code rate', () => {
  const rates = [
    { country: 'Spain/Physical fixed (50)', rate: 100 },
  ];

  assert.equal(getGiftCardRateForAmount(rates, 50, 'E-code / Digital'), null);
});

test('gift-card tier selection follows catalog order among eligible amount tiers', () => {
  const rates = [
    { country: 'Spain/Physical fixed (50)', rate: 1066.63 },
    { country: 'Spain/Physical multiple (50(0~50))', rate: 1075.75 },
    { country: 'Spain/Physical multiple (50(50~51))', rate: 1085.88 },
    { country: 'Spain/Code multiple (5(10~95), 5(10~250))', rate: 1047.38 },
    { country: 'Spain/Code multiple (5(10~90))', rate: 1037.25 },
    { country: 'Spain/Physical multiple (50(100~250))', rate: 1108.16 },
    { country: 'Spain/Physical multiple (50(100~200))', rate: 1067.64 },
  ];

  const ecodeRate = getGiftCardRateForAmount(rates, 50, 'E-code / Digital');
  const physicalFiftyRate = getGiftCardRateForAmount(rates, 50, 'Physical card');
  const physicalHundredRate = getGiftCardRateForAmount(rates, 100, 'Physical card');

  assert.equal(ecodeRate, rates[3]);
  assert.equal(Math.round(50 * ecodeRate.rate * 100) / 100, 52369);
  assert.equal(physicalFiftyRate, rates[1]);
  assert.equal(Math.floor(50 * physicalFiftyRate.rate), 53787);
  assert.equal(physicalHundredRate, rates[5]);
  assert.equal(getGiftCardRateForAmount(rates, 150, 'Physical card'), rates[5]);
});

test('gift-card tier selection preserves the first eligible catalog entry', () => {
  const rates = [
    { country: 'France/Physical multiple (5(10~90))', rate: 100 },
    { country: 'France/Physical multiple (10(10~100))', rate: 200 },
  ];

  assert.equal(getGiftCardRateForAmount(rates, 50, 'Physical card'), rates[0]);
});
