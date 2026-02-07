# Telegram Mini App Authentication Setup Guide

## Overview
This game now uses **Telegram Mini App** for authentication. In production, users log in via Telegram, and their data is stored in MongoDB with local browser persistence to minimize server calls.

## Features
- ✅ Telegram Mini App authentication (production)
- ✅ Test mode with mock Telegram data (development)
- ✅ Automatic user creation on first login
- ✅ Local persistence of game data (non-sensitive)
- ✅ JWT token-based session management
- ✅ MongoDB user data storage

---

## Backend Setup

### 1. Install Dependencies
```bash
cd backend
npm install
```

### 2. Environment Configuration

Create a `.env` file in the `backend/` directory:

```env
# Environment
NODE_ENV=development

# Database
MONGODB_URI=mongodb://localhost:27017/one-move-game

# JWT Secret (generate a strong random string)
JWT_SECRET=your-super-secret-key-minimum-32-characters-long

# Telegram Bot Token (get from BotFather)
TELEGRAM_BOT_TOKEN=your_bot_token_here

# Server
PORT=5000

# CORS Origins
CORS_ORIGIN=http://localhost:5173,http://localhost:3000,https://yourdomain.com
```

### 3. MongoDB Setup

**Option A: Local MongoDB**
```bash
# Install MongoDB Community Edition
# https://docs.mongodb.com/manual/installation/

# Start MongoDB
mongod

# Or using Docker
docker run -d -p 27017:27017 --name mongodb mongo
```

**Option B: MongoDB Atlas (Cloud)**
```
1. Go to https://www.mongodb.com/cloud/atlas
2. Create an account and cluster
3. Replace MONGODB_URI with your connection string:
   MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/one-move-game
```

### 4. Telegram Bot Setup

1. Open Telegram and search for **@BotFather**
2. Use `/newbot` command to create a new bot
3. Copy the token and add to `.env` as `TELEGRAM_BOT_TOKEN`
4. Use `/setdomain` to set your bot's domain for mini app
5. Use `/newapp` to create a new Mini App

### 5. Start Backend Server

```bash
cd backend
npm start

# For development with auto-reload:
npm run dev
```

Expected output:
```
╔════════════════════════════════════════╗
║   🎮 One Move Game Backend Server    ║
╠════════════════════════════════════════╣
║  Server: http://localhost:5000        ║
║  Health: http://localhost:5000/health ║
║  Environment: development             ║
╚════════════════════════════════════════╝
```

---

## Frontend Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Environment Configuration

Create a `.env.local` file in the root directory:

```env
VITE_API_URL=http://localhost:5000/api
VITE_TELEGRAM_BOT_USERNAME=your_bot_username
VITE_DEBUG=true
```

### 3. Development Server

```bash
npm run dev
```

The app will start at `http://localhost:5173`

### 4. Build for Production

```bash
npm run build
npm run preview
```

---

## Authentication Flow

### Production (Telegram Mini App)

```
1. User opens Telegram Mini App
2. App initializes Telegram SDK
3. Telegram passes `initData` to the app
4. App sends initData to backend
5. Backend verifies HMAC signature
6. User found → Login / New user → Create & Login
7. Backend returns JWT token + user data
8. Frontend stores token + caches user data
```

### Development (Test Mode)

```
1. App detects not in Telegram context
2. Shows test login interface
3. User enters test user ID (or uses default)
4. App requests test data from backend
5. Backend generates test Telegram data with valid HMAC
6. Same authentication flow as production
```

---

## API Endpoints

### Authentication

**POST** `/api/auth/telegram`
```json
Request:
{
  "initData": "user=%7B%22id%22%3A123456789..."
}

Response (Success):
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "_id": "user_db_id",
    "telegramId": 123456789,
    "telegramUsername": "john_doe",
    "telegramFirstName": "John",
    "coins": 150,
    "currentLevel": 1,
    "completedLevels": [],
    "dailyPuzzleStats": { ... }
  }
}

Response (Error):
{
  "message": "Invalid Telegram data",
  "error": "Hash verification failed"
}
```

**POST** `/api/auth/telegram/test` (DEV ONLY)
```json
Request:
{
  "userId": 123456789
}

Response:
{
  "success": true,
  "testData": {
    "user": { ... },
    "auth_date": 1706234567,
    "hash": "abc123...",
    "initData": "user=%7B%22id%22..."
  },
  "message": "Use the initData field to authenticate"
}
```

---

## Local Persistence

The frontend caches non-sensitive data locally to reduce server calls:

### Cached Data
- ✅ User profile (minimal)
- ✅ Game progress
- ✅ Puzzles by level
- ✅ Leaderboard (hourly)
- ✅ Daily puzzle (daily)

### NOT Cached
- ❌ Authentication tokens (localStorage only)
- ❌ Sensitive user data

### Cache Duration
- User data: 24 hours
- Puzzles: 7 days
- Leaderboard: 1 hour
- Daily puzzle: 24 hours
- Game state: 1 hour

### Usage
```javascript
import { 
  saveUserData, 
  getCachedUserData,
  cachePuzzle,
  getCachedPuzzle,
  cacheLeaderboard,
  getCachedLeaderboard
} from '@/utils/persistence'

// Save user data
saveUserData(userData)

// Get cached user
const cached = getCachedUserData()

// Cache puzzle
cachePuzzle(level, puzzleData)

// Get cached puzzle
const puzzle = getCachedPuzzle(level)
```

---

## Development Testing

### Test User Credentials
When in development mode, use these test user IDs:
- `123456789` - Default test user
- `987654321` - Another test user
- Any valid integer

### Test Endpoints

**Get test data:**
```bash
curl -X POST http://localhost:5000/api/auth/telegram/test \
  -H "Content-Type: application/json" \
  -d '{"userId": 123456789}'
```

**Authenticate with test data:**
```bash
# First get test data
TEST_DATA=$(curl -s -X POST http://localhost:5000/api/auth/telegram/test \
  -H "Content-Type: application/json" \
  -d '{"userId": 123456789}')

# Extract initData and authenticate
curl -X POST http://localhost:5000/api/auth/telegram \
  -H "Content-Type: application/json" \
  -d "{\"initData\": \"$(echo $TEST_DATA | jq -r '.testData.initData')\"}"
```

---

## Troubleshooting

### Issue: "Invalid Telegram data" error
**Solution:**
- Verify `TELEGRAM_BOT_TOKEN` is correct
- In dev mode, ensure `NODE_ENV=development`
- Clear browser cache and localStorage

### Issue: MongoDB connection fails
**Solution:**
- Check if MongoDB is running: `ps aux | grep mongod`
- Verify connection string in `.env`
- Check firewall/network access to MongoDB port (27017)

### Issue: CORS errors
**Solution:**
- Add your frontend URL to `CORS_ORIGIN` in `.env`
- Use correct API URL in frontend `.env.local`
- Verify backend is running

### Issue: Token expiration
**Solution:**
- Token expires after 30 days
- Clear localStorage to force re-login
- Implement token refresh endpoint if needed

---

## Production Deployment

### Environment Variables (Production)

```env
NODE_ENV=production

MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/one-move-game

JWT_SECRET=generate-a-strong-random-secret-string-here

TELEGRAM_BOT_TOKEN=get-from-BotFather

CORS_ORIGIN=https://yourtelegram-miniapp-domain.com

PORT=5000
```

### Deploy Backend

**Using Heroku:**
```bash
heroku login
heroku create your-app-name
git push heroku main
heroku config:set JWT_SECRET=your-secret
heroku config:set TELEGRAM_BOT_TOKEN=your-token
heroku config:set MONGODB_URI=your-mongodb-uri
```

**Using Docker:**
```bash
docker build -t one-move-game-backend .
docker run -p 5000:5000 \
  -e JWT_SECRET=your-secret \
  -e TELEGRAM_BOT_TOKEN=your-token \
  -e MONGODB_URI=mongodb-uri \
  one-move-game-backend
```

### Deploy Frontend

**Build and deploy:**
```bash
npm run build
# Deploy dist/ folder to CDN or server
```

---

## File Structure

### Backend Changes
```
backend/
├── models/
│   └── User.js (updated for Telegram)
├── routes/
│   └── auth.js (added /telegram endpoints)
├── middleware/
│   └── auth.js (added Telegram verification)
├── utils/
│   └── telegram.js (NEW - Telegram utilities)
└── .env.example (NEW)
```

### Frontend Changes
```
src/
├── services/
│   ├── api.js (added Telegram auth endpoints)
│   └── telegram.js (NEW - Telegram SDK wrapper)
├── components/screens/
│   └── TelegramLoginScreen.jsx (NEW)
├── utils/
│   └── persistence.js (NEW - Local persistence)
├── App.jsx (updated for auth flow)
└── .env.example (NEW)
```

---

## Next Steps

1. ✅ Set up MongoDB
2. ✅ Create Telegram bot via BotFather
3. ✅ Configure `.env` files
4. ✅ Run backend server
5. ✅ Run frontend dev server
6. ✅ Test with mock data
7. ✅ Deploy to production

---

## Support

For issues or questions:
- Check the debug console in the browser
- Check backend logs: `tail -f backend.log`
- Verify all `.env` variables are set correctly
- Ensure MongoDB is running and accessible
