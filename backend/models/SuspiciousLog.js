import mongoose from 'mongoose';

const suspiciousLogSchema = new mongoose.Schema({
  telegramId: {
    type: String,
    index: true
  },
  reason: {
    type: String,
    required: true
  },
  context: {
    type: mongoose.Schema.Types.Mixed
  },
  ip: {
    type: String
  },
  userAgent: {
    type: String
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

suspiciousLogSchema.index({ telegramId: 1, createdAt: -1 });

const SuspiciousLog = mongoose.model('SuspiciousLog', suspiciousLogSchema);

export default SuspiciousLog;
