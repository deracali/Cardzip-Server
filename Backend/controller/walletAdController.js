import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import AdCampaign from '../model/adCampaignModel.js';
import AdPlacement from '../model/adPlacementModel.js';
import Payment from '../model/paymentModel.js';
import PushAdCampaign from '../model/pushAdCampaignModel.js';
import User from '../model/userModel.js';
import WalletTransaction from '../model/walletTransactionModel.js';
import { addCalendarMonths } from '../utils/advertising.js';
import { recordCompanyProfit } from '../utils/companyLedger.js';

const payWithWallet = async ({ userId, campaignId, kind }) => {
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const Campaign = kind === 'banner' ? AdCampaign : PushAdCampaign;
      const campaign = await Campaign.findOne({
        _id: campaignId,
        advertiser: userId,
        status: 'pending_payment',
      }).session(session);
      if (!campaign) {
        const error = new Error('This advertisement checkout is no longer available.');
        error.statusCode = 404;
        throw error;
      }

      let placement = null;
      if (kind === 'banner') {
        placement = await AdPlacement.findOne({
          _id: campaign.placement,
          active: true,
          holdCampaign: campaign._id,
          holdExpiresAt: { $gt: new Date() },
        }).session(session);
        if (!placement) {
          const error = new Error('This banner reservation expired. Please select the placement again.');
          error.statusCode = 409;
          throw error;
        }
      }

      const user = await User.findById(userId).session(session);
      if (!user) {
        const error = new Error('User not found.');
        error.statusCode = 404;
        throw error;
      }
      const amount = Number(campaign.amount);
      const balanceBefore = Number(user.walletBalance || 0);
      if (!Number.isSafeInteger(amount) || amount <= 0 || balanceBefore < amount) {
        const error = new Error('Your wallet balance is not enough to pay for this advertisement.');
        error.statusCode = 409;
        throw error;
      }
      user.walletBalance = balanceBefore - amount;
      user.walletCurrency = user.walletCurrency || 'NGN';
      await user.save({ session });

      const reference = `CZ-WALLET-AD-${randomUUID().replace(/-/g, '').toUpperCase()}`;
      const purpose = kind === 'banner' ? 'banner_ad' : 'push_notification_ad';
      const [payment] = await Payment.create([{
        user: user._id,
        reference,
        amount,
        currency: user.walletCurrency,
        purpose,
        ...(kind === 'banner' ? { campaign: campaign._id } : { pushAdCampaign: campaign._id }),
        channel: 'wallet',
        providerReference: reference,
        status: 'completed',
      }], { session });
      await WalletTransaction.create([{
        user: user._id,
        type: 'debit',
        amount,
        currency: user.walletCurrency,
        balanceBefore,
        balanceAfter: user.walletBalance,
        status: 'completed',
        description: kind === 'banner' ? `Advertisement payment: ${campaign.title}` : `Push advertisement payment: ${campaign.title}`,
        referenceType: purpose,
        referenceId: reference,
        channel: 'wallet',
      }], { session });

      campaign.status = 'pending_review';
      campaign.paymentMethod = 'wallet';
      campaign.paymentReference = reference;
      campaign.paidAt = new Date();
      if (kind === 'banner') {
        campaign.endAt = addCalendarMonths(campaign.startAt, campaign.months);
        placement.reservedUntil = campaign.endAt;
        placement.holdCampaign = null;
        placement.holdExpiresAt = null;
        await placement.save({ session });
      }
      await campaign.save({ session });
      await recordCompanyProfit({
        referenceType: purpose,
        referenceId: reference,
        basisAmount: amount,
        user: user._id,
        ...(kind === 'push' ? { description: 'One-time push notification advertisement fee' } : {}),
      }, session);
      result = { campaign, balance: user.walletBalance, currency: user.walletCurrency, payment };
    });
    return result;
  } finally {
    await session.endSession();
  }
};

const handleWalletAdPayment = (kind) => async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Advertisement checkout is invalid.' });
  }
  try {
    const data = await payWithWallet({ userId: req.authUserId, campaignId: req.params.id, kind });
    return res.json({ success: true, data });
  } catch (error) {
    console.error(`Wallet ${kind} advertisement payment error:`, error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Could not pay for this advertisement with your wallet.',
    });
  }
};

export const payBannerAdWithWallet = handleWalletAdPayment('banner');
export const payPushAdWithWallet = handleWalletAdPayment('push');
