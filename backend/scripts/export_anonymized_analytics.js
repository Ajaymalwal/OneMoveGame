import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), 'backend/.env') });

const outputDir = path.resolve(process.cwd(), 'data_exports/anonymized_mongodb');
const uri = process.env.MONGODB_URI;
const salt = process.env.ANON_EXPORT_SALT || crypto.randomUUID();

if (!uri) {
  console.error('Missing MONGODB_URI. Set it in backend/.env or in the current shell.');
  process.exit(1);
}

const toPlain = (doc) => JSON.parse(JSON.stringify(doc));

const stableHash = (value) =>
  crypto.createHash('sha256').update(`${salt}:${String(value)}`).digest('hex').slice(0, 16);

const asId = (value) => {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value.$oid) return value.$oid;
  return String(value);
};

const writeJson = async (name, rows) => {
  const filePath = path.join(outputDir, `${name}.json`);
  await fs.writeFile(filePath, `${JSON.stringify(rows, null, 2)}\n`, 'utf8');
  console.log(`${name}: ${rows.length} rows`);
};

const pick = (doc, fields) => {
  const out = {};
  for (const field of fields) {
    if (doc[field] !== undefined) out[field] = doc[field];
  }
  return out;
};

const redactMixed = (value) => {
  if (!value || typeof value !== 'object') return value;
  const blocked = new Set([
    'telegram_id',
    'telegramId',
    'user_id',
    'userId',
    'sub_id',
    'ip',
    'userAgent',
    'token',
    'secret',
    'signature',
    'hash',
    'payload',
    'invoiceLink',
    'paymentChargeId',
    'providerPaymentChargeId',
    'telegramPaymentChargeId',
    'walletAddress'
  ]);
  if (Array.isArray(value)) return value.map(redactMixed);
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !blocked.has(key))
      .map(([key, item]) => [key, redactMixed(item)])
  );
};

const main = async () => {
  await fs.mkdir(outputDir, { recursive: true });
  await mongoose.connect(uri);

  const db = mongoose.connection.db;
  const collections = new Set(await db.listCollections().toArray().then((items) => items.map((item) => item.name)));

  const read = async (name) => {
    if (!collections.has(name)) return [];
    return db.collection(name).find({}).toArray();
  };

  const users = (await read('users')).map(toPlain).sort((a, b) => {
    const aDate = new Date(a.createdAt || 0).getTime();
    const bDate = new Date(b.createdAt || 0).getTime();
    if (aDate !== bDate) return aDate - bDate;
    return asId(a._id).localeCompare(asId(b._id));
  });

  const userByObjectId = new Map();
  const userByTelegramId = new Map();
  users.forEach((user, index) => {
    const anonUserId = `user_${String(index + 1).padStart(6, '0')}`;
    userByObjectId.set(asId(user._id), anonUserId);
    if (user.telegramId) userByTelegramId.set(String(user.telegramId), anonUserId);
  });

  const anonFromObjectId = (id) => userByObjectId.get(asId(id)) || (id ? `unknown_${stableHash(asId(id))}` : null);
  const anonFromTelegramId = (telegramId) =>
    userByTelegramId.get(String(telegramId)) || (telegramId ? `unknown_${stableHash(telegramId)}` : null);

  await writeJson(
    'users',
    users.map((user) => ({
      anonUserId: anonFromObjectId(user._id),
      ...pick(user, [
        'coins',
        'tickets',
        'stars',
        'tonBalance',
        'tonPending',
        'completedLevels',
        'currentLevel',
        'level',
        'totalGamesPlayed',
        'totalWins',
        'totalLosses',
        'dailyPuzzleStats',
        'dailyActiveStats',
        'adTaskStats',
        'ticketShopStats',
        'economyStats',
        'activeBoost',
        'referralStats',
        'authMethod',
        'onboardingCompleted',
        'createdAt',
        'lastLoginAt',
        'lastActiveAt',
        'updatedAt'
      ]),
      referredByAnonUserId: anonFromObjectId(user.referredBy),
      referrals: (user.referrals || []).map((ref) => ({
        anonUserId: anonFromObjectId(ref.userId),
        referredAt: ref.referredAt,
        firstLevelCompletedAt: ref.firstLevelCompletedAt,
        tonReward: ref.tonReward,
        tonRewardClaimedAt: ref.tonRewardClaimedAt
      })),
      completedTasks: (user.completedTasks || []).map((task) => ({
        taskId: asId(task.taskId),
        completedAt: task.completedAt,
        reward: task.reward
      }))
    }))
  );

  const transforms = {
    gamestats: (doc) => ({
      anonUserId: anonFromObjectId(doc.userId),
      ...pick(doc, ['levelStats', 'achievements', 'favoriteLevel', 'averageTime', 'createdAt', 'updatedAt'])
    }),
    dailypuzzleattempts: (doc) => ({
      anonUserId: anonFromObjectId(doc.userId),
      ...pick(doc, ['date', 'solved', 'timeToSolve', 'coinsEarned', 'startedAt', 'completedAt', 'hasSubmitted', 'attemptedAt', 'attempts', 'createdAt', 'updatedAt'])
    }),
    adevents: (doc) => ({
      anonUserId: doc.userId ? anonFromObjectId(doc.userId) : anonFromTelegramId(doc.telegramId),
      network: doc.network,
      eventName: doc.eventName,
      status: doc.status,
      rewardCoins: doc.rewardCoins,
      reportedReward: doc.reportedReward,
      params: redactMixed(doc.params),
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt
    }),
    economytransactions: (doc) => ({
      anonUserId: anonFromObjectId(doc.userId),
      ...pick(doc, ['itemId', 'currencyUsed', 'amountCharged', 'basePricing', 'multiplier', 'granted', 'createdAt', 'updatedAt']),
      context: redactMixed(doc.context)
    }),
    starstopups: (doc) => ({
      anonUserId: doc.userId ? anonFromObjectId(doc.userId) : anonFromTelegramId(doc.telegramId),
      ...pick(doc, ['packageId', 'starsAmount', 'totalAmount', 'currency', 'status', 'purpose', 'paidAt', 'context', 'purchase', 'error', 'createdAt', 'updatedAt'])
    }),
    rewardlogs: (doc) => ({
      anonUserId: anonFromTelegramId(doc.telegramId),
      ...pick(doc, ['rewardType', 'amount', 'source', 'periodKey', 'createdAt', 'updatedAt'])
    }),
    leaderboardentries: (doc) => ({
      anonUserId: anonFromTelegramId(doc.telegramId),
      ...pick(doc, ['type', 'periodKey', 'score', 'createdAt', 'updatedAt'])
    }),
    achievements: (doc) => ({
      anonUserId: anonFromObjectId(doc.userId),
      ...pick(doc, ['achievementId', 'unlockedAt', 'progress', 'createdAt', 'updatedAt'])
    }),
    suspiciouslogs: (doc) => ({
      anonUserId: anonFromTelegramId(doc.telegramId),
      reason: doc.reason,
      context: redactMixed(doc.context),
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt
    }),
    tonpayouts: (doc) => ({
      anonUserId: anonFromTelegramId(doc.telegramId),
      ...pick(doc, ['amount', 'fee', 'netAmount', 'source', 'periodKey', 'status', 'attempts', 'lastAttemptAt', 'createdAt', 'updatedAt'])
    }),
    starspayouts: (doc) => ({
      anonUserId: anonFromTelegramId(doc.telegramId),
      ...pick(doc, ['amount', 'source', 'periodKey', 'status', 'attempts', 'lastAttemptAt', 'createdAt', 'updatedAt'])
    }),
    gamepuzzles: (doc) => pick(doc, ['level', 'mode', 'grid', 'target', 'solution', 'isConsumed', 'consumedAt', 'createdAt', 'updatedAt']),
    dailypuzzles: (doc) => pick(doc, ['date', 'puzzle', 'target', 'solution', 'difficulty', 'rewardCoins', 'createdAt', 'updatedAt']),
    tasks: (doc) => pick(doc, ['title', 'description', 'type', 'reward', 'isActive', 'order', 'createdAt', 'updatedAt'])
  };

  for (const [collectionName, transform] of Object.entries(transforms)) {
    const rows = (await read(collectionName)).map(toPlain).map(transform);
    await writeJson(collectionName, rows);
  }

  await writeJson('export_manifest', [{
    exportedAt: new Date().toISOString(),
    database: mongoose.connection.name,
    collections: Array.from(collections).sort(),
    note: 'Private Telegram, wallet, email, password, IP, user-agent, payment IDs, and raw provider identifiers were removed or replaced with stable anonymous IDs.'
  }]);

  await mongoose.disconnect();
  console.log(`Done. Files written to ${outputDir}`);
};

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
