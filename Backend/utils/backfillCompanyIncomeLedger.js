import CompanyLedger from '../model/companyLedgerModel.js';
import GiftCardTrade from '../model/cardRequestModel.js';
import Payment from '../model/paymentModel.js';
import { recordCompanyProfit } from './companyLedger.js';

const recordIfMissing = async (record) => {
  try {
    await recordCompanyProfit(record);
    return true;
  } catch (error) {
    if (error.code === 11000) return false;
    console.error(`Company income ledger backfill failed for ${record.referenceType}:${record.referenceId}:`, error);
    return false;
  }
};

export const backfillCompanyIncomeLedger = async () => {
  const [giftCardReferences, topUpReferences] = await Promise.all([
    CompanyLedger.find({ referenceType: 'gift_card_trade' }).select('referenceId').lean(),
    CompanyLedger.find({ referenceType: 'paystack_topup_fee' }).select('referenceId').lean(),
  ]);
  const existingGiftCardReferences = new Set(giftCardReferences.map(({ referenceId }) => referenceId));
  const existingTopUpReferences = new Set(topUpReferences.map(({ referenceId }) => referenceId));
  let backfilledGiftCards = 0;
  let backfilledTopUps = 0;

  const successfulTrades = GiftCardTrade.find({ status: 'successful' })
    .select('_id amount currency type user')
    .lean()
    .cursor();
  for await (const trade of successfulTrades) {
    const referenceId = `trade:${trade._id}`;
    if (existingGiftCardReferences.has(referenceId)) continue;
    if (await recordIfMissing({
      referenceType: 'gift_card_trade',
      referenceId,
      basisAmount: Number(trade.amount),
      currency: String(trade.currency || 'NGN').toUpperCase(),
      grossAmount: 0,
      description: `${trade.type} gift-card trade: ${trade.amount} ${trade.currency}`,
      user: trade.user,
    })) {
      existingGiftCardReferences.add(referenceId);
      backfilledGiftCards += 1;
    }
  }

  const completedTopUps = Payment.find({ purpose: 'wallet_funding', status: 'completed' })
    .select('reference amount user')
    .lean()
    .cursor();
  for await (const payment of completedTopUps) {
    if (existingTopUpReferences.has(payment.reference)) continue;
    const stillCompleted = await Payment.exists({
      _id: payment._id,
      purpose: 'wallet_funding',
      status: 'completed',
    });
    if (!stillCompleted) continue;
    if (await recordIfMissing({
      referenceType: 'paystack_topup_fee',
      referenceId: payment.reference,
      basisAmount: 1,
      grossAmount: Number(payment.amount),
      currency: 'NGN',
      description: '₦50 company fee for Paystack wallet funding',
      user: payment.user,
    })) {
      existingTopUpReferences.add(payment.reference);
      backfilledTopUps += 1;
    }
  }

  return { backfilledGiftCards, backfilledTopUps };
};
