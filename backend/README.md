# One Move Game - Backend Server

Backend API server for One Move Game with MongoDB database.

## Features

- ✅ User authentication (register, login, guest accounts)
- ✅ Daily Puzzle management
- ✅ Leaderboard system
- ✅ User progress tracking
- ✅ Game statistics
- ✅ Coin management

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
https://YOUR_BACKEND_DOMAIN/api/postback/monetag?telegram_id={telegram_id}&event={event}&estimated_price={estimated_price}&token=YOUR_SECRET
```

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
