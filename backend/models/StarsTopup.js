import mongoose from 'mongoose';

const starsTopupSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  telegramId: {
    type: String,
    required: true,
    index: true
  },
  packageId: {
    type: String,
    required: true,
    index: true
  },
  starsAmount: {
    type: Number,
    required: true,
    min: 1
  },
  totalAmount: {
    type: Number,
    required: true,
    min: 1
  },
  currency: {
    type: String,
    default: 'XTR'
  },
  payload: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  invoiceLink: {
    type: String,
    default: null
  },
  status: {
    type: String,
    enum: ['pending', 'processing', 'paid', 'failed', 'cancelled'],
    default: 'pending',
    index: true
  },
  purpose: {
    type: String,
    enum: ['topup', 'purchase'],
    default: 'topup',
    index: true
  },
  telegramPaymentChargeId: {
    type: String,
    default: null,
    index: true
  },
  providerPaymentChargeId: {
    type: String,
    default: null
  },
  paidAt: {
    type: Date,
    default: null
  },
  context: {
    source: { type: String, default: 'store' },
    itemId: { type: String, default: null },
    missingStars: { type: Number, default: null }
  },
  purchase: {
    itemId: { type: String, default: null },
    pricing: {
      coins: { type: Number, default: null },
      stars: { type: Number, default: null },
      ton: { type: Number, default: null },
      multiplier: { type: Number, default: 1 }
    },
    granted: {
      tickets: { type: Number, default: 0 },
      boostMultiplier: { type: Number, default: null },
      boostDurationMinutes: { type: Number, default: null },
      consumable: { type: String, default: null }
    },
    economyTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EconomyTransaction',
      default: null
    },
    processedAt: {
      type: Date,
      default: null
    }
  },
  error: {
    type: String,
    default: null
  }
}, {
  timestamps: true
});

starsTopupSchema.index({ userId: 1, createdAt: -1 });

const StarsTopup = mongoose.model('StarsTopup', starsTopupSchema);

export default StarsTopup;
