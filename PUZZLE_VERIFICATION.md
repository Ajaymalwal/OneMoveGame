# Puzzle State Verification Checklist

## What to Check When Debugging

### ✅ Grid State

The **Debug Overlay (D button)** shows:

```
Current Grid:
0 | 1 | 2 | 3
4 | 5 | 6 | 7
8 | 9 | 10| 11
12| 13| 14| 15
```

Verify:
- [ ] Grid is 4×4
- [ ] All values are numbers
- [ ] No empty cells
- [ ] Numbers are in expected range (0-20 depending on level)

---

### ✅ Row & Column Sums

The **Debug Overlay** shows all sums:

```
Row Sums:
Row 0: 16 ✓
Row 1: 25
Row 2: 18
Row 3: 15

Column Sums:
Col 0: 24
Col 1: 28
Col 2: 32
Col 3: 36
```

**Check:**
- [ ] At least one sum matches the target (16 in example above)
- [ ] If NO match → puzzle is invalid (0 solutions)
- [ ] If MULTIPLE match → only should happen after your move

---

### ✅ Winning Moves

The **console shows**:

```
🧪 PUZZLE VALIDATION CHECK: {
  solution: { type: 'row', index: 0, direction: 'left' },
  allMoves: "→Row 0 left"
}
```

**Verify:**
- [ ] `solution` shows exactly ONE move
- [ ] `allMoves` is empty or has only 1 entry
- [ ] Move makes sense (try it manually)

---

### ✅ Validation Status

The **Debug Overlay** shows:

```
Valid: ✓ YES
Solutions: 1
```

This means:
- ✓ Puzzle is not already solved
- ✓ Exactly 1 winning move exists
- ✓ Safe to play

---

## Common Issues & Fixes

### Issue: `Valid: ✗ NO` / `Solutions: 0`

**What it means:** Puzzle has NO winning moves

**How to verify:**
1. Look at "All Solutions:" in debug overlay
2. Should be empty list
3. Try all 16 moves manually on grid

**Why it happens:**
- Grid was generated incorrectly
- Target is impossible to reach

**Fix:**
- Click "Reshuffle Grid" button
- If still broken, check generation logs

---

### Issue: `Valid: ✗ NO` / `Solutions: 2+`

**What it means:** Puzzle has MULTIPLE winning moves

**How to verify:**
1. Look at "All Solutions:" in debug overlay
2. Should list 2, 3, or more moves
3. Each move should make a row/col sum to target

**Why it happens:**
- Reverse move didn't properly break the puzzle
- Generation algorithm issue

**Fix:**
- Click "Reshuffle Grid" button
- Check generation algorithm

---

### Issue: Already solved on start

**What it means:** Row or column already sums to target at the start!

**How to verify:**
1. Open debug overlay
2. Check "Row Sums:" and "Column Sums:"
3. One already equals 16

**Why it happens:**
- Generation failed to properly reverse the move
- Algorithm bug

**Fix:**
- Click "Reshuffle Grid" button
- Investigate generation code

---

## Manual Testing Steps

### Step 1: Generate a Puzzle
```javascript
import { generatePuzzle } from './src/utils/gameLogic.js'

const puzzle = generatePuzzle(1)
console.log(puzzle)
```

Look for: `✅ Level 1: Valid puzzle generated`

### Step 2: Validate It
```javascript
import { validatePuzzle } from './src/utils/gameLogic.js'

const validation = validatePuzzle(puzzle.grid, puzzle.target)
console.log('Valid:', validation.valid)
console.log('Solutions:', validation.movesFound)
```

Expected:
- `Valid: true`
- `Solutions: 1`

### Step 3: Count All Moves
```javascript
import { countWinningMoves } from './src/utils/gameLogic.js'

const moves = countWinningMoves(puzzle.grid, puzzle.target)
console.log('Winning moves:', moves.winningMoves)
```

Expected:
- Array with exactly 1 move
- Example: `[{ type: 'row', index: 0, direction: 'left' }]`

### Step 4: Test Each Move
```javascript
import { rotateRowLeft, checkWinCondition } from './src/utils/gameLogic.js'

const rotated = rotateRowLeft(puzzle.grid, 0)
const won = checkWinCondition(rotated, puzzle.target)
console.log('Win condition after Row 0 Left:', won)
```

Expected: `true`

---

## What the Code is Actually Checking

### `checkWinCondition(grid, target)`

Checks if ANY row OR ANY column sums to the target:

```javascript
// Pseudo-code
for (let r = 0; r < 4; r++) {
  const sum = grid[r][0] + grid[r][1] + grid[r][2] + grid[r][3]
  if (sum === target) return true
}

for (let c = 0; c < 4; c++) {
  const sum = grid[0][c] + grid[1][c] + grid[2][c] + grid[3][c]
  if (sum === target) return true
}

return false
```

### `countWinningMoves(grid, target)`

Tests all 16 possible moves and counts how many result in a win:

```javascript
// Pseudo-code
let count = 0
const moves = []

// 4 rows × 2 directions = 8
for (let r = 0; r < 4; r++) {
  for (const dir of ['left', 'right']) {
    const newGrid = rotateRow(grid, r, dir)
    if (checkWinCondition(newGrid, target)) {
      count++
      moves.push({ type: 'row', index: r, direction: dir })
    }
  }
}

// 4 columns × 2 directions = 8
for (let c = 0; c < 4; c++) {
  for (const dir of ['up', 'down']) {
    const newGrid = rotateColumn(grid, c, dir)
    if (checkWinCondition(newGrid, target)) {
      count++
      moves.push({ type: 'column', index: c, direction: dir })
    }
  }
}

return { count, winningMoves: moves }
```

So it's testing exactly **16 moves**, every time.

---

## Summary

| State | Debug Overlay | Console | Action |
|-------|---------------|---------|--------|
| ✅ Valid | `Valid: ✓ YES` | `✅ Valid puzzle generated` | Play normally |
| ❌ No Solutions | `Solutions: 0` | Generation warning | Reshuffle |
| ❌ Multiple | `Solutions: 2+` | Generation warning | Reshuffle |
| ❌ Already Solved | `Valid: ✗ NO` | Generation error | Reshuffle |

The game **always validates** before allowing play. Invalid puzzles show a reshuffle button.

---

## How to Report Issues

If something seems wrong:

1. Open browser **DevTools (F12)**
2. Go to **Console tab**
3. **Take screenshot** of console output
4. Click red **D button** and **take screenshot**
5. **Copy the console output** - right-click → "Save as"
6. **Report with context**:
   - What level?
   - What's the grid?
   - What does the debug overlay show?
   - What error message?

This helps diagnose the issue quickly!
