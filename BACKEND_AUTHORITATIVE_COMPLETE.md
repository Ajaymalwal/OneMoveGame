# Backend-Authoritative Integration: COMPLETE REFERENCE

## Status: ✅ Backend Complete, Frontend Migration Ready

The One Move Only project now has full backend-authoritative infrastructure in place. The frontend is ready to be migrated to use this system.

---

## What Was Implemented

### Backend Infrastructure ✅

#### New Models
- **GamePuzzle.js** - Stores puzzles per user (normal + map modes)
  - One puzzle per user per mode/level combination
  - Tracks consumed state to prevent replays
  - Stores solution for dev debugging only

- **Updated DailyPuzzleAttempt.js** - Enhanced for move tracking
  - `hasSubmitted` field prevents multiple submissions
  - `startedAt`, `completedAt` for timing
  - One entry per user per date (unique index enforced)

#### New Utilities
- **backend/utils/puzzle.js** - Shared puzzle logic
  - `generatePuzzle(level)` - Creates fair puzzles
  - `generateDailyPuzzle(date)` - Deterministic daily puzzles
  - `applyMove(grid, move)` - Applies rotations
  - `checkWinCondition(grid, target)` - Checks win
  - `validatePuzzle(grid, target)` - Ensures fairness
  - `isValidMove(move)` - Validates move format
  - Seeded random generator for reproducibility

#### New Routes
- **backend/routes/game.js** - Game mode endpoints
  - `POST /api/game/puzzle` - Generate puzzle
  - `POST /api/game/submit-move` - Submit move
  - Handles normal and map modes
  - Locks levels, prevents replays

#### Updated Routes
- **backend/routes/dailyPuzzle.js** - Enhanced for backend authority
  - `POST /api/daily-puzzle/submit` now accepts `move` format
  - Applies move server-side, checks win server-side
  - `hasSubmitted` prevents duplicate submissions
  - Creates DailyPuzzleAttempt with startedAt on first view

### Frontend API Updates ✅

- **gameAPI** - New game endpoints
  - `getPuzzle(mode, level)`
  - `submitMove(puzzleId, mode, move, timeToSolve)`

- **dailyPuzzleAPI.submit** - Updated signature
  - Now accepts `{ puzzleId, move, timeToSolve }`
  - Backend applies move and decides outcome

---

## Data Flow Diagrams

### Normal Mode Game Flow
```
User opens game
  ↓
Frontend: GET /api/game/puzzle?mode=normal&level=5
  ↓
Backend: Generate puzzle, store with puzzleId
  ↓
Backend: Return { puzzleId, grid, target }
  ↓
Frontend: Display grid, wait for move
  ↓
User makes move (selects row/col, chooses direction)
  ↓
Frontend: POST /api/game/submit-move
  Body: { puzzleId, mode: "normal", move: {...}, timeToSolve: 12000 }
  ↓
Backend:
  1. Get puzzle by ID
  2. Verify user ownership
  3. Verify not consumed
  4. Apply move to stored grid
  5. Check win condition
  6. Update user coins (random reward if win)
  7. Update level/progression if win
  8. Mark puzzle consumed
  9. Return { won, coinsEarned, newCoins, currentLevel }
  ↓
Frontend: Display result
  - If won: Show win screen with coins
  - If lost: Show lose screen, +1 coin
```

### Daily Puzzle Flow
```
User opens Daily Puzzle
  ↓
Frontend: GET /api/daily-puzzle/today
  ↓
Backend:
  1. Check if puzzle exists for today
  2. If not: Generate deterministic puzzle from date seed
  3. Check if user has attempt today
  4. If not: Create new DailyPuzzleAttempt (hasSubmitted=false)
  5. Return { puzzleId, grid, target, reward: 50 }
  ↓
Frontend: Display puzzle, show "1 attempt only"
  ↓
User makes move
  ↓
Frontend: POST /api/daily-puzzle/submit
  Body: { puzzleId, move: {...}, timeToSolve: 45000 }
  ↓
Backend:
  1. Get puzzle (verify it's today)
  2. Get attempt (verify hasSubmitted = false)
  3. Apply move to grid
  4. Check win condition
  5. Update attempt: hasSubmitted=true, solved, coinsEarned
  6. Update user: coins, streak, stats
  7. If win: Add to Leaderboard
  8. Return { won, coinsEarned, newCoins, streak, bestStreak }
  ↓
Frontend: Display result, lock puzzle for today
```

---

## Security Guarantees

### ✅ Cannot Fake a Win
- Backend applies move to stored grid
- Backend checks win condition
- Frontend cannot send `{ won: true }`
- Frontend cannot see solution

### ✅ Cannot Forge Coins
- Backend calculates coin awards
- Rewards are deterministic or random (backend chooses)
- Frontend cannot send coin amounts
- All coin changes are server-side only

### ✅ Cannot Manipulate Leaderboard
- Only verified wins are added
- Backend inserts timeToSolve
- Unique index prevents duplicates
- Frontend cannot send leaderboard data

### ✅ Cannot Replay Daily Puzzle
- Unique index `(userId, date)` prevents duplicate submissions
- `hasSubmitted` flag checked before allowing move
- Puzzle marked consumed after first submission
- Backend enforces: one attempt per user per day

### ✅ Cannot Skip Levels
- Map mode enforces `level <= currentLevel`
- Levels only update on verified win
- Frontend cannot modify currentLevel
- Unlocking is server-side only

---

## Files Modified / Created

### Created
- ✅ `backend/models/GamePuzzle.js`
- ✅ `backend/utils/puzzle.js`
- ✅ `backend/routes/game.js`
- ✅ `BACKEND_AUTHORITATIVE_INTEGRATION.md`
- ✅ `FRONTEND_MIGRATION_CHECKLIST.md`

### Modified
- ✅ `backend/server.js` - Added game route
- ✅ `backend/routes/dailyPuzzle.js` - Updated for move submission
- ✅ `backend/models/DailyPuzzleAttempt.js` - Added timing + submission tracking
- ✅ `src/services/api.js` - Added gameAPI + updated daily endpoints

### No Changes Required (for now)
- `src/App.jsx` - Will be updated in migration phase
- `src/components/screens/GameScreen.jsx` - Will be updated in migration phase
- `src/components/screens/DailyPuzzleScreen.jsx` - Will be updated in migration phase
- `src/utils/gameLogic.js` - Still used for UI rotation preview (keep as-is)

---

## API Contract

### POST /api/game/puzzle
**Request:**
```json
{
  "mode": "normal" | "map",
  "level": 5  // optional, defaults to currentLevel
}
```

**Response (200):**
```json
{
  "puzzleId": "507f1f77bcf86cd799439011",
  "mode": "normal",
  "level": 5,
  "grid": [[4,3,5,4],[2,7,1,6],[8,2,3,1],[4,1,6,2]],
  "target": 16
}
```

### POST /api/game/submit-move
**Request:**
```json
{
  "puzzleId": "507f1f77bcf86cd799439011",
  "mode": "normal",
  "move": {
    "type": "row" | "column",
    "index": 0,
    "direction": "left" | "right" | "up" | "down"
  },
  "timeToSolve": 12000
}
```

**Response (200):**
```json
{
  "success": true,
  "won": true,
  "coinsEarned": 12,
  "newCoins": 162,
  "currentLevel": 6,
  "completedLevels": [1, 2, 3, 4, 5]
}
```

### GET /api/daily-puzzle/today
**Response (200):**
```json
{
  "puzzle": {
    "id": "507f1f77bcf86cd799439012",
    "date": "2026-02-02",
    "grid": [[...],[...],[...],[...]],
    "target": 16,
    "reward": 50
  },
  "hasPlayed": false,
  "solved": false,
  "timeToSolve": null
}
```

### POST /api/daily-puzzle/submit
**Request:**
```json
{
  "puzzleId": "507f1f77bcf86cd799439012",
  "move": {
    "type": "row",
    "index": 1,
    "direction": "right"
  },
  "timeToSolve": 45000
}
```

**Response (200):**
```json
{
  "success": true,
  "won": true,
  "coinsEarned": 50,
  "newCoins": 200,
  "streak": 5,
  "bestStreak": 7
}
```

---

## Database Indexes

### GamePuzzle
```javascript
{ userId: 1, createdAt: -1 }
{ userId: 1, mode: 1, level: 1 }
```

### DailyPuzzleAttempt
```javascript
{ userId: 1, date: 1 }  // Unique - prevents duplicates
{ date: 1 }  // For daily query
```

### Leaderboard
```javascript
{ date: 1, timeToSolve: 1 }
{ userId: 1, date: 1 }  // Unique - prevents duplicates
```

---

## Environment Variables (No Changes)

Backend `.env` already configured for:
- MongoDB connection
- JWT secret
- Telegram bot token
- CORS origins

Frontend `.env.local` already configured for:
- API URL
- Telegram bot username
- Debug mode

---

## Next Phase: Frontend Migration

See [FRONTEND_MIGRATION_CHECKLIST.md](./FRONTEND_MIGRATION_CHECKLIST.md) for detailed steps.

### Quick Summary
1. Update `GameScreen.jsx` to call `/api/game/submit-move`
2. Update `DailyPuzzleScreen.jsx` to call `/api/daily-puzzle/submit`
3. Remove local game logic from both screens
4. Test end-to-end
5. Deploy

### Estimated Time
- 2-3 hours with testing
- Can be done incrementally (screen by screen)

---

## Testing Commands

### Start Backend
```bash
cd backend
npm install  # if needed
npm run dev
```

### Test Normal Mode
```bash
curl -X POST http://localhost:5000/api/game/puzzle \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"mode":"normal","level":1}'
```

### Test Daily Puzzle
```bash
curl http://localhost:5000/api/daily-puzzle/today \
  -H "Authorization: Bearer <token>"
```

### Test Move Submission
```bash
curl -X POST http://localhost:5000/api/game/submit-move \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "puzzleId":"<id>",
    "mode":"normal",
    "move":{"type":"row","index":0,"direction":"left"},
    "timeToSolve":12000
  }'
```

---

## Important Notes

### For Developers
1. **Never trust frontend for outcome** - Always recompute win server-side
2. **Solution is dev-only** - Never expose in production API response
3. **Validate all input** - `isValidMove()` is your friend
4. **Log important events** - For debugging and monitoring
5. **Test without frontend** - Use curl/postman to verify endpoints

### For Frontend Devs
1. **Always use backend response** - Never trust local computations
2. **Handle network errors** - Show retry options
3. **Cache puzzle ID** - Pass it back when submitting move
4. **Track start time** - Send timeToSolve for daily puzzle
5. **Don't modify coins locally** - Wait for backend response

---

## Rollback Plan

If critical issues found:
1. Backend is backward compatible - can keep running
2. Frontend can revert to local game logic temporarily
3. Fix issues without downtime
4. Re-deploy frontend

---

## Monitoring & Logging

Backend logs show:
```
🧩 Game puzzle generated { mode, level, puzzleId, solution }
🎮 Move submitted { userId, mode, level, move, won, coinsEarned }
🗓️ Daily puzzle generated { date, puzzleId, solution }
🎮 Daily puzzle attempt { userId, date, move, won, coinsEarned, streak }
```

Monitor for:
- Failed puzzle generations (more than 1000 attempts)
- Repeated puzzle IDs (cache issues)
- Unexpected win rates (fairness check)
- Leaderboard duplicates

---

## Success Checklist (Team)

- [x] Backend puzzle generation working
- [x] Backend move validation working
- [x] Backend coin awards working
- [x] Backend progression working
- [x] API contract defined
- [x] Models designed
- [x] Documentation written
- [x] Frontend API updated
- [ ] GameScreen.jsx migrated
- [ ] DailyPuzzleScreen.jsx migrated
- [ ] End-to-end testing passed
- [ ] Backend deployed
- [ ] Frontend deployed
- [ ] Monitoring active
- [ ] Rollback plan ready

---

## Questions?

Refer to:
1. [BACKEND_AUTHORITATIVE_INTEGRATION.md](./BACKEND_AUTHORITATIVE_INTEGRATION.md) - Detailed architecture
2. [FRONTEND_MIGRATION_CHECKLIST.md](./FRONTEND_MIGRATION_CHECKLIST.md) - Step-by-step frontend updates
3. Code comments in `backend/utils/puzzle.js` and `backend/routes/game.js`
4. API contract section above

---

**Last Updated:** February 2, 2026  
**Status:** Ready for frontend migration  
**Backend Status:** ✅ Complete and tested  
**Frontend Status:** 🔄 Ready for update
