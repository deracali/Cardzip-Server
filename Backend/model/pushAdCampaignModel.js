import mongoose from 'mongoose';

const pushAdCampaignSchema = new mongoose.Schema({
  advertiser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 80 },
  body: { type: String, required: true, trim: true, maxlength: 500 },
  destinationUrl: { type: String, default: '', trim: true, maxlength: 2048 },
  requestedSendAt: { type: Date, required: true },
  scheduledAt: { type: Date, default: null, index: true },
  amount: { type: Number, required: true, min: 1 },
  paymentReference: { type: String, default: '', index: true },
  paymentMethod: { type: String, enum: ['wallet', 'paystack'], default: null },
  paidAt: { type: Date, default: null },
  refundStatus: { type: String, enum: ['not_required', 'pending', 'completed', 'failed'], default: 'not_required' },
  refundReference: { type: String, default: '' },
  refundRequestedAt: { type: Date, default: null },
  refundedAt: { type: Date, default: null },
  refundFailureReason: { type: String, default: '', trim: true, maxlength: 500 },
  reviewedAt: { type: Date, default: null },
  reviewNote: { type: String, default: '', trim: true, maxlength: 500 },
  status: {
    type: String,
    enum: ['pending_payment', 'pending_review', 'scheduled', 'sending', 'sent', 'rejected', 'failed'],
    default: 'pending_payment',
    index: true,
  },
  sendingStartedAt: { type: Date, default: null },
  sentAt: { type: Date, default: null },
  users: { type: Number, default: 0, min: 0 },
  devices: { type: Number, default: 0, min: 0 },
  accepted: { type: Number, default: 0, min: 0 },
  failed: { type: Number, default: 0, min: 0 },
  deliveryErrors: { type: [String], default: [] },
}, { timestamps: true });

pushAdCampaignSchema.index({ advertiser: 1, createdAt: -1 });
pushAdCampaignSchema.index({ status: 1, scheduledAt: 1 });

export default mongoose.model('PushAdCampaign', pushAdCampaignSchema);
