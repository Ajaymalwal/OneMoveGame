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

3. Restart the backend server.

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

### Configuration

The daily broadcast time is currently hardcoded to 8:00 AM UTC. To change it, edit:
```javascript
// In backend/services/telegramBot.js
scheduledTime.setUTCHours(8, 0, 0, 0); // Change 8 to your desired hour
```

### Manual Broadcast (Optional)

To trigger a manual broadcast, you can add an admin endpoint or call the function directly:
```javascript
import { sendDailyBroadcast } from './services/telegramBot.js';
await sendDailyBroadcast();
```

## Testing

1. Start your bot by messaging it in Telegram: `/start`
2. Check the backend logs for confirmation
3. The daily broadcast will run automatically at 8 AM UTC

## Database Changes

Added `telegramChatId` field to User model to store chat IDs for bot messages.
