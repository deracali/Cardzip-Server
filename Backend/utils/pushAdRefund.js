import mongoose from 'mongoose';
import Payment from '../model/paymentModel.js';
import PushAdCampaign from '../model/pushAdCampaignModel.js';
import User from '../model/userModel.js';
import WalletTransaction from '../model/walletTransactionModel.js';
import { reverseCompanyProfit } from './companyLedger.js';

export const requestPaystackRefund = async (payment) => {
  const secret = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secret) throw new Error('Paystack is not configured; refund requires manual review.');
  const response = await fetch('https://api.paystack.co/refund', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      transaction: payment.providerReference || payment.reference,
      amount: (Number(payment.amount) + Number(payment.processingFee || 0)) * 100,
    }),
  });
  const result = await response.json();
  if (!response.ok || result.status !== true) {
    throw new Error(result.message || 'Paystack did not accept the refund request.');
  }
  return {
    reference: String(result.data?.transaction?.reference || result.data?.reference || ''),
    status: String(result.data?.status || 'pending'),
  };
};

export const completePushAdRefund = async (paymentReference) => {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const payment = await Payment.findOne({
        reference: paymentReference,
        purpose: 'push_notification_ad',
        pushAdCampaign: { $ne: null },
      }).session(session);
      if (!payment) throw new Error('The payment for this push advertisement could not be found.');
      const campaign = await PushAdCampaign.findOne({
        _id: payment.pushAdCampaign,
        status: 'rejected',
      }).session(session);
      if (!campaign) throw new Error('The rejected push advertisement could not be found.');
      if (campaign.refundStatus === 'completed') return;
      if (payment.status === 'completed') {
        await reverseCompanyProfit({
          referenceType: 'push_notification_ad',
          referenceId: payment.reference,
          basisAmount: payment.amount,
        }, session);
        payment.status = 'reversed';
        payment.reversedAt = new Date();
        await payment.save({ session });
      } else if (payment.status !== 'reversed') {
        throw new Error('The push advertisement payment is not in a refundable state.');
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

export const requestPushAdRefund = async (campaign) => {
  const payment = await Payment.findOne({
    purpose: 'push_notification_ad',
    pushAdCampaign: campaign._id,
    status: 'completed',
  });
  if (!payment) {
    await PushAdCampaign.updateOne(
      { _id: campaign._id, status: 'rejected' },
      {
        $set: {
          refundStatus: 'failed',
          refundFailureReason: 'No completed Paystack payment was found. Contact Cardzip support.',
        },
      },
    );
    throw new Error('The request was rejected, but its payment could not be found. Contact Cardzip support.');
  }

  if (payment.channel === 'wallet') {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const currentCampaign = await PushAdCampaign.findOne({
          _id: campaign._id,
          status: 'rejected',
        }).session(session);
        const currentPayment = await Payment.findById(payment._id).session(session);
        if (!currentCampaign || !currentPayment) throw new Error('Could not locate the rejected push advertisement payment.');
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
          description: `Refund for rejected push advertisement: ${currentCampaign.title}`,
          referenceType: 'push_ad_refund',
          referenceId: currentPayment.reference,
          channel: 'wallet',
        }], { session });
        await reverseCompanyProfit({
          referenceType: 'push_notification_ad',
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

  await PushAdCampaign.updateOne(
    { _id: campaign._id, status: 'rejected' },
    { $set: { refundStatus: 'pending', refundRequestedAt: new Date(), refundFailureReason: '' } },
  );
  let refund;
  try {
    refund = await requestPaystackRefund(payment);
  } catch (error) {
    await PushAdCampaign.updateOne(
      { _id: campaign._id, status: 'rejected', refundStatus: 'pending' },
      {
        $set: {
          refundStatus: 'failed',
          refundFailureReason: `${error.message || 'Paystack could not process the refund.'} Contact Cardzip support.`.slice(0, 500),
        },
      },
    );
    throw new Error(`The request was rejected, but the Paystack refund could not be confirmed. ${error.message || 'Contact Cardzip support.'}`);
  }
  await PushAdCampaign.updateOne(
    { _id: campaign._id, status: 'rejected', refundStatus: 'pending' },
    { $set: { refundReference: refund.reference } },
  );
  if (refund.status === 'processed') {
    try {
      await completePushAdRefund(payment.reference);
    } catch (error) {
      console.error(`Accepted push ad refund needs reconciliation for ${campaign._id}:`, error);
    }
  }
};

export const processPushAdRefundWebhook = async (event, data) => {
  const reference = String(data?.transaction?.reference || '').trim();
  if (!reference) return false;
  const payment = await Payment.findOne({
    purpose: 'push_notification_ad',
    pushAdCampaign: { $ne: null },
    $or: [{ reference }, { providerReference: reference }],
  }).select('reference pushAdCampaign channel');
  if (!payment || payment.channel === 'wallet') return false;
  if (event === 'refund.processed') {
    await completePushAdRefund(payment.reference);
  } else if (event === 'refund.failed') {
    const reason = typeof data?.failure_reason === 'string'
      ? data.failure_reason.slice(0, 500)
      : 'Paystack could not complete the refund. Contact Cardzip support.';
    await PushAdCampaign.updateOne(
      { _id: payment.pushAdCampaign, status: 'rejected', refundStatus: 'pending' },
      { $set: { refundStatus: 'failed', refundFailureReason: reason.slice(0, 500) } },
    );
  }
  return true;
};
