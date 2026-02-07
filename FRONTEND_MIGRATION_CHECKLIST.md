# Frontend Update Checklist - Backend-Authoritative Model

## Task: Convert Frontend to Send Moves Only

The frontend must be updated to use backend-authoritative move submission instead of client-side win/lose logic.

---

## GameScreen.jsx Updates

### Current State
- ✅ Generates puzzles locally using `generatePuzzle(level)`
- ❌ Checks win/lose locally using `checkWinCondition()`
- ❌ Updates coins directly in state
- ❌ Calls `onWin()` with local data

### Required Changes

**1. Get Puzzle from Backend**
```jsx
// OLD
const startGame = (level) => {
  const puzzle = generatePuzzle(level)
  setGameState(prev => ({
    ...prev,
    grid: puzzle.grid,
    target: puzzle.target,
  }))
}

// NEW
const startGame = async (level) => {
  try {
    const response = await gameAPI.getPuzzle('normal', level)
    setPuzzleId(response.data.puzzleId)
    setGameState(prev => ({
      ...prev,
      grid: response.data.grid,
      target: response.data.target,
    }))
  } catch (error) {
    console.error('Failed to get puzzle:', error)
  }
}
```

**2. Submit Move to Backend**
```jsx
// OLD
const executeRotation = (direction) => {
  let newGrid = rotateRowLeft(...)  // Frontend rotation
  setGameState(prev => ({
    ...prev,
    grid: newGrid,
    moveCount: prev.moveCount + 1
  }))
  
  if (checkWinCondition(newGrid, gameState.target)) {  // Frontend check
    onWin()
  } else {
    onLose()
  }
}

// NEW
const executeRotation = async (direction) => {
  const move = {
    type: gameState.selectedRow !== null ? 'row' : 'column',
    index: gameState.selectedRow !== null ? gameState.selectedRow : gameState.selectedCol,
    direction
  }
  
  try {
    const response = await gameAPI.submitMove(
      puzzleId,
      'normal',
      move,
      Date.now() - startTime
    )
    
    if (response.data.success) {
      if (response.data.won) {
        setGameState(prev => ({
          ...prev,
          coins: response.data.newCoins,
          currentLevel: response.data.currentLevel,
          completedLevels: response.data.completedLevels,
          coinsWon: response.data.coinsEarned
        }))
        onWin()
      } else {
        setGameState(prev => ({
          ...prev,
          coins: response.data.newCoins
        }))
        onLose()
      }
    }
  } catch (error) {
    console.error('Failed to submit move:', error)
    alert('Network error. Please try again.')
  }
}
```

**3. Remove Local Win Check**
```jsx
// DELETE this entire block:
// if (checkWinCondition(newGrid, gameState.target)) {
//   onWin()
// } else {
//   onLose()
// }
```

**4. State Variables**
```jsx
// Add
const [puzzleId, setPuzzleId] = useState(null)
const [startTime, setStartTime] = useState(null)

// In startGame:
setStartTime(Date.now())
```

---

## DailyPuzzleScreen.jsx Updates

### Current State
- ✅ Generates puzzles locally using `generateDailyPuzzle()`
- ❌ Checks win/lose locally using `checkWinCondition()`
- ❌ Updates coins in `handleWin()`
- ❌ Updates `dailyPuzzleStatus` locally

### Required Changes

**1. Load Puzzle from Backend**
```jsx
// OLD
useEffect(() => {
  const status = getDailyPuzzleStatus()
  if (!status.played) {
    const dailyPuzzle = generateDailyPuzzle()
    setPuzzle(dailyPuzzle)
    setGrid(dailyPuzzle.grid)
  }
}, [])

// NEW
useEffect(() => {
  const loadPuzzle = async () => {
    try {
      const response = await dailyPuzzleAPI.getToday()
      setPuzzleId(response.data.puzzle.id)
      setPuzzle(response.data.puzzle)
      setGrid(response.data.puzzle.grid)
      setHasPlayed(response.data.hasPlayed)
      setStartTime(Date.now())
    } catch (error) {
      console.error('Failed to load daily puzzle:', error)
    }
  }
  loadPuzzle()
}, [])
```

**2. Submit Move to Backend**
```jsx
// OLD
const executeRotation = (direction) => {
  let newGrid = rotateRowLeft(...)
  setGrid(newGrid)
  setMoveExecuted(true)
  
  setTimeout(() => {
    if (checkWinCondition(newGrid, puzzle.target)) {
      handleWin()
    } else {
      handleLose()
    }
  }, 300)
}

// NEW
const executeRotation = async (direction) => {
  if (!puzzleId) return
  
  const move = {
    type: selectedRow !== null ? 'row' : 'column',
    index: selectedRow !== null ? selectedRow : selectedCol,
    direction
  }
  
  setMoveExecuted(true)
  
  try {
    const response = await dailyPuzzleAPI.submit({
      puzzleId,
      move,
      timeToSolve: Date.now() - startTime
    })
    
    if (response.data.success) {
      setResult(response.data.won ? 'win' : 'lose')
      onCoinsChange(response.data.newCoins)
      
      if (response.data.won) {
        // Optional: update UI with streak info
        console.log('Streak:', response.data.streak)
      }
    }
  } catch (error) {
    console.error('Failed to submit move:', error)
    setMoveExecuted(false)
    alert('Network error. Please try again.')
  }
}
```

**3. Remove Local Status Updates**
```jsx
// DELETE these:
// updateDailyPuzzleStatus(true, timeToSolve)
// updateDailyPuzzleStatus(false)
// localStorage.setItem('dailyPuzzleStatus', ...)
```

**4. State Variables**
```jsx
// Add
const [puzzleId, setPuzzleId] = useState(null)
const [startTime, setStartTime] = useState(null)

// Remove if not needed
// Remove: generateDailyPuzzle() calls
// Remove: getDailyPuzzleStatus() calls
// Remove: updateDailyPuzzleStatus() calls
```

**5. Undo Handling** (if applicable)
```jsx
// Undo now costs coins on backend
// Submit to backend to spend coins, then reset grid state
const handleUndo = async () => {
  if (moveHistory.length === 0) return
  
  try {
    const response = await userAPI.spendCoins(10, 'undo')  // New endpoint
    if (response.data.success) {
      onCoinsChange(response.data.newCoins)
      // Reset grid UI
      setGrid(moveHistory[moveHistory.length - 1].grid)
      setMoveHistory(moveHistory.slice(0, -1))
    }
  } catch (error) {
    alert('Cannot undo: ' + error.message)
  }
}
```

---

## LevelSelectScreen.jsx Updates

### Current State
- ✅ Displays levels with completion status
- ✅ Calls `onLevelSelect(level)` on click

### Required Changes
None required! This component just passes level to parent, which handles getting the puzzle.

---

## App.jsx Updates

### Current State
- ✅ Calls `generatePuzzle()` in `startGame()`
- ✅ Handles `onWin()` with backend call
- ❌ Still using local `generatePuzzle()` for initial state

### Required Changes

**1. Remove Local Puzzle Generation**
```jsx
// OLD
import { generatePuzzle } from './utils/gameLogic'

const startGame = (level) => {
  let puzzle
  if (puzzleCache[level]) {
    puzzle = puzzleCache[level]
  } else {
    puzzle = generatePuzzle(level)  // LOCAL
    setPuzzleCache(...)
  }
  setGameState(prev => ({
    ...prev,
    grid: puzzle.grid,
    target: puzzle.target,
  }))
}

// NEW
// Remove generatePuzzle import
// Let GameScreen call backend instead
```

**2. Update handleWin()**
```jsx
// OLD
const handleWin = async () => {
  const coinsWon = Math.floor(Math.random() * 8) + 8  // Frontend decides
  
  const response = await userAPI.completeGame({
    level,
    moves: gameState.moveCount,
    targetReached: true,
    gridState: gameState.grid,
    coinsEarned: coinsWon  // Frontend sends
  })
}

// NEW
const handleWin = async (backendData) => {
  // Backend already updated everything
  // backendData = { won, coinsEarned, newCoins, currentLevel, ... }
  
  setGameState(prev => ({
    ...prev,
    coins: backendData.newCoins,
    currentLevel: backendData.currentLevel,
    completedLevels: backendData.completedLevels,
    coinsWon: backendData.coinsEarned
  }))
  
  setCurrentScreen('win')
}
```

---

## Import Updates

### GameScreen.jsx
```jsx
// Remove
import { generatePuzzle, checkWinCondition } from '../../utils/gameLogic'

// Keep
import {
  rotateRowLeft,
  rotateRowRight,
  rotateColUp,
  rotateColDown
} from '../../utils/gameLogic'

// Add
import { gameAPI } from '../../services/api'
```

### DailyPuzzleScreen.jsx
```jsx
// Remove
import {
  generateDailyPuzzle,
  getDailyPuzzleStatus,
  updateDailyPuzzleStatus,
  ...
} from '../../game/dailyPuzzle'

// Keep
import {
  rotateRowLeft,
  rotateRowRight,
  rotateColUp,
  rotateColDown,
  checkWinCondition
} from '../../utils/gameLogic'

// Add
import { dailyPuzzleAPI } from '../../services/api'
```

### App.jsx
```jsx
// Remove
import { generatePuzzle } from './utils/gameLogic'

// Keep everything else
```

---

## Testing Checklist

- [ ] GameScreen: Can generate puzzle via `/api/game/puzzle`
- [ ] GameScreen: Can submit move via `/api/game/submit-move`
- [ ] GameScreen: Win/lose response from backend correctly updates UI
- [ ] GameScreen: Coins updated from backend response
- [ ] GameScreen: Progression updated from backend response
- [ ] DailyPuzzleScreen: Can load puzzle via `/api/daily-puzzle/today`
- [ ] DailyPuzzleScreen: Can submit move via `/api/daily-puzzle/submit`
- [ ] DailyPuzzleScreen: Cannot replay (hasPlayed check)
- [ ] DailyPuzzleScreen: Streak updates from backend
- [ ] Coins display always matches backend
- [ ] Level select respects unlocked levels
- [ ] No network errors crash the game
- [ ] Offline handling (show error message)

---

## Implementation Order

1. Update imports in all screens
2. Update `gameAPI.getPuzzle()` call in GameScreen
3. Update `gameAPI.submitMove()` call in GameScreen
4. Remove local win/lose checks in GameScreen
5. Update `dailyPuzzleAPI.getToday()` call in DailyPuzzleScreen
6. Update `dailyPuzzleAPI.submit()` call in DailyPuzzleScreen
7. Remove local daily status tracking in DailyPuzzleScreen
8. Test each flow end-to-end
9. Remove `generatePuzzle` from App.jsx
10. Final testing with backend running

---

## Rollback Plan

If issues occur:
1. Git revert to last known good commit
2. Keep backend changes (they are backward compatible)
3. Revert frontend to local game logic
4. Debug and re-implement carefully

---

## Security Notes

✅ Backend validates all move requests  
✅ Frontend UI does not decide outcomes  
✅ Coins are awarded server-side only  
✅ Progression is server-side only  
✅ No client-side manipulation possible  
