# Leaderboard & Rewards System Documentation

## Overview
The leaderboard system implements a three-tier competitive structure with backend-authoritative rewards:
- **Daily Leaderboard**: Habit engine (coins + tickets)
- **Weekly Leaderboard**: Competition engine (Stars for top rank)
- **Monthly Leaderboard**: Event engine (Rare high-value rewards)

## Database Models

### LeaderboardEntry
Stores all leaderboard submissions across daily/weekly/monthly periods.

```javascript
{
  type: "daily" | "weekly" | "monthly",
  periodKey: String,  // YYYY-MM-DD / YYYY-WW / YYYY-MM
  telegramId: String,
  username: String,
  score: Number,
  createdAt: Date
}
```

**Indexes:**
- `{ type, periodKey, telegramId }` (unique)
- `{ type, periodKey, score }`

### RewardLog
Anti-abuse logging for all reward distributions.

```javascript
{
  telegramId: String,
  rewardType: "coins" | "ticket" | "stars",
  amount: Number,
  source: "daily" | "weekly" | "monthly",
  periodKey: String,
  createdAt: Date
}
```

**Indexes:**
- `{ telegramId, source, periodKey, rewardType }` (unique)
- `{ telegramId, createdAt }`

### SuspiciousLog
Logs suspicious activity for manual review.

```javascript
{
  telegramId: String,
  reason: String,
  context: Object,
  ip: String,
  userAgent: String,
  createdAt: Date
}
```

## API Endpoints

### GET /api/leaderboards/eligibility
Returns eligibility status for all leaderboard types.

**Response:**
```json
{
  "daily": {
    "eligible": true,
    "minLevel": 3
  },
  "weekly": {
    "eligible": false,
    "minLevel": 5,
    "ticketsRequired": 2,
    "accountAgeDaysRequired": 3
  },
  "monthly": {
    "eligible": false,
    "minLevel": 7,
    "ticketsRequired": 5,
    "accountAgeDaysRequired": 3
  },
  "balances": {
    "tickets": 0,
    "coins": 150,
    "stars": 0
  }
}
```

### GET /api/leaderboards/:type
Get leaderboard entries for a period.

**Query Params:**
- `periodKey` (optional): Specific period to query

**Response:**
```json
{
  "periodKey": "2026-02-05",
  "entries": [
    {
      "rank": 1,
      "username": "player123",
      "score": 5432,
      "timeToSolve": 5432,
      "userId": "...",
      "level": 15,
      "coins": 450
    }
  ],
  "userRank": { ... } | null
}
```

### POST /api/leaderboards/:type/enter
Enter weekly or monthly leaderboard (costs tickets).

**Response:**
```json
{
  "success": true,
  "periodKey": "2026-06",
  "score": 45000123456,
  "tickets": 0
}
```

### POST /api/leaderboards/distribute/:type
Admin/cron endpoint to distribute rewards for a completed period.

**Headers:**
- `x-cron-token`: Required token for authorization

**Body:**
```json
{
  "periodKey": "2026-02-04"
}
```

**Response:**
```json
{
  "success": true,
  "periodKey": "2026-02-04",
  "awarded": 15
}
```

## Reward Distribution Logic

### Daily Leaderboard
- Top 1%: 120 coins + 2 tickets
- Top 3%: 75 coins + 1 ticket
- Top 10%: 40 coins

### Weekly Leaderboard
- Rank 1: 100 Stars (capped by monthly limit)
- Rank 2-5: 200 coins

### Monthly Leaderboard
- Rank 1: 500 Stars (capped by monthly limit)
- Rank 2-3: 400 coins

## Environment Variables

```env
# Leaderboard Eligibility
DAILY_LEADERBOARD_MIN_LEVEL=3
WEEKLY_LEADERBOARD_MIN_LEVEL=5
MONTHLY_LEADERBOARD_MIN_LEVEL=7
WEEKLY_ENTRY_TICKETS=2
MONTHLY_ENTRY_TICKETS=5
LEADERBOARD_MIN_ACCOUNT_AGE_DAYS=3

# Reward Caps
MAX_STARS_PER_USER_PER_MONTH=500

# Daily Rewards
DAILY_REWARD_TOP10_COINS=40
DAILY_REWARD_TOP3_COINS=75
DAILY_REWARD_TOP1_COINS=120

# Weekly Rewards
WEEKLY_RANK1_STARS=100
WEEKLY_RANK2_5_COINS=200

# Monthly Rewards
MONTHLY_RANK1_STARS=500
MONTHLY_RANK2_3_COINS=400

# Anti-Abuse
SUSPICIOUS_MIN_SOLVE_MS=1500
SUSPICIOUS_SOLVE_THRESHOLD=40
LEADERBOARD_DISTRIBUTE_TOKEN=your-secret-token
```

## Anti-Abuse Measures

### 1. Entry Restrictions
- Minimum account age (default: 3 days)
- Minimum level requirements
- Ticket cost for weekly/monthly

### 2. Suspicious Activity Logging
- Solve times under threshold
- Unusually high solve counts
- Stars cap reached
- Duplicate entry attempts

### 3. Reward Idempotency
- RewardLog prevents double-payouts via unique index
- All reward grants are transactional

### 4. Stars Cap
- Per-user per-month limit (default: 500)
- Prevents infinite Star farming

## Cron Setup

**Daily Rewards Distribution (runs at 00:05 UTC):**
```bash
5 0 * * * curl -X POST https://your-api.com/api/leaderboards/distribute/daily \
  -H "x-cron-token: your-token" \
  -H "Content-Type: application/json" \
  -d '{"periodKey": "2026-02-04"}'
```

**Weekly Rewards Distribution (runs Monday 00:10 UTC):**
```bash
10 0 * * 1 curl -X POST https://your-api.com/api/leaderboards/distribute/weekly \
  -H "x-cron-token: your-token" \
  -H "Content-Type: application/json"
```

**Monthly Rewards Distribution (runs 1st of month 00:15 UTC):**
```bash
15 0 1 * * curl -X POST https://your-api.com/api/leaderboards/distribute/monthly \
  -H "x-cron-token: your-token" \
  -H "Content-Type: application/json"
```


**Stars Payout Processing (recommended every 10 minutes):**
```bash
*/10 * * * * curl -X POST https://your-api.com/api/leaderboards/payouts/process \
  -H "x-cron-token: your-token"
```
## Frontend Integration

### API Service (`src/services/api.js`)
```javascript
export const leaderboardAPI = {
  getEligibility: () => api.get('/leaderboards/eligibility'),
  getLeaderboard: (type, periodKey) => 
    api.get(`/leaderboards/${type}`, { params: { periodKey } }),
  enterLeaderboard: (type) => 
    api.post(`/leaderboards/${type}/enter`)
};
```

### ProfileScreen Updates
- Displays tickets, stars, and coins
- Economy grid with 3 currencies

### LeaderboardScreen Updates
- Tabs for daily/weekly/monthly
- Entry button for weekly/monthly (shows eligibility)
- Rank display with appropriate scoring (time vs. performance score)

## Score Calculation

### Daily
- Score = timeToSolve (ms)
- Lower is better

### Weekly/Monthly
- Score = (solved_count * 1,000,000,000) - total_time
- Higher is better
- Rewards solving many puzzles quickly

## Security Notes

1. **Never grant Stars from ads**
2. **Never guarantee Stars in daily gameplay**
3. **All reward logic runs backend-only**
4. **Frontend displays eligibility and entry status**
5. **Review SuspiciousLog regularly for patterns**
6. **Adjust caps based on CPM volatility**

## Testing

### Test Daily Distribution
```bash
npm run test:daily-distribution
```

### Test Weekly Distribution
```bash
npm run test:weekly-distribution
```

### Check Suspicious Logs
```bash
db.suspiciouslogs.find().sort({createdAt: -1}).limit(50)
```

### Verify Reward Logs
```bash
db.rewardlogs.aggregate([
  {$match: {source: 'weekly'}},
  {$group: {_id: '$rewardType', total: {$sum: '$amount'}}}
])
```
