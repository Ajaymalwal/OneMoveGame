import mongoose from 'mongoose';

const earningLogSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    index: true
  },
  telegramId: {
    type: String,
    required: true,
    index: true
  },
  currency: {
    type: String,
    enum: ['coins', 'tickets', 'stars', 'ton'],
    required: true
  },
  amount: {
    type: Number,
    required: true
  },
  source: {
    type: String,
    required: true,
    index: true
  },
  reason: {
    type: String,
    required: true
  },
  eventKey: {
    type: String
  },
  context: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  }
}, {
  timestamps: true
});

earningLogSchema.index({ userId: 1, createdAt: -1 });
earningLogSchema.index({ telegramId: 1, createdAt: -1 });
earningLogSchema.index(
  { userId: 1, eventKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      eventKey: { $type: 'string' }
    }
  }
);

const EarningLog = mongoose.model('EarningLog', earningLogSchema);

export default EarningLog;
