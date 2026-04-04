# One Move Only - Game App

A minimalist puzzle game built as a Telegram Mini App with a backend-authoritative rules engine.

## Current Status (Feb 2026)

- Backend-authoritative puzzle system is complete and documented
- Telegram authentication flow is implemented (dev test login + production initData)
- Daily puzzle backend flow is implemented (one-per-day enforced)
- Frontend migration to backend-authoritative endpoints is in progress

See [TASK_COMPLETE_SUMMARY.md](TASK_COMPLETE_SUMMARY.md) and [FRONTEND_MIGRATION_CHECKLIST.md](FRONTEND_MIGRATION_CHECKLIST.md) for details.

## Project Structure

```
backend/
├── routes/                   # API endpoints (game, daily puzzle, auth)
├── models/                   # MongoDB models
├── utils/                    # Shared puzzle logic, Telegram helpers
└── server.js                 # Express server

src/
├── components/
│   ├── Grid.jsx              # 4x4 grid component
│   └── screens/
│       ├── HomeScreen.jsx    # Main menu
│       ├── GameScreen.jsx    # Gameplay (migration in progress)
│       ├── DailyPuzzleScreen.jsx
│       ├── LeaderboardScreen.jsx
│       ├── ProfileScreen.jsx
│       ├── TelegramLoginScreen.jsx
│       ├── WinScreen.jsx     # Victory screen
│       └── FailScreen.jsx    # Failure screen
├── services/
│   ├── api.js                # Backend API client
│   └── telegram.js           # Telegram SDK wrapper
├── utils/
│   ├── gameLogic.js          # Shared client-side helpers
│   └── persistence.js        # Local cache helpers
├── App.jsx                   # Main app component
├── main.jsx                  # Entry point
└── index.css                 # Global styles
```

## Getting Started

1. Backend setup:
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

2. Frontend setup (new terminal):
```bash
cd ..
cp .env.example .env.local
npm install
npm run dev
```

3. Build for production:
```bash
npm run build
```

For full details, see [QUICK_START.md](QUICK_START.md).

## Technology Stack

- **React 18** - UI framework
- **Vite** - Build tool
- **Tailwind CSS** - Styling
- **Telegram Mini App SDK** - Telegram integration

## Admin Bot Commands

Telegram bot admin payout/broadcast commands are documented in [backend/README.md](backend/README.md) under **Telegram Bot Admin Ops**.

## Game Rules

- 4×4 grid with numbers
- Player gets exactly **1 move** to solve the puzzle
- Can rotate one row or column once
- Win condition: Any row/column sum equals target
- Coins are earned on wins and losses
- Undo available via coins or ads

## Reward Rules

- New user join bonus: `+0.01 TON` (granted once at account creation)
- First game played bonus: `+0.02 TON` (granted once on first submitted game)
- First-hour speed bonus: `+0.01 TON` (extra, if first submitted game is within 1 hour of registration)
- First submitted game can grant up to `0.03 TON` total (`0.02 + 0.01`) in addition to join bonus
- Total welcome-path TON can be up to `0.04 TON` (`0.01 join + 0.02 first play + 0.01 first hour`)

These bonuses are one-time and tracked server-side to prevent duplicate claims.

## Daily Active (DA) Rules

- DA appears at the top of the Tasks tab as the **Daily Active Line**.
- Users can unlock only after they **play and win at least 1 game on the same day**.
- Rewards alternate by day number in the active streak:
	- Odd days (`1, 3, 5, ...`): `+0.01 TON` (TON icon)
	- Even days (`2, 4, 6, ...`): coins (gift icon)
- User must click **Unlock Today** to claim the reward after winning.
- Streak advances only on successful claim; missing a day resets the next claim day to Day 1.
- Day 1 is mapped to first-game bonus logic:
	- If first-game TON bonus is not yet granted, Day 1 credits that bonus.
	- If first-game bonus was already granted earlier, Day 1 claim is marked without duplicate TON credit.

## Development Workflow

1. ✅ Backend-authoritative puzzle logic and APIs
2. ✅ Telegram authentication (dev + production)
3. ✅ Daily puzzle backend flow (one-per-day enforced)
4. ✅ Leaderboard and rewards models/routes
5. ⏳ Frontend migration to backend-authoritative endpoints
6. ⏳ Undo flow connected to backend coin spend
7. ⏳ UI transitions polish
8. ⏳ End-to-end testing

## Next Steps

1. Complete frontend migration (GameScreen + DailyPuzzleScreen)
2. Run backend + frontend integration tests
3. Hook undo flow to backend coin spend
4. Polish UI transitions and feedback
5. Prepare production deployment
