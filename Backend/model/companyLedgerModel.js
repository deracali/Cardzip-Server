import mongoose from 'mongoose';

const companyLedgerSchema = new mongoose.Schema({
  referenceType: {
    type: String,
    enum: [
      'bill_payment',
      'store_order',
      'seller_digital_sale',
      'banner_ad',
      'push_notification_ad',
      'community_promotion',
      'gift_card_trade',
      'paystack_topup_fee',
      'wallet_maintenance_fee',
      'bill_vat_fee',
    ],
    required: true,
  },
  referenceId: { type: String, required: true },
  basisAmount: { type: Number, required: true, min: 0 },
  profitRate: { type: Number, required: true },
  profitAmount: { type: Number, required: true, min: 0 },
  reversedAmount: { type: Number, default: 0, min: 0 },
  currency: { type: String, default: 'NGN' },
  grossAmount: { type: Number, min: 0 },
  description: { type: String, trim: true, default: '' },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

companyLedgerSchema.index({ referenceType: 1, referenceId: 1 }, { unique: true });

export default mongoose.model('CompanyLedger', companyLedgerSchema);
