import mongoose from 'mongoose';

const tonPayoutSchema = new mongoose.Schema({
  telegramId: {
    type: String,
    required: true,
    index: true
  },
  walletAddress: {
    type: String,
    required: true
  },
  amount: {
    type: Number,
    required: true
  },
  fee: {
    type: Number,
    default: 0
  },
  netAmount: {
    type: Number,
    required: true
  },
  source: {
    type: String,
    enum: ['weekly', 'monthly', 'balance'],
    required: true
  },
  periodKey: {
    type: String,
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'processing', 'paid', 'failed', 'manual'],
    default: 'pending',
    index: true
  },
  attempts: {
    type: Number,
    default: 0
  },
  lastAttemptAt: Date,
  lastError: String,
  userNotifiedAt: Date,
  notificationError: String,
  providerResponse: mongoose.Schema.Types.Mixed
}, {
  timestamps: true
});

tonPayoutSchema.index({ telegramId: 1, source: 1, periodKey: 1 }, { unique: true });

tonPayoutSchema.index({ status: 1, createdAt: 1 });

const TonPayout = mongoose.model('TonPayout', tonPayoutSchema);

export default TonPayout;
