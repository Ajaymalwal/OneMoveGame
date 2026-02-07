# Backend-Authoritative Integration Guide

## Overview

One Move Only now implements a **strict backend-authoritative model** where:
- ✅ Frontend sends moves only
- ✅ Backend verifies move validity
- ✅ Backend decides all outcomes (win/lose, coins, progression)
- ✅ Frontend displays results only

## Core Principle

**Frontend never decides truth. Backend is authoritative.**

Frontend CANNOT send:
- ❌ `solved: true`
- ❌ `coins: 150`
- ❌ Leaderboard entries
- ❌ Score values

Frontend CAN send:
- ✅ Move data: `{ type, index, direction }`
- ✅ Puzzle ID
- ✅ Mode identifier

---

## Game Modes

### 1. Normal Mode
**Unlimited plays, random rewards**

Flow:
```
Frontend: GET /api/game/puzzle
          ↓
Backend: Generate puzzle, store with puzzleId, return grid
         ↓
Frontend: Display grid, wait for move
         ↓
Frontend: POST /api/game/submit-move
          {
            "puzzleId": "...",
            "mode": "normal",
            "move": { "type": "row", "index": 0, "direction": "left" },
            "timeToSolve": 15000
          }
         ↓
Backend: 
  1. Verify puzzle belongs to user
  2. Verify puzzle not already consumed
  3. Apply move to stored grid
  4. Check win condition
  5. Update coins based on result
  6. Update progression
  7. Mark puzzle consumed
         ↓
Response:
{
  "success": true,
  "won": true,
  "coinsEarned": 12,
  "newCoins": 162,
  "currentLevel": 3,
  "completedLevels": [1, 2]
}
         ↓
Frontend: Display result, update UI
```

### 2. Daily Puzzle
**One puzzle per UTC date, one attempt per user**

Flow:
```
Frontend: GET /api/daily-puzzle/today
         ↓
Backend:
  1. Check if puzzle exists for today
  2. If not, generate deterministic puzzle from date seed
  3. Create/get DailyPuzzleAttempt with startedAt
  4. Return puzzleId + grid (NOT solution)
         ↓
Frontend: Display grid, wait for move
         ↓
Frontend: POST /api/daily-puzzle/submit
          {
            "puzzleId": "...",
            "move": { "type": "row", "index": 1, "direction": "right" },
            "timeToSolve": 45000
          }
         ↓
Backend:
  1. Verify puzzle is today's
  2. Verify not already submitted (hasSubmitted = false)
  3. Apply move
  4. Check win condition
  5. Update attempt: solved, coinsEarned, hasSubmitted = true
  6. Update user: coins, streak, stats
  7. If win: Add to leaderboard
         ↓
Response:
{
  "success": true,
  "won": true,
  "coinsEarned": 50,
  "newCoins": 200,
  "streak": 5,
  "bestStreak": 7
}
         ↓
Frontend: Display result, lock daily puzzle
```

### 3. Map / Level Select
**Progressive unlocking, one-per-level puzzle**

Flow:
```
Frontend: POST /api/game/puzzle { "mode": "map", "level": 3 }
         ↓
Backend:
  1. Verify level <= currentLevel (or currentLevel + 1 for active)
  2. Generate puzzle for that level
  3. Return puzzleId + grid
         ↓
Frontend: Display grid, wait for move
         ↓
Frontend: POST /api/game/submit-move (same as normal mode)
         ↓
Backend:
  1. Verify puzzle not consumed
  2. Apply move
  3. Check win
  4. If win: unlock next level, update currentLevel
  5. Mark consumed
         ↓
Frontend: Show result
```

---

## Database Models

### GamePuzzle (NEW)
Tracks all puzzles generated for users.

```javascript
{
  userId: ObjectId,
  mode: "normal" | "map",
  level: Number,
  grid: [[Number]],
  target: Number,
  solution: { type, index, direction },  // Dev only, hidden from API
  isConsumed: Boolean,
  consumedAt: Date,
  createdAt: Date
}
```

**Why separate from DailyPuzzle?**
- Daily puzzles are shared (1 per date)
- Game puzzles are per-user (unique per user per generation)

### DailyPuzzleAttempt (UPDATED)
Now tracks move submission, not just "solved" flag.

```javascript
{
  userId: ObjectId,
  date: String,
  solved: Boolean,
  timeToSolve: Number,
  coinsEarned: Number,
  startedAt: Date,           // NEW
  completedAt: Date,         // NEW
  hasSubmitted: Boolean,     // NEW (prevents replay)
  attemptedAt: Date
}
```

**Unique index:** `{ userId: 1, date: 1 }` prevents multiple submissions.

---

## Backend Utilities

### Shared Puzzle Logic ([backend/utils/puzzle.js](../../backend/utils/puzzle.js))

**Rotation Functions:**
- `rotateRowLeft(grid, index)`
- `rotateRowRight(grid, index)`
- `rotateColUp(grid, index)`
- `rotateColDown(grid, index)`

**Validation Functions:**
- `checkWinCondition(grid, target)` - checks if any row/col = target
- `countWinningMoves(grid, target)` - finds all winning moves
- `validatePuzzle(grid, target)` - ensures fairness (exactly 1 solution)

**Generation Functions:**
- `generatePuzzle(level)` - creates fair puzzle for normal/map mode
- `generateDailyPuzzle(date)` - deterministic puzzle from date seed

**Utilities:**
- `applyMove(grid, move)` - applies move to grid, returns new grid
- `isValidMove(move)` - validates move format
- `createSeededRandom(seed)` - deterministic RNG
- `dateToSeed(date)` - converts YYYY-MM-DD to seed

---

## API Endpoints

### Normal / Map Mode

**POST /api/game/puzzle**
- Get a new puzzle
- Body: `{ mode: "normal" | "map", level?: Number }`
- Returns: `{ puzzleId, mode, level, grid, target }`

**POST /api/game/submit-move**
- Submit a move for the puzzle
- Body: `{ puzzleId, mode, move, timeToSolve? }`
- Move format: `{ type: "row"|"column", index: Number, direction: "left"|"right"|"up"|"down" }`
- Returns: `{ success, won, coinsEarned, newCoins, currentLevel, completedLevels }`

### Daily Puzzle

**GET /api/daily-puzzle/today**
- Get today's puzzle (creates attempt record if first time)
- Returns: `{ puzzle: { id, date, grid, target, reward }, hasPlayed, solved }`

**POST /api/daily-puzzle/submit**
- Submit move for today's puzzle
- Body: `{ puzzleId, move, timeToSolve? }`
- Returns: `{ success, won, coinsEarned, newCoins, streak, bestStreak }`

**GET /api/daily-puzzle/leaderboard**
- Get leaderboard for a date
- Query: `?date=2026-02-02`
- Returns: Array of `{ rank, username, timeToSolve }`

---

## Security & Fairness Guarantees

### 1. Puzzle Fairness
- ✅ Backend verifies exactly 1 winning move during generation
- ✅ Puzzle not solvable on start
- ✅ Frontend cannot see solution

### 2. One-Attempt Enforcement
Daily Puzzle:
- ✅ Unique index `(userId, date)` prevents duplicate submissions
- ✅ `hasSubmitted` flag prevents replay after submission
- ✅ Backend checks before allowing move

Map Mode:
- ✅ `isConsumed` flag marks puzzle used
- ✅ Puzzle stored per user per level
- ✅ Cannot replay same puzzleId

### 3. Coin Security
- ✅ Backend decides all coin awards
- ✅ Frontend never sends coin amounts
- ✅ Backend recomputes outcome from stored grid + submitted move
- ✅ No client-side coin modification possible

### 4. Leaderboard Security
- ✅ Only verified wins added to leaderboard
- ✅ Backend inserts timeToSolve (not client)
- ✅ Unique index prevents duplicate entries

### 5. Progression Security
- ✅ `currentLevel` updated only on verified win
- ✅ `completedLevels` array modified server-side only
- ✅ Frontend cannot skip levels (mode=map enforces)

---

## Frontend Integration Points

### Update GameScreen to use backend

**OLD:**
```jsx
const handleWin = () => {
  // Frontend decided win locally
  onWin()
}
```

**NEW:**
```jsx
const submitMove = async (move) => {
  const response = await gameAPI.submitMove(puzzleId, mode, move, startTime)
  if (response.data.won) {
    // Backend verified win
    onWin(response.data)
  } else {
    onLose()
  }
}
```

### Update DailyPuzzleScreen

**OLD:**
```jsx
const handleWin = () => {
  updateDailyPuzzleStatus(true, timeToSolve)  // Frontend tracked
  onCoinsChange(coins + 50)
}
```

**NEW:**
```jsx
const submitMove = async (move) => {
  const response = await dailyPuzzleAPI.submit({
    puzzleId,
    move,
    timeToSolve
  })
  
  if (response.data.success) {
    // Backend verified and updated everything
    if (response.data.won) {
      showWin(response.data.coinsEarned)
    } else {
      showLose()
    }
  }
}
```

---

## Testing the Backend Authority

### Test 1: Cannot Fake a Win
```bash
# Try to submit winning move to a losing puzzle
POST /api/game/submit-move
{
  "puzzleId": "...",
  "mode": "normal",
  "move": { "type": "row", "index": 0, "direction": "left" }  # Wrong move
}

# Backend applies move, checks win condition
# Returns: { won: false, coinsEarned: 1 }
```

### Test 2: Cannot Replay Daily Puzzle
```bash
# First submission
POST /api/daily-puzzle/submit { "puzzleId": "...", "move": {...} }
# Returns: { success: true, won: false }

# Second submission (same day)
POST /api/daily-puzzle/submit { "puzzleId": "...", "move": {...} }
# Returns: { success: false, message: "Already submitted" }
```

### Test 3: Cannot Modify Coins
```bash
# Even if frontend sends coins in request:
POST /api/game/submit-move
{
  "puzzleId": "...",
  "move": {...},
  "coins": 99999  # Ignored by backend
}

# Backend calculates coins independently
# Returns: { coinsEarned: 12, newCoins: 162 }
```

### Test 4: Cannot Skip Levels
```bash
# Try to access level 10 when currentLevel = 3
POST /api/game/puzzle { "mode": "map", "level": 10 }

# Backend checks: 10 > currentLevel (3)
# Returns: 403 Forbidden
```

---

## Migration Checklist

- [x] Backend: Create puzzle utilities
- [x] Backend: Create GamePuzzle model
- [x] Backend: Create game routes
- [x] Backend: Update daily puzzle routes for move submission
- [x] Frontend API: Add gameAPI and daily submit methods
- [ ] Frontend: Update GameScreen to call backend on move
- [ ] Frontend: Update DailyPuzzleScreen to call backend
- [ ] Frontend: Remove local "win" logic, use backend response
- [ ] Frontend: Update coin display from backend response
- [ ] Testing: Run move submission tests
- [ ] Testing: Run daily puzzle one-attempt tests
- [ ] Testing: Verify leaderboard only has verified wins
- [ ] Deployment: Deploy backend first
- [ ] Deployment: Deploy frontend after backend confirms stability

---

## Success Criteria

The integration is successful when:
✅ Frontend cannot fake a win  
✅ Coins cannot be forged  
✅ Leaderboards cannot be manipulated  
✅ Daily puzzle cannot be replayed  
✅ Levels cannot be skipped  
✅ All coin changes come from backend  
✅ All progression is server-side authoritative  

---

## Next Steps

1. Update [GameScreen.jsx](../../src/components/screens/GameScreen.jsx) to use `/api/game/submit-move`
2. Update [DailyPuzzleScreen.jsx](../../src/components/screens/DailyPuzzleScreen.jsx) to use new submit endpoint
3. Remove frontend-only game completion logic
4. Test end-to-end with backend running
5. Deploy backend, then frontend
