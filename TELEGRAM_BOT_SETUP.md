# Telegram Bot Setup

## Installation

The backend now includes Telegram bot functionality. To enable it:

1. Install the required package:
```bash
cd backend
npm install node-telegram-bot-api
```

2. Set your bot token in `.env`:
```env
TELEGRAM_BOT_TOKEN=your_actual_bot_token_here
```

3. Set your admin Telegram ID(s) for admin commands:
```env
TELEGRAM_ADMIN_IDS=your_telegram_id
```

To get your Telegram ID, message [@userinfobot](https://t.me/userinfobot) on Telegram.

4. Restart the backend server.

## Features

### 1. /start Command
When users send `/start` to your bot or open the mini app for the first time:
- New users receive a welcome message explaining the game
- Existing users get a welcome back message with their stats (level, coins, stars)
- User's chat ID is saved for future broadcasts

### 2. Daily Broadcast at 8 AM UTC
Every day at 8:00 AM UTC, all users receive:
- A reminder to play daily puzzles
- Encouragement to check leaderboards
- Tips to complete tasks for bonus coins

### 3. Admin Commands (Authorized Users Only)

**`/payouts [status]`** - View stars payouts
- Status options: `pending`, `paid`, `failed`, `manual`, `all`
- Default: `pending`
- Shows up to 20 most recent payouts
- Example: `/payouts pending`

**`/process [limit]`** - Process pending payouts
- Limit: number of payouts to process (default: 10)
- Processes pending and failed payouts
- Returns summary of results
- Example: `/process 25`

**`/precheck`** - Check TON payout readiness
- Verifies TON config and payout mode
- Validates derived treasury wallet matches configured wallet
- Checks treasury wallet activation state, balance, and seqno
- Shows whether auto-payout is ready before running `/process`

**`/stats`** - View system statistics
- Shows payout status counts
- Shows total user count
- Lists available admin commands

**`/dailybroadcast`** or **`/senddaily`** - Send leaderboard reminders on-demand
- Sends reminders to users eligible for weekly/monthly leaderboards
- Sends reminders to inactive users with a win-bonus offer
- Bypasses the scheduled time
- Shows delivery statistics (weekly, monthly, inactive counts)
- Example: `/dailybroadcast` or `/senddaily`
- Note: The scheduler keeps running as usual

### Authorization

Admin commands require your Telegram ID to be in the `TELEGRAM_ADMIN_IDS` environment variable. Multiple admins can be added using comma-separated IDs:

```env
TELEGRAM_ADMIN_IDS=123456789,987654321,555666777
```

Unauthorized users will receive an "Admin access only" message.

## Configuration

The daily broadcast time is currently hardcoded to 8:00 AM UTC. To change it, edit:
```javascript
// In backend/services/telegramBot.js
scheduledTime.setUTCHours(8, 0, 0, 0); // Change 8 to your desired hour
```

## Testing

1. Start your bot by messaging it in Telegram: `/start`
2. Check the backend logs for confirmation
3. The daily broadcast will run automatically at 8 AM UTC
4. Test admin commands (if authorized):
   - `/stats` - View system stats
   - `/precheck` - Verify TON payout readiness
   - `/payouts` - View pending payouts
   - `/process 5` - Process 5 payouts

## Database Changes

Added `telegramChatId` field to User model to store chat IDs for bot messages.
