# One Move Game - Backend Server

Backend API server for One Move Game with MongoDB database.

## Features

- ✅ User authentication (register, login, guest accounts)
- ✅ Daily Puzzle management
- ✅ Leaderboard system
- ✅ User progress tracking
- ✅ Game statistics
- ✅ Coin management
- ✅ One-time TON onboarding + first-game bonuses

## Reward Rules (TON)

- Join bonus: `+0.01 TON` on first account creation
- First game bonus: `+0.02 TON` on first submitted game
- First-hour extra: `+0.01 TON` if the first submitted game happens within 1 hour of registration
- Max welcome-path TON per user: `0.04 TON`

Implementation notes:
- Bonuses are tracked server-side and granted once per user
- First-game bonuses are applied from `POST /api/game/submit-move`
- Updated TON balance is returned in game submit response as `newTonBalance`

## Setup

### Prerequisites

- Node.js (v18+)
- MongoDB (running on localhost:27017)

### Installation

```bash
cd backend
npm install
```

### Environment Variables

Create a `.env` file:

```env
PORT=5000
MONGODB_URI=mongodb://localhost:27017/onemovegame
JWT_SECRET=your_jwt_secret_key_change_in_production
NODE_ENV=development
DAILY_PUZZLE_MAX_RETRIES=3
LEADERBOARD_AUTO_DISTRIBUTE=true
LEADERBOARD_AUTO_DISTRIBUTE_INTERVAL_MS=60000
REFERRAL_REFERRED_TON_MIN=0.01
REFERRAL_REFERRED_TON_MAX=0.04
TON_PAYOUT_MODE=auto
TON_NETWORK=testnet
TONCENTER_API_KEY=your_toncenter_api_key
TON_TREASURY_MNEMONIC="word1 word2 ... word24"
TON_TREASURY_WALLET=your_treasury_wallet_address
TON_TREASURY_WORKCHAIN=0
TON_TRANSFER_TIMEOUT_MS=45000
```

### Start MongoDB

```bash
# Windows
mongod

# Mac/Linux
sudo systemctl start mongod
```

### Run Server

```bash
# Development
npm run dev

# Production
npm start
```

Server will run on `http://localhost:5000`

## API Endpoints

### Authentication

- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user
- `POST /api/auth/guest` - Create guest account

### Daily Puzzle

- `GET /api/daily-puzzle/today` - Get today's puzzle
- `POST /api/daily-puzzle/submit` - Submit puzzle attempt
- `GET /api/daily-puzzle/leaderboard` - Get leaderboard
- `GET /api/daily-puzzle/stats` - Get user stats

### User

- `GET /api/user/profile` - Get user profile
- `GET /api/user/stats` - Get game stats
- `POST /api/user/retry/skip` - Spend coins to skip retry cooldown
- `GET /api/user/ad-task/status` - Get ad reward status

### Ads

- `GET /api/postback/monetag` - Monetag postback (server-to-server)

Example Monetag postback URL:

```
https://YOUR_BACKEND_DOMAIN/api/postback/monetag?telegram_id={telegram_id}&event={event_type}&value={reward_event_type}&ymid={ymid}&zone={zone_id}&sub={sub_zone_id}&source={request_var}&estimated_price={estimated_price}&token=YOUR_SECRET
```

Monetag's official event macro is `{event_type}`, not `{event}`. The backend accepts `event` as a query parameter name, but the value should be `{event_type}` so it resolves to `impression` or `click`. The `telegram_id` value is auto-collected by Monetag when Telegram exposes it; the backend also accepts `sub_id`, `subid`, `subId`, `user_id`, or `userId` as fallbacks. If MongoDB stores literal text like `{event}`, the Monetag macro is not being expanded and the dashboard postback should be corrected.

Production rewards require `value={reward_event_type}` to resolve to `valued`. Missing or `not_valued` postbacks are logged but not rewarded. Keep `CLIENT_AD_REWARD_CLAIMS_ENABLED=false` in production unless you intentionally accept client-side claims.

## Telegram Bot Admin Ops

Admin Telegram IDs are configured with `TELEGRAM_ADMIN_IDS` (comma-separated IDs).

### Commands

- `/payouts [pending|paid|failed|manual|all]` - View payout records
- `/process [limit]` - Process payouts from `pending`, `failed`, and `manual` states
- `/requeue [failed|manual|all] [limit]` - Move selected payouts back to `pending` and reset attempts
- `/taskcreate` or `/addtask` `key=value ...` - Create a task directly from Telegram
- `/taskmanage` or `/taskadmin` - List, edit, disable, or enable tasks
- `/taskcode <referral-link>` or `/confirmtask <referral-link>` - Submit a pending mini app task referral link before screenshot review
- `/precheck` - Check TON payout readiness (wallet state, balance, config)
- `/stats` - View payout and user counters
- `/brodcast <message>` - Broadcast message to all users with saved Telegram chat IDs
- `/dailybroadcast` or `/senddaily` - Send leaderboard/engagement reminders on-demand (scheduler keeps running)

### Task Creation Command

Use key=value pairs. Wrap values with spaces in quotes.

Examples:

```text
/taskcreate title="Join Telegram" type=channel reward=50 channel=one_move_game order=1
/addtask title="Join Telegram" type=channel reward=50 channel=one_move_game order=1
/taskcreate title="Open partner app" type=miniapp reward=40 miniapp=https://example.com/app
/taskcreate title="Watch trailer" type=video reward=25 video=https://youtu.be/example
```

Aliases supported by the bot:
- `channel` -> `channelUsername`
- `group` -> `groupUsername`
- `miniapp` -> `miniappUrl`
- `video` -> `videoUrl`
- `active` -> `isActive`

### Task Management Command

Manage existing tasks from Telegram:

```text
/taskmanage list all 20
/taskmanage edit 6800abc123 title="New title" reward=75 order=2
/taskmanage edit 6800abc123 type=channel channel=one_move_game
/taskmanage disable 6800abc123
/taskmanage enable 6800abc123
```

Aliases:
- `/taskadmin` works the same as `/taskmanage`

### Mini App Task Confirmation

Mini app tasks are not rewarded by the client automatically. When a user opens a mini app task, the backend marks that task as pending for the user.

The user must send the referral link from that mini app to the Telegram bot, either as a plain message or with:

```text
/taskcode https://partner.example/app?ref=ABC123
```

The bot checks the referral link format. By default, it accepts Telegram referral links like:

```text
https://t.me/FoxiGrowbot?start=ref_843629952
https://t.me/onemovegamebot?startapp=ref_0US9M8XQ
```

You can override the accepted pattern with `MINIAPP_REFERRAL_LINK_PATTERN`:

```text
MINIAPP_REFERRAL_LINK_PATTERN=^https://t\\.me/[A-Za-z0-9_]+bot\\?(start|startapp)=ref_[A-Za-z0-9_-]+$
```

After the link is accepted, the user sends a screenshot from the mini app. The bot forwards the screenshot, referral link, user, task, and reward to the configured admin chat with **Confirm reward** and **Reject** buttons. The reward is credited only after an admin taps **Confirm reward**.

### Payout Processing Behavior

- `TON_PAYOUT_MODE=auto`: `/process` attempts on-chain transfer when TON center + treasury are ready.
- `TON_PAYOUT_MODE=manual`: `/process` still scans and updates payout states, but payouts remain in `manual` until auto prerequisites are available.
- If treasury balance is not enough for a payout, the payout stays `pending` and an admin alert is sent.
- Retryable processing errors are returned to `pending` (instead of staying failed) so admins can retry.
- Use `/requeue` to move `failed`/`manual` payouts back into `pending` for another processing pass.

## Daily Active (DA) Flow

DA is a win-gated daily reward line shown at the top of the Tasks screen.

### Player Rules

- User must **win at least one game today** before claiming DA.
- Claim is manual (tap/click unlock for that day).
- Odd days (`1,3,5,...`) reward TON (`+0.01` by default).
- Even days (`2,4,6,...`) reward coins (`50` by default).
- Missing a claim day resets streak progression to Day 1.

### Day 1 Mapping

- Day 1 uses first-game bonus behavior:
  - If first-game TON bonus was not yet granted, claim credits first-game bonus TON.
  - If already granted earlier, Day 1 claim is recorded without duplicate TON credit.

### API Endpoints

- `GET /api/user/daily-active/status` - current DA state and next reward
- `POST /api/user/daily-active/claim` - claim today reward (requires today win)

### Environment Variables

- `DAILY_ACTIVE_ODD_DAY_TON` (default: `0.01`)
- `DAILY_ACTIVE_EVEN_DAY_COINS` (default: `50`)
- `REFERRAL_REFERRED_TON_MIN` (default: `0.01`)
- `REFERRAL_REFERRED_TON_MAX` (default: `0.04`)

## Migration Notes

- Legacy client-trusted completion endpoints were removed: `POST /api/user/game-completion` and `POST /api/user/puzzle-completion`.
- Clients must use the authoritative endpoints: `POST /api/game/submit-move` and `POST /api/daily-puzzle/submit`.
- Coin mutations are internal-only and require `x-internal-key` matching `INTERNAL_API_KEY`.

## Database Schema

### Users
- username, email, password
- coins, currentLevel, completedLevels
- game statistics
- daily puzzle stats

### DailyPuzzle
- date, grid, target, solution
- total attempts and solved count

### DailyPuzzleAttempt
- userId, date, solved, timeToSolve
- coins earned

### Leaderboard
- userId, date, timeToSolve, rank

### GameStats
- userId, levelStats, achievements

## Testing

```bash
# Health check
curl http://localhost:5000/health

# Register
curl -X POST http://localhost:5000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"test","email":"test@test.com","password":"test123"}'
```

## Security

- Passwords hashed with bcrypt
- JWT authentication
- Protected routes
- Input validation
