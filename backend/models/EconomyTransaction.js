import mongoose from 'mongoose';

const economyTransactionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  itemId: {
    type: String,
    required: true,
    index: true
  },
  currencyUsed: {
    type: String,
    enum: ['coins', 'stars', 'ton'],
    required: true
  },
  amountCharged: {
    type: Number,
    required: true
  },
  basePricing: {
    coins: { type: Number, default: null },
    stars: { type: Number, default: null },
    ton: { type: Number, default: null }
  },
  multiplier: {
    type: Number,
    default: 1
  },
  context: {
    source: { type: String, default: 'unknown' },
    meta: { type: mongoose.Schema.Types.Mixed, default: null }
  },
  granted: {
    tickets: { type: Number, default: 0 },
    boostMultiplier: { type: Number, default: null },
    boostDurationMinutes: { type: Number, default: null },
    consumable: { type: String, default: null }
  }
}, {
  timestamps: true
});

economyTransactionSchema.index({ userId: 1, createdAt: -1 });

const EconomyTransaction = mongoose.model('EconomyTransaction', economyTransactionSchema);

export default EconomyTransaction;
