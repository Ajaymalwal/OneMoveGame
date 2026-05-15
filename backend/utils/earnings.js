import EarningLog from '../models/EarningLog.js';

const normalizeCurrency = (currency) => {
  if (currency === 'ticket') return 'tickets';
  return currency;
};

export const recordEarning = async ({
  user,
  userId,
  telegramId,
  currency,
  amount,
  source,
  reason,
  eventKey = null,
  context = null,
  session = null
}) => {
  const normalizedAmount = Number(amount);
  if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) return null;

  const payload = {
    userId: user?._id || userId || null,
    telegramId: String(user?.telegramId || telegramId || ''),
    currency: normalizeCurrency(currency),
    amount: normalizedAmount,
    source: String(source || 'unknown'),
    reason: String(reason || 'Reward'),
    context
  };

  if (eventKey) {
    payload.eventKey = String(eventKey);
  }

  if (!payload.telegramId) return null;

  if (payload.eventKey) {
    const query = {
      userId: payload.userId,
      eventKey: payload.eventKey
    };
    const update = { $setOnInsert: payload };
    const options = { upsert: true, new: true, setDefaultsOnInsert: true };
    if (session) options.session = session;
    return EarningLog.findOneAndUpdate(query, update, options);
  }

  if (session) {
    const [created] = await EarningLog.create([payload], { session });
    return created;
  }

  return EarningLog.create(payload);
};
