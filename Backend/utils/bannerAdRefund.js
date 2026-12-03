import mongoose from 'mongoose';
import AdCampaign from '../model/adCampaignModel.js';
import Payment from '../model/paymentModel.js';
import User from '../model/userModel.js';
import WalletTransaction from '../model/walletTransactionModel.js';
import { reverseCompanyProfit } from './companyLedger.js';
import { requestPaystackRefund } from './pushAdRefund.js';

export const completeBannerAdRefund = async (paymentReference) => {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const payment = await Payment.findOne({
        reference: paymentReference,
        purpose: 'banner_ad',
        campaign: { $ne: null },
      }).session(session);
      if (!payment) throw new Error('The payment for this banner advertisement could not be found.');
      const campaign = await AdCampaign.findOne({
        _id: payment.campaign,
        status: 'rejected',
      }).session(session);
      if (!campaign) throw new Error('The rejected banner advertisement could not be found.');
      if (campaign.refundStatus === 'completed') return;
      if (payment.status === 'completed') {
        await reverseCompanyProfit({
          referenceType: 'banner_ad',
          referenceId: payment.reference,
          basisAmount: payment.amount,
        }, session);
        payment.status = 'reversed';
        payment.reversedAt = new Date();
        await payment.save({ session });
      } else if (payment.status !== 'reversed') {
        throw new Error('The banner advertisement payment is not in a refundable state.');
      }
      campaign.refundStatus = 'completed';
      campaign.refundedAt = new Date();
      campaign.refundFailureReason = '';
      await campaign.save({ session });
    });
  } finally {
    await session.endSession();
  }
};

export const requestBannerAdRefund = async (campaign) => {
  const payment = await Payment.findOne({
    purpose: 'banner_ad',
    campaign: campaign._id,
    status: 'completed',
  });
  if (!payment) {
    await AdCampaign.updateOne(
      { _id: campaign._id, status: 'rejected' },
      { $set: { refundStatus: 'failed', refundFailureReason: 'No completed payment was found. Contact Cardzip support.' } },
    );
    throw new Error('The campaign was rejected, but its payment could not be found. Contact Cardzip support.');
  }

  if (payment.channel === 'wallet') {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const currentCampaign = await AdCampaign.findOne({ _id: campaign._id, status: 'rejected' }).session(session);
        const currentPayment = await Payment.findById(payment._id).session(session);
        if (!currentCampaign || !currentPayment) throw new Error('Could not locate the rejected banner advertisement payment.');
        if (currentCampaign.refundStatus === 'completed') return;
        if (currentPayment.status !== 'completed') throw new Error('The wallet payment is not available for refund.');
        const user = await User.findById(currentPayment.user).session(session);
        if (!user) throw new Error('Could not find the advertiser wallet for the refund.');
        const balanceBefore = Number(user.walletBalance || 0);
        user.walletBalance = balanceBefore + Number(currentPayment.amount);
        await user.save({ session });
        await WalletTransaction.create([{
          user: user._id,
          type: 'credit',
          amount: Number(currentPayment.amount),
          currency: currentPayment.currency,
          balanceBefore,
          balanceAfter: user.walletBalance,
          status: 'completed',
          description: `Refund for rejected banner advertisement: ${currentCampaign.title}`,
          referenceType: 'banner_ad_refund',
          referenceId: currentPayment.reference,
          channel: 'wallet',
        }], { session });
        await reverseCompanyProfit({
          referenceType: 'banner_ad',
          referenceId: currentPayment.reference,
          basisAmount: currentPayment.amount,
        }, session);
        currentPayment.status = 'reversed';
        currentPayment.reversedAt = new Date();
        await currentPayment.save({ session });
        currentCampaign.refundStatus = 'completed';
        currentCampaign.refundReference = currentPayment.reference;
        currentCampaign.refundedAt = new Date();
        currentCampaign.refundFailureReason = '';
        await currentCampaign.save({ session });
      });
    } finally {
      await session.endSession();
    }
    return;
  }

  await AdCampaign.updateOne(
    { _id: campaign._id, status: 'rejected' },
    { $set: { refundStatus: 'pending', refundRequestedAt: new Date(), refundFailureReason: '' } },
  );
  let refund;
  try {
    refund = await requestPaystackRefund(payment);
  } catch (error) {
    await AdCampaign.updateOne(
      { _id: campaign._id, status: 'rejected', refundStatus: 'pending' },
      { $set: { refundStatus: 'failed', refundFailureReason: `${error.message || 'Paystack could not process the refund.'} Contact Cardzip support.`.slice(0, 500) } },
    );
    throw new Error(`The campaign was rejected, but its refund could not be confirmed. ${error.message || 'Contact Cardzip support.'}`);
  }
  await AdCampaign.updateOne(
    { _id: campaign._id, status: 'rejected', refundStatus: 'pending' },
    { $set: { refundReference: refund.reference } },
  );
  if (refund.status === 'processed') {
    try {
      await completeBannerAdRefund(payment.reference);
    } catch (error) {
      console.error(`Accepted banner ad refund needs reconciliation for ${campaign._id}:`, error);
    }
  }
};

export const processBannerAdRefundWebhook = async (event, data) => {
  const reference = String(data?.transaction?.reference || '').trim();
  if (!reference) return false;
  const payment = await Payment.findOne({
    purpose: 'banner_ad',
    $or: [{ reference }, { providerReference: reference }],
  }).select('reference campaign channel');
  if (!payment || payment.channel === 'wallet') return false;
  if (event === 'refund.processed') {
    await completeBannerAdRefund(payment.reference);
  } else if (event === 'refund.failed') {
    const reason = typeof data?.failure_reason === 'string'
      ? data.failure_reason.slice(0, 500)
      : 'Paystack could not complete the refund. Contact Cardzip support.';
    await AdCampaign.updateOne(
      { _id: payment.campaign, status: 'rejected', refundStatus: 'pending' },
      { $set: { refundStatus: 'failed', refundFailureReason: reason } },
    );
  }
  return true;
};
