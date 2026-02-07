import mongoose from 'mongoose';

const starsPayoutSchema = new mongoose.Schema({
  telegramId: {
    type: String,
    required: true,
    index: true
  },
  amount: {
    type: Number,
    required: true
  },
  source: {
    type: String,
    enum: ['weekly', 'monthly'],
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
  providerResponse: mongoose.Schema.Types.Mixed
}, {
  timestamps: true
});

starsPayoutSchema.index({ telegramId: 1, source: 1, periodKey: 1 }, { unique: true });

const StarsPayout = mongoose.model('StarsPayout', starsPayoutSchema);

export default StarsPayout;
