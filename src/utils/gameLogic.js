// ========================================
// CONSTANTS
// ========================================
const GRID_SIZE = 4
const MAX_ATTEMPTS = 1000

// ========================================
// BASIC ROTATION FUNCTIONS
// ========================================

// Rotate a row left by one position without mutating original grid
export const rotateRowLeft = (grid, rowIndex) => {
  const newGrid = grid.map(r => [...r])
  const row = newGrid[rowIndex]
  const first = row[0]
  for (let i = 0; i < GRID_SIZE - 1; i++) {
    row[i] = row[i + 1]
  }
  row[GRID_SIZE - 1] = first
  return newGrid
}

// Rotate a row right by one position without mutating original grid
export const rotateRowRight = (grid, rowIndex) => {
  const newGrid = grid.map(r => [...r])
  const row = newGrid[rowIndex]
  const last = row[GRID_SIZE - 1]
  for (let i = GRID_SIZE - 1; i > 0; i--) {
    row[i] = row[i - 1]
  }
  row[0] = last
  return newGrid
}

// Rotate a column up by one position without mutating original grid
export const rotateColUp = (grid, colIndex) => {
  const newGrid = grid.map(r => [...r])
  const first = newGrid[0][colIndex]
  for (let i = 0; i < GRID_SIZE - 1; i++) {
    newGrid[i][colIndex] = newGrid[i + 1][colIndex]
  }
  newGrid[GRID_SIZE - 1][colIndex] = first
  return newGrid
}

// Rotate a column down by one position without mutating original grid
export const rotateColDown = (grid, colIndex) => {
  const newGrid = grid.map(r => [...r])
  const last = newGrid[GRID_SIZE - 1][colIndex]
  for (let i = GRID_SIZE - 1; i > 0; i--) {
    newGrid[i][colIndex] = newGrid[i - 1][colIndex]
  }
  newGrid[0][colIndex] = last
  return newGrid
}

// ========================================
// SUM & WIN CONDITION HELPERS
// ========================================

export const getRowSum = (grid, rowIndex) => {
  return grid[rowIndex].reduce((sum, val) => sum + val, 0)
}

export const getColSum = (grid, colIndex) => {
  return grid.reduce((sum, row) => sum + row[colIndex], 0)
}

// Check if any row sum equals target
const anyRowSumEqualsTarget = (grid, target) => {
  for (let i = 0; i < GRID_SIZE; i++) {
    if (getRowSum(grid, i) === target) return true
  }
  return false
}

// Check if any column sum equals target
const anyColumnSumEqualsTarget = (grid, target) => {
  for (let j = 0; j < GRID_SIZE; j++) {
    if (getColSum(grid, j) === target) return true
  }
  return false
}

// Check if grid has any winning condition
export const checkWinCondition = (grid, target) => {
  return anyRowSumEqualsTarget(grid, target) || anyColumnSumEqualsTarget(grid, target)
}

// ========================================
// PUZZLE VALIDATION ALGORITHM (TESTING)
// ========================================

/**
 * Counts all winning moves for a given grid and target
 * Returns: { count, winningMoves }
 */
export const countWinningMoves = (grid, target) => {
  let count = 0
  const winningMoves = []

  // Test all row rotations
  for (let r = 0; r < GRID_SIZE; r++) {
    // Left
    const leftGrid = rotateRowLeft(grid, r)
    if (checkWinCondition(leftGrid, target)) {
      count++
      winningMoves.push({ type: 'row', index: r, direction: 'left' })
    }

    // Right
    const rightGrid = rotateRowRight(grid, r)
    if (checkWinCondition(rightGrid, target)) {
      count++
      winningMoves.push({ type: 'row', index: r, direction: 'right' })
    }
  }

  // Test all column rotations
  for (let c = 0; c < GRID_SIZE; c++) {
    // Up
    const upGrid = rotateColUp(grid, c)
    if (checkWinCondition(upGrid, target)) {
      count++
      winningMoves.push({ type: 'column', index: c, direction: 'up' })
    }

    // Down
    const downGrid = rotateColDown(grid, c)
    if (checkWinCondition(downGrid, target)) {
      count++
      winningMoves.push({ type: 'column', index: c, direction: 'down' })
    }
  }

  return { count, winningMoves }
}

/**
 * Validates a puzzle against the fairness rules
 * Returns: { valid, reason, solution, movesFound, allMoves }
 */
export const validatePuzzle = (grid, target) => {
  // Rule 1: Puzzle must NOT already be solved
  if (checkWinCondition(grid, target)) {
    return {
      valid: false,
      reason: 'Puzzle already solved on start',
      movesFound: 1
    }
  }

  // Rule 2: Must have exactly ONE winning move
  const result = countWinningMoves(grid, target)

  if (result.count !== 1) {
    return {
      valid: false,
      reason: `Expected 1 solution, found ${result.count}`,
      movesFound: result.count,
      allMoves: result.winningMoves
    }
  }

  return {
    valid: true,
    solution: result.winningMoves[0],
    movesFound: 1,
    allMoves: result.winningMoves
  }
}

/**
 * Dev overlay info - shows puzzle validity and solution hint
 * Only use in development mode
 */
export const getPuzzleDebugInfo = (grid, target, level) => {
  const validation = validatePuzzle(grid, target)
  
  return {
    level,
    target,
    valid: validation.valid,
    movesFound: validation.movesFound,
    reason: validation.reason,
    solution: validation.solution,
    allMoves: validation.allMoves
  }
}

// ========================================
// PUZZLE GENERATION - CORE ALGORITHM
// ========================================

// Generate number range based on difficulty level
const getNumberRange = (level) => {
  if (level <= 5) return { min: 1, max: 6 }
  if (level <= 20) return { min: 0, max: 12 }
  if (level <= 30) return { min: 0, max: 15 }
  return { min: 0, max: 20 }
}

// Generate target based on difficulty level
const generateTarget = (level) => {
  if (level === 1) return 10
  if (level === 2) return 10 + Math.floor(Math.random() * 3)
  if (level === 3) return 11 + Math.floor(Math.random() * 3)

  if (level <= 5) {
    const baseTarget = 10 + Math.floor((level - 1) / 2) * 2
    const variance = Math.floor(Math.random() * 4) - 2
    return Math.max(8, Math.min(20, baseTarget + variance))
  }

  const baseTarget = 12 + Math.floor(level / 5) * 2
  const variance = Math.floor(Math.random() * 6) - 3
  return Math.max(10, Math.min(40, baseTarget + variance))
}

// Generate a solved grid (at least one row or column sums to target)
const generateSolvedGrid = (target, level) => {
  const { min, max } = getNumberRange(level)
  
  const grid = Array(GRID_SIZE).fill(0).map(() => 
    Array(GRID_SIZE).fill(0).map(() => 
      Math.floor(Math.random() * (max - min + 1)) + min
    )
  )

  // Decide randomly: force a row or column to sum to target
  const forceRow = Math.random() < 0.5
  const index = Math.floor(Math.random() * GRID_SIZE)

  if (forceRow) {
    // Force a row to sum to target
    let currentSum = getRowSum(grid, index)
    let diff = target - currentSum
    
    // Distribute the difference across the row
    for (let i = 0; i < GRID_SIZE && diff !== 0; i++) {
      const adjustment = Math.min(Math.max(diff, -grid[index][i]), max - grid[index][i])
      grid[index][i] += adjustment
      diff -= adjustment
    }
  } else {
    // Force a column to sum to target
    let currentSum = getColSum(grid, index)
    let diff = target - currentSum
    
    // Distribute the difference across the column
    for (let i = 0; i < GRID_SIZE && diff !== 0; i++) {
      const adjustment = Math.min(Math.max(diff, -grid[i][index]), max - grid[i][index])
      grid[i][index] += adjustment
      diff -= adjustment
    }
  }

  return grid
}

// Apply a move to the grid and return the new grid
const applyMove = (grid, move) => {
  const { type, index, direction } = move
  
  if (type === 'row') {
    if (direction === 'left') return rotateRowLeft(grid, index)
    if (direction === 'right') return rotateRowRight(grid, index)
  } else if (type === 'column') {
    if (direction === 'up') return rotateColUp(grid, index)
    if (direction === 'down') return rotateColDown(grid, index)
  }
  
  return grid
}

// Find all moves that result in a winning grid
const findAllWinningMoves = (grid, target) => {
  const winningMoves = []

  // Check all row rotations
  for (let i = 0; i < GRID_SIZE; i++) {
    // Left
    const leftGrid = rotateRowLeft(grid, i)
    if (checkWinCondition(leftGrid, target)) {
      winningMoves.push({ type: 'row', index: i, direction: 'left' })
    }
    
    // Right
    const rightGrid = rotateRowRight(grid, i)
    if (checkWinCondition(rightGrid, target)) {
      winningMoves.push({ type: 'row', index: i, direction: 'right' })
    }
  }

  // Check all column rotations
  for (let j = 0; j < GRID_SIZE; j++) {
    // Up
    const upGrid = rotateColUp(grid, j)
    if (checkWinCondition(upGrid, target)) {
      winningMoves.push({ type: 'column', index: j, direction: 'up' })
    }
    
    // Down
    const downGrid = rotateColDown(grid, j)
    if (checkWinCondition(downGrid, target)) {
      winningMoves.push({ type: 'column', index: j, direction: 'down' })
    }
  }

  return winningMoves
}

// Apply the reverse of a move (to break a solved grid)
const applyReverseMove = (grid, move) => {
  const reverseMap = {
    'left': 'right',
    'right': 'left',
    'up': 'down',
    'down': 'up'
  }
  
  const reverseMove = {
    ...move,
    direction: reverseMap[move.direction]
  }
  
  return applyMove(grid, reverseMove)
}

const getStarterPuzzle = () => ({
  grid: [
    [5, 3, 5, 3],
    [5, 4, 4, 2],
    [5, 1, 2, 5],
    [4, 4, 5, 5]
  ],
  target: 10,
  level: 1,
  solution: { type: 'column', index: 3, direction: 'down' }
})

// Main puzzle generation function with level-based difficulty
export const generatePuzzle = (level = 1) => {
  if (level === 1) return getStarterPuzzle()

  const target = generateTarget(level)
  
  if (process.env.NODE_ENV === 'development') {
    console.log(`🎯 Generating puzzle for level ${level} with target ${target}`)
  }
  
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // Step 1: Create a solved grid
    const solvedGrid = generateSolvedGrid(target, level)
    
    // Step 2: Find all winning moves on the solved grid using countWinningMoves (same as validation)
    const solutionResult = countWinningMoves(solvedGrid, target)
    
    if (solutionResult.count === 0) {
      if (attempt % 100 === 0 && process.env.NODE_ENV === 'development') {
        console.log(`  Attempt ${attempt}: No solutions in solved grid, retrying...`)
      }
      continue
    }
    
    // Step 3: Pick one random solution move
    const solutionMove = solutionResult.winningMoves[Math.floor(Math.random() * solutionResult.winningMoves.length)]
    
    // Step 4: Apply reverse move to create the puzzle
    const puzzleGrid = applyReverseMove(solvedGrid, solutionMove)
    
    // Step 5: Validate using the testing algorithm
    const validation = validatePuzzle(puzzleGrid, target)
    
    if (validation.valid) {
      if (process.env.NODE_ENV === 'development') {
        console.log(`✅ Level ${level}: Valid puzzle generated after ${attempt + 1} attempts`, {
          target,
          solution: validation.solution,
        })
      }
      
      return {
        grid: puzzleGrid,
        target: target,
        level: level,
        solution: validation.solution // For debugging/testing only
      }
    } else {
      if (attempt % 100 === 0 && process.env.NODE_ENV === 'development') {
        console.log(`  Attempt ${attempt}: ${validation.reason}, retrying...`)
      }
    }
  }

  // Fallback: If we can't generate a valid puzzle, create a simple one
  console.warn(`⚠️ Failed to generate valid puzzle for level ${level} after ${MAX_ATTEMPTS} attempts`)
  const fallbackGrid = [
    [4, 3, 5, 4],
    [2, 7, 1, 6],
    [8, 2, 3, 1],
    [4, 1, 6, 2]
  ]
  
  // Validate fallback and log
  const fallbackValidation = validatePuzzle(fallbackGrid, target)
  console.log(`📋 Fallback puzzle validation:`, fallbackValidation)
  
  return {
    grid: fallbackGrid,
    target: target,
    level: level,
    solution: fallbackValidation.valid ? fallbackValidation.solution : { type: 'row', index: 0, direction: 'left' }
  }
}
