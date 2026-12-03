import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getWalletMaintenanceMonth,
  shouldChargeWalletMaintenance,
  WALLET_MAINTENANCE_FEE,
} from '../utils/monthlyWalletMaintenance.js';

test('monthly wallet maintenance starts in January 2027 and uses UTC billing months', () => {
  assert.equal(getWalletMaintenanceMonth(new Date('2026-12-31T23:59:59.999Z')), null);
  assert.equal(getWalletMaintenanceMonth(new Date('2027-01-01T00:00:00.000Z')), '2027-01');
  assert.equal(getWalletMaintenanceMonth(new Date('2027-02-01T00:00:00.000Z')), '2027-02');
});

test('monthly maintenance charges ₦100 only when that amount is available', () => {
  assert.equal(WALLET_MAINTENANCE_FEE, 100);
  assert.equal(shouldChargeWalletMaintenance(99.99), false);
  assert.equal(shouldChargeWalletMaintenance(100), true);
  assert.equal(shouldChargeWalletMaintenance(0), false);
});
