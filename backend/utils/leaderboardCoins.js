import LeaderboardEntry from '../models/LeaderboardEntry.js';

const getTodayKey = (date = new Date()) => date.toISOString().slice(0, 10);

const getMonthKey = (date = new Date()) => {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
};

const getIsoWeek = (date = new Date()) => {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return { year: d.getUTCFullYear(), week: weekNo };
};

const getPeriodKey = (type, date = new Date()) => {
  if (type === 'daily') return getTodayKey(date);
  if (type === 'weekly') {
    const { year, week } = getIsoWeek(date);
    return `${year}-${String(week).padStart(2, '0')}`;
  }
  if (type === 'monthly') return getMonthKey(date);
  return null;
};

const getUsername = (user) =>
  user.telegramUsername || user.username || user.telegramFirstName || 'Player';

const getTelegramId = (user) => (user.telegramId ? String(user.telegramId) : null);

export const updateCoinLeaderboards = async (user, coinDelta) => {
  if (!coinDelta) return;
  const telegramId = getTelegramId(user);
  if (!telegramId) return;

  const username = getUsername(user);
  const dailyKey = getPeriodKey('daily');

  await LeaderboardEntry.updateOne(
    { type: 'daily', periodKey: dailyKey, telegramId },
    {
      $setOnInsert: {
        type: 'daily',
        periodKey: dailyKey,
        telegramId
      },
      $set: { username },
      $inc: { score: coinDelta }
    },
    { upsert: true }
  );

  const weeklyKey = getPeriodKey('weekly');
  await LeaderboardEntry.updateOne(
    { type: 'weekly', periodKey: weeklyKey, telegramId },
    {
      $setOnInsert: {
        type: 'weekly',
        periodKey: weeklyKey,
        telegramId
      },
      $set: { username },
      $inc: { score: coinDelta }
    },
    { upsert: true }
  );

  const monthlyKey = getPeriodKey('monthly');
  await LeaderboardEntry.updateOne(
    { type: 'monthly', periodKey: monthlyKey, telegramId },
    {
      $setOnInsert: {
        type: 'monthly',
        periodKey: monthlyKey,
        telegramId
      },
      $set: { username },
      $inc: { score: coinDelta }
    },
    { upsert: true }
  );
};
