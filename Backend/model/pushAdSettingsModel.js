import mongoose from 'mongoose';

const pushAdSettingsSchema = new mongoose.Schema({
  key: { type: String, default: 'default', unique: true, immutable: true },
  fee: { type: Number, default: 0, min: 0, max: 5000000 },
}, { timestamps: true });

export default mongoose.model('PushAdSettings', pushAdSettingsSchema);
