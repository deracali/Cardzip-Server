import mongoose from 'mongoose';
import User from '../model/userModel.js';
import WalletTransaction from '../model/walletTransactionModel.js';
import { recordCompanyProfit } from './companyLedger.js';

export const WALLET_MAINTENANCE_FEE = 100;
const MAINTENANCE_START = new Date('2027-01-01T00:00:00.000Z');
const MAINTENANCE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export const getWalletMaintenanceMonth = (date = new Date()) => {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime()) || date < MAINTENANCE_START) return null;
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
};

export const shouldChargeWalletMaintenance = (balance) => (
  Number.isFinite(Number(balance)) && Number(balance) >= WALLET_MAINTENANCE_FEE
);

const chargeWalletMaintenance = async (userId, month) => {
  const session = await mongoose.startSession();
  try {
    let charged = false;
    await session.withTransaction(async () => {
      const referenceId = `${userId}:${month}`;
      const existing = await WalletTransaction.findOne({
        user: userId,
        referenceType: 'wallet_maintenance_fee',
        referenceId: month,
      }).session(session);
      if (existing) {
        await User.updateOne(
          { _id: userId, lastWalletMaintenanceMonth: { $ne: month } },
          { $set: { lastWalletMaintenanceMonth: month } },
          { session },
        );
        return;
      }

      const user = await User.findById(userId).session(session);
      if (!user || !shouldChargeWalletMaintenance(user.walletBalance)) return;

      const balanceBefore = Number(user.walletBalance || 0);
      const updatedUser = await User.findOneAndUpdate(
        {
          _id: userId,
          walletBalance: { $gte: WALLET_MAINTENANCE_FEE },
          lastWalletMaintenanceMonth: { $ne: month },
        },
        {
          $inc: { walletBalance: -WALLET_MAINTENANCE_FEE },
          $set: { lastWalletMaintenanceMonth: month },
        },
        { new: true, session },
      );
      if (!updatedUser) return;

      const description = `Monthly wallet maintenance fee (stamp duty) for ${month}`;
      await WalletTransaction.create([{
        user: userId,
        type: 'debit',
        amount: WALLET_MAINTENANCE_FEE,
        currency: updatedUser.walletCurrency || 'NGN',
        balanceBefore,
        balanceAfter: Number(updatedUser.walletBalance || 0),
        status: 'completed',
        description,
        referenceType: 'wallet_maintenance_fee',
        referenceId: month,
      }], { session });
      await recordCompanyProfit({
        referenceType: 'wallet_maintenance_fee',
        referenceId,
        basisAmount: 1,
        grossAmount: WALLET_MAINTENANCE_FEE,
        currency: 'NGN',
        description,
        user: userId,
      }, session);
      charged = true;
    });
    return charged;
  } finally {
    await session.endSession();
  }
};

export const runMonthlyWalletMaintenance = async (date = new Date()) => {
  const month = getWalletMaintenanceMonth(date);
  if (!month) return 0;

  let chargedCount = 0;
  const eligibleUsers = User.find({
    walletBalance: { $gte: WALLET_MAINTENANCE_FEE },
    lastWalletMaintenanceMonth: { $ne: month },
  })
    .select('_id')
    .lean()
    .cursor();
  for await (const user of eligibleUsers) {
    try {
      if (await chargeWalletMaintenance(user._id, month)) chargedCount += 1;
    } catch (error) {
      if (error.code === 11000) continue;
      console.error(`Monthly wallet maintenance charge failed for user ${user._id}:`, error);
    }
  }
  return chargedCount;
};

export const startMonthlyWalletMaintenance = () => {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const chargedCount = await runMonthlyWalletMaintenance();
      if (chargedCount) console.info(`Applied monthly wallet maintenance fee to ${chargedCount} user(s).`);
    } catch (error) {
      console.error('Monthly wallet maintenance job failed:', error);
    } finally {
      running = false;
    }
  };

  void run();
  const intervalId = setInterval(run, MAINTENANCE_CHECK_INTERVAL_MS);
  intervalId.unref();
  return () => clearInterval(intervalId);
};
