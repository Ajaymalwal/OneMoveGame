import dotenv from 'dotenv';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import LeaderboardEntry from '../models/LeaderboardEntry.js';
import RewardLog from '../models/RewardLog.js';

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

const getCurrentPeriodKey = (type, date = new Date()) => {
  if (type === 'weekly') {
    const { year, week } = getIsoWeek(date);
    return `${year}-${String(week).padStart(2, '0')}`;
  }

  if (type === 'monthly') {
    return getMonthKey(date);
  }

  return null;
};

const rawArgs = process.argv.slice(2);

const getArgValue = (name) => {
  const inline = rawArgs.find((arg) => arg.startsWith(`${name}=`));
  if (inline) return inline.slice(name.length + 1);

  const index = rawArgs.findIndex((arg) => arg === name);
  if (index >= 0 && rawArgs[index + 1] && !rawArgs[index + 1].startsWith('--')) {
    return rawArgs[index + 1];
  }

  return null;
};

const hasFlag = (name) => rawArgs.includes(name);

const printHelp = () => {
  console.log(`\nCleanup current weekly/monthly leaderboard entries safely.\n\nUsage:\n  node scripts/cleanup_current_period_leaderboards.js [options]\n\nOptions:\n  --type <weekly|monthly|both>    Leaderboard type to target (default: both)\n  --telegram-ids <id1,id2,...>    Delete only these Telegram IDs\n  --all                           Target all current-period entries for selected type(s)\n  --execute                       Apply deletions (without this, script is dry-run)\n  --force                         Required together with --all and --execute\n  --help                          Show this help\n\nSafety rules:\n  - Dry-run by default (no deletions).\n  - --execute requires either --telegram-ids or --all.\n  - --all + --execute also requires --force.\n  - Entries with already-created rewards for the same period are skipped.\n\nExamples:\n  node scripts/cleanup_current_period_leaderboards.js\n  node scripts/cleanup_current_period_leaderboards.js --type weekly --telegram-ids 123,456 --execute\n  node scripts/cleanup_current_period_leaderboards.js --type both --all --execute --force\n`);
};

if (hasFlag('--help')) {
  printHelp();
  process.exit(0);
}

const typeArg = (getArgValue('--type') || 'both').toLowerCase();
const execute = hasFlag('--execute');
const all = hasFlag('--all');
const force = hasFlag('--force');

const validTypeArg = ['weekly', 'monthly', 'both'];
if (!validTypeArg.includes(typeArg)) {
  console.error(`❌ Invalid --type value: ${typeArg}. Use weekly, monthly, or both.`);
  process.exit(1);
}

const targetTypes = typeArg === 'both' ? ['weekly', 'monthly'] : [typeArg];
const telegramIdsValue = getArgValue('--telegram-ids');
const telegramIds = telegramIdsValue
  ? telegramIdsValue
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
  : [];

if (execute && telegramIds.length === 0 && !all) {
  console.error('❌ --execute requires either --telegram-ids or --all.');
  process.exit(1);
}

if (execute && all && !force) {
  console.error('❌ --all with --execute requires --force.');
  process.exit(1);
}

dotenv.config();

const periodByType = Object.fromEntries(targetTypes.map((type) => [type, getCurrentPeriodKey(type)]));

const run = async () => {
  try {
    await connectDB();

    const periodFilters = targetTypes.map((type) => ({ type, periodKey: periodByType[type] }));
    const query = {
      $or: periodFilters
    };

    if (telegramIds.length > 0) {
      query.telegramId = { $in: telegramIds };
    }

    const entries = await LeaderboardEntry.find(query)
      .select('_id type periodKey telegramId username score createdAt updatedAt')
      .sort({ type: 1, score: -1, createdAt: 1 });

    if (entries.length === 0) {
      console.log('✅ No matching current-period leaderboard entries found.');
      return;
    }

    const rewardLogs = await RewardLog.find({
      source: { $in: targetTypes },
      periodKey: { $in: Object.values(periodByType) },
      telegramId: { $in: [...new Set(entries.map((entry) => entry.telegramId))] }
    }).select('telegramId source periodKey');

    const rewardedSet = new Set(
      rewardLogs.map((log) => `${log.telegramId}::${log.source}::${log.periodKey}`)
    );

    const rows = entries.map((entry) => {
      const rewardKey = `${entry.telegramId}::${entry.type}::${entry.periodKey}`;
      const rewarded = rewardedSet.has(rewardKey);
      return {
        id: entry._id.toString(),
        type: entry.type,
        periodKey: entry.periodKey,
        telegramId: entry.telegramId,
        username: entry.username,
        score: entry.score,
        rewarded,
        createdAt: entry.createdAt?.toISOString(),
        updatedAt: entry.updatedAt?.toISOString()
      };
    });

    console.log('ℹ️ Matching entries (current period):', rows.length);
    console.table(rows.slice(0, 50));
    if (rows.length > 50) {
      console.log(`... truncated ${rows.length - 50} additional row(s)`);
    }

    const deletable = entries.filter((entry) => {
      const rewardKey = `${entry.telegramId}::${entry.type}::${entry.periodKey}`;
      return !rewardedSet.has(rewardKey);
    });

    const skippedRewarded = entries.length - deletable.length;

    if (!execute) {
      console.log('🧪 Dry run complete. No data was deleted.');
      console.log(`Would delete: ${deletable.length} entry(s)`);
      if (skippedRewarded > 0) {
        console.log(`Would skip (rewarded): ${skippedRewarded} entry(s)`);
      }
      return;
    }

    if (deletable.length === 0) {
      console.log('✅ Nothing to delete after safety checks.');
      return;
    }

    const deleteResult = await LeaderboardEntry.deleteMany({
      _id: { $in: deletable.map((entry) => entry._id) }
    });

    console.log('✅ Cleanup finished.');
    console.log(`Deleted: ${deleteResult.deletedCount} entry(s)`);
    if (skippedRewarded > 0) {
      console.log(`Skipped (rewarded): ${skippedRewarded} entry(s)`);
    }
  } catch (error) {
    console.error('❌ Cleanup failed:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.connection.close();
  }
};

run();
