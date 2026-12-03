import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  reference: { type: String, required: true, unique: true },
  amount: { type: Number, required: true, min: 1 },
  processingFee: { type: Number, default: 0, min: 0 },
  vatAmount: { type: Number, default: 0, min: 0 },
  currency: { type: String, default: 'NGN' },
  purpose: { type: String, enum: ['wallet_funding', 'store_order', 'banner_ad', 'push_notification_ad', 'community_promotion', 'digital_product', 'seller_digital_asset'], required: true },
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'StoreOrder', default: null },
  campaign: { type: mongoose.Schema.Types.ObjectId, ref: 'AdCampaign', default: null },
  pushAdCampaign: { type: mongoose.Schema.Types.ObjectId, ref: 'PushAdCampaign', default: null },
  metadata: { type: mongoose.Schema.Types.Mixed, default: null },
  status: { type: String, enum: ['pending', 'completed', 'failed', 'reversed'], default: 'pending', index: true },
  authorizationUrl: { type: String, default: '' },
  providerReference: { type: String, default: '' },
  channel: { type: String, default: '' },
  providerFee: { type: Number, default: 0, min: 0 },
  failureReason: { type: String, default: '' },
  reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  reversedAt: { type: Date, default: null },
}, { timestamps: true });

export default mongoose.model('Payment', paymentSchema);
