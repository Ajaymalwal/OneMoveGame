
# One Move Only — Project Summary for AI Assistants

## Overview
One Move Only is a minimalist puzzle game built as a Telegram Mini App (TMA). The player gets exactly one move to solve a 4×4 grid puzzle. The game emphasizes fair, deterministic puzzles where exactly one move can win. The project includes a React/Vite frontend, a Node/Express/MongoDB backend, Telegram authentication (HMAC-verified `initData`), daily puzzle mode, tasks/reward system, and leaderboards.

## Core Game Concept
- **Grid:** 4×4 numbers
- **Target:** A single target sum displayed to the player
- **Move:** Rotate exactly one row or one column by one step
	- Row: left or right
	- Column: up or down
- **Win Condition:** Any row or column sums to the target after the move
- **Fairness Rule:** Initially no row/column equals target, and exactly ONE move solves the puzzle

## Key Modes
1. **Normal Mode**
	 - Standard puzzles with progression and coins
2. **Daily Puzzle**
	 - One deterministic puzzle per UTC date (same for all users)
	 - One attempt per day
	 - Higher reward
	 - Deterministic generation from date-based seed
3. **Map / Level Select**
	 - Progression-style screen with levels

## Frontend (React + Vite)
**Location:** [src](src)

### Main Entry
- [src/main.jsx](src/main.jsx)
- [src/App.jsx](src/App.jsx)

### Screens
- [src/components/screens/HomeScreen.jsx](src/components/screens/HomeScreen.jsx)
- [src/components/screens/GameScreen.jsx](src/components/screens/GameScreen.jsx)
- [src/components/screens/WinScreen.jsx](src/components/screens/WinScreen.jsx)
- [src/components/screens/FailScreen.jsx](src/components/screens/FailScreen.jsx)
- [src/components/screens/DailyPuzzleScreen.jsx](src/components/screens/DailyPuzzleScreen.jsx)
- [src/components/screens/LevelSelectScreen.jsx](src/components/screens/LevelSelectScreen.jsx)
- [src/components/screens/LeaderboardScreen.jsx](src/components/screens/LeaderboardScreen.jsx)
- [src/components/screens/ProfileScreen.jsx](src/components/screens/ProfileScreen.jsx)
- [src/components/screens/TasksScreen.jsx](src/components/screens/TasksScreen.jsx)
- [src/components/screens/TelegramLoginScreen.jsx](src/components/screens/TelegramLoginScreen.jsx)

### UI Components
- [src/components/Grid.jsx](src/components/Grid.jsx) — 4×4 grid UI
- [src/components/BottomNav.jsx](src/components/BottomNav.jsx) — bottom navigation
- [src/components/PuzzleDebugOverlay.jsx](src/components/PuzzleDebugOverlay.jsx) — in-game debug overlay

### Game Logic
- [src/utils/gameLogic.js](src/utils/gameLogic.js)
	- Rotate row/col functions
	- Win condition checks
	- Puzzle generation
	- `countWinningMoves` and `validatePuzzle` for fairness guarantee

### Daily Puzzle Logic
- [src/game/dailyPuzzle.js](src/game/dailyPuzzle.js)
	- Deterministic puzzle generation (date-seeded)
	- One-attempt-per-day enforcement logic
	- Fallback puzzle support
- Tests: [src/game/dailyPuzzle.test.js](src/game/dailyPuzzle.test.js)

### Persistence / Cache
- [src/utils/persistence.js](src/utils/persistence.js)
	- Local caching for user, puzzles, leaderboard, daily puzzle
	- Cache durations & update helpers

### API Services
- [src/services/api.js](src/services/api.js) — API client
- [src/services/telegram.js](src/services/telegram.js) — Telegram WebApp SDK helpers

### Styling
- Tailwind CSS
- Global styles: [src/index.css](src/index.css)
- Vite config: [vite.config.js](vite.config.js)

## Backend (Node.js + Express + MongoDB)
**Location:** [backend](backend)

### Server & Config
- [backend/server.js](backend/server.js) — Express app entry
- [backend/config/db.js](backend/config/db.js) — MongoDB connection

### Models
- [backend/models/User.js](backend/models/User.js)
- [backend/models/DailyPuzzle.js](backend/models/DailyPuzzle.js)
- [backend/models/DailyPuzzleAttempt.js](backend/models/DailyPuzzleAttempt.js)
- [backend/models/Leaderboard.js](backend/models/Leaderboard.js)
- [backend/models/GameStats.js](backend/models/GameStats.js)
- [backend/models/Task.js](backend/models/Task.js)

### Routes
- [backend/routes/auth.js](backend/routes/auth.js)
	- Telegram auth endpoints (`/api/auth/telegram`)
	- Test auth endpoint (`/api/auth/telegram/test` for dev)
- [backend/routes/dailyPuzzle.js](backend/routes/dailyPuzzle.js)
	- Daily puzzle retrieval and submission
- [backend/routes/user.js](backend/routes/user.js)
	- User profile, completion, stats, tasks
- [backend/routes/tasks.js](backend/routes/tasks.js)
	- CRUD for tasks

### Middleware
- [backend/middleware/auth.js](backend/middleware/auth.js)
	- JWT auth
	- Telegram `initData` verification

### Telegram Utilities
- [backend/utils/telegram.js](backend/utils/telegram.js)
	- HMAC verification
	- Test data generation
	- User extraction from initData

## Authentication & Security
- Telegram Mini App uses `initData` HMAC verification
- Backend verifies `initData` signature using bot token
- JWT returned for authenticated API requests
- Dev test flow supported via `/api/auth/telegram/test`

## Rewards & Economy
- **Coins** are the primary currency
- Used for undo, extra attempts, tasks, and rewards
- Daily puzzle rewards higher than normal puzzles

## Environment Configuration
### Frontend (.env.local)
- `VITE_API_URL`
- `VITE_TELEGRAM_BOT_USERNAME`
- `VITE_DEBUG`

### Backend (.env)
- `MONGODB_URI`
- `JWT_SECRET`
- `TELEGRAM_BOT_TOKEN`
- `PORT`
- `CORS_ORIGIN`

## Testing & QA
- Daily puzzle tests: [src/game/dailyPuzzle.test.js](src/game/dailyPuzzle.test.js)
- Game logic tests: [src/utils/gameLogic.test.js](src/utils/gameLogic.test.js)
- Backend tests: [backend/test-server.js](backend/test-server.js), [backend/test-api.js](backend/test-api.js)
- Manual checklists: [DAILY_PUZZLE_CHECKLIST.md](DAILY_PUZZLE_CHECKLIST.md), [TESTING_GUIDE.md](TESTING_GUIDE.md)

## Documentation Index
- [README.md](README.md)
- [QUICK_START.md](QUICK_START.md)
- [BACKEND_SETUP.md](BACKEND_SETUP.md)
- [BACKEND_STATUS.md](BACKEND_STATUS.md)
- [AUTH_IMPLEMENTATION_INDEX.md](AUTH_IMPLEMENTATION_INDEX.md)
- [IMPLEMENTATION_SUMMARY.md](IMPLEMENTATION_SUMMARY.md)
- [DAILY_PUZZLE.md](DAILY_PUZZLE.md)
- [DAILY_PUZZLE_ARCHITECTURE.md](DAILY_PUZZLE_ARCHITECTURE.md)
- [DAILY_PUZZLE_IMPLEMENTATION.md](DAILY_PUZZLE_IMPLEMENTATION.md)
- [GAME_AND_TASK_COMPLETION.md](GAME_AND_TASK_COMPLETION.md)
- [PUZZLE_VERIFICATION.md](PUZZLE_VERIFICATION.md)

## Critical Design Rules (Must Not Break)
1. Exactly one move must solve each puzzle.
2. No row/column equals target before the move.
3. Daily puzzle must be deterministic by date (UTC).
4. One attempt per user per day.
5. Server must verify Telegram initData and never trust client-only “solved” flags.

## Quick Start (Local)
1. Backend
	 - `cd backend`
	 - `cp .env.example .env`
	 - `npm install`
	 - `npm run dev`
2. Frontend
	 - `cp .env.example .env.local`
	 - `npm install`
	 - `npm run dev`

## Build & Deploy
- Frontend build: `npm run build`
- Backend run: `node backend/server.js`
- Ensure production env values are set

## Primary Tech Stack
- **Frontend:** React 18, Vite, Tailwind CSS
- **Backend:** Node.js, Express, MongoDB (Mongoose)
- **Auth:** Telegram Mini App `initData` HMAC + JWT
- **Testing:** Node scripts + manual checklists

## Known Constraints
- Telegram context required for production login
- Local dev uses test auth endpoint
- Daily puzzle must remain deterministic and fair

