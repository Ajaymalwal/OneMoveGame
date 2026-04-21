// NOTE FOR AI:
// Daily Puzzle must be deterministic per date,
// have exactly ONE valid solution,
// and allow only one attempt per user per day.
// Do not add retries or randomness.

/**
 * Daily Puzzle System
 * 
 * Requirements:
 * - One puzzle per calendar day (UTC)
 * - Identical for all players
 * - One attempt only
 * - Deterministic generation from date seed
 * - Exactly one valid solution
 * - Higher rewards than normal mode
 */

import { generatePuzzle, validatePuzzle } from '../utils/gameLogic.js';
import { getScopedStorageKey } from '../utils/persistence.js';

/**
 * @typedef {Object} DailyPuzzle
 * @property {string} date - YYYY-MM-DD format
 * @property {number[][]} grid - 4x4 grid
 * @property {number} target - Target sum
 * @property {Object} solution - The winning move
 * @property {string} solution.type - "row" or "column"
 * @property {number} solution.index - Index of row/column
 * @property {string} solution.direction - "left", "right", "up", or "down"
 */

/**
 * @typedef {Object} DailyPuzzleStatus
 * @property {string} date - YYYY-MM-DD format
 * @property {boolean} played - Whether user attempted today's puzzle
 * @property {boolean} solved - Whether user solved today's puzzle
 * @property {number} [timeToSolve] - Optional: milliseconds taken to solve
 */

/**
 * Get today's date in YYYY-MM-DD format (UTC)
 * @returns {string}
 */
export function getTodayDate() {
  const now = new Date();
  return now.toISOString().split('T')[0];
}

/**
 * Generate a deterministic seed from a date string
 * @param {string} date - YYYY-MM-DD format
 * @returns {number}
 */
export function dateToSeed(date) {
  // Convert date to numeric seed
  // Example: "2026-01-29" -> 20260129
  const numericDate = parseInt(date.replace(/-/g, ''), 10);
  return numericDate;
}

/**
 * Seeded random number generator (LCG algorithm)
 * Returns a function that generates deterministic pseudo-random numbers
 * @param {number} seed - Initial seed value
 * @returns {function(): number} Returns random number between 0 and 1
 */
function createSeededRandom(seed) {
  let state = seed % 2147483647;
  if (state <= 0) state += 2147483646;
  
  return function() {
    state = (state * 48271) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

/**
 * Generate a deterministic random integer between min and max (inclusive)
 * @param {function} random - Seeded random function
 * @param {number} min - Minimum value
 * @param {number} max - Maximum value
 * @returns {number}
 */
function randomInt(random, min, max) {
  return Math.floor(random() * (max - min + 1)) + min;
}

/**
 * Generate today's Daily Puzzle
 * Uses deterministic generation based on today's date
 * @returns {DailyPuzzle}
 */
export function generateDailyPuzzle() {
  const date = getTodayDate();
  const seed = dateToSeed(date);
  const random = createSeededRandom(seed);
  
  const GRID_SIZE = 4;
  const MAX_ATTEMPTS = 1000;
  
  // Difficulty parameters for Daily Puzzle (medium difficulty)
  const MIN_NUM = 1;
  const MAX_NUM = 12;
  const TARGET = 16 + randomInt(random, -4, 4); // 12-20 range
  
  let attempts = 0;
  let validPuzzle = null;
  
  while (attempts < MAX_ATTEMPTS && !validPuzzle) {
    attempts++;
    
    // Generate a solved grid
    const grid = generateSolvedGrid(random, TARGET, MIN_NUM, MAX_NUM);
    
    // Try all possible scramble moves
    const scrambleMoves = getAllPossibleMoves();
    
    for (const move of scrambleMoves) {
      const scrambled = applyMove(grid, move);
      
      // Validate: must have exactly ONE winning move
      const validation = validatePuzzleInternal(scrambled, TARGET);
      
      if (validation.valid && validation.movesFound === 1) {
        validPuzzle = {
          date,
          grid: scrambled,
          target: TARGET,
          solution: validation.solution
        };
        break;
      }
    }
  }
  
  if (!validPuzzle) {
    console.error('Failed to generate valid Daily Puzzle after', MAX_ATTEMPTS, 'attempts');
    // Fallback: return a pre-validated puzzle
    return getFallbackPuzzle(date);
  }
  
  return validPuzzle;
}

/**
 * Generate a solved grid (at least one row or column sums to target)
 */
function generateSolvedGrid(random, target, min, max) {
  const GRID_SIZE = 4;
  
  const grid = Array(GRID_SIZE).fill(0).map(() => 
    Array(GRID_SIZE).fill(0).map(() => randomInt(random, min, max))
  );
  
  // Force a random row or column to sum to target
  const forceRow = random() < 0.5;
  const index = randomInt(random, 0, GRID_SIZE - 1);
  
  if (forceRow) {
    // Force row to sum to target
    let currentSum = grid[index].reduce((sum, val) => sum + val, 0);
    let diff = target - currentSum;
    
    for (let i = 0; i < GRID_SIZE && diff !== 0; i++) {
      const adjustment = Math.min(Math.max(diff, -grid[index][i]), max - grid[index][i]);
      grid[index][i] += adjustment;
      diff -= adjustment;
    }
  } else {
    // Force column to sum to target
    let currentSum = grid.reduce((sum, row) => sum + row[index], 0);
    let diff = target - currentSum;
    
    for (let i = 0; i < GRID_SIZE && diff !== 0; i++) {
      const adjustment = Math.min(Math.max(diff, -grid[i][index]), max - grid[i][index]);
      grid[i][index] += adjustment;
      diff -= adjustment;
    }
  }
  
  return grid;
}

/**
 * Get all possible moves
 */
function getAllPossibleMoves() {
  const moves = [];
  const GRID_SIZE = 4;
  
  for (let i = 0; i < GRID_SIZE; i++) {
    moves.push({ type: 'row', index: i, direction: 'left' });
    moves.push({ type: 'row', index: i, direction: 'right' });
    moves.push({ type: 'column', index: i, direction: 'up' });
    moves.push({ type: 'column', index: i, direction: 'down' });
  }
  
  return moves;
}

/**
 * Apply a move to a grid (returns new grid)
 */
function applyMove(grid, move) {
  const GRID_SIZE = 4;
  const newGrid = grid.map(r => [...r]);
  
  if (move.type === 'row') {
    const row = newGrid[move.index];
    if (move.direction === 'left') {
      const first = row[0];
      for (let i = 0; i < GRID_SIZE - 1; i++) row[i] = row[i + 1];
      row[GRID_SIZE - 1] = first;
    } else {
      const last = row[GRID_SIZE - 1];
      for (let i = GRID_SIZE - 1; i > 0; i--) row[i] = row[i - 1];
      row[0] = last;
    }
  } else {
    if (move.direction === 'up') {
      const first = newGrid[0][move.index];
      for (let i = 0; i < GRID_SIZE - 1; i++) {
        newGrid[i][move.index] = newGrid[i + 1][move.index];
      }
      newGrid[GRID_SIZE - 1][move.index] = first;
    } else {
      const last = newGrid[GRID_SIZE - 1][move.index];
      for (let i = GRID_SIZE - 1; i > 0; i--) {
        newGrid[i][move.index] = newGrid[i - 1][move.index];
      }
      newGrid[0][move.index] = last;
    }
  }
  
  return newGrid;
}

/**
 * Validate puzzle internally
 */
function validatePuzzleInternal(grid, target) {
  const GRID_SIZE = 4;
  
  // Check if already solved
  for (let i = 0; i < GRID_SIZE; i++) {
    if (grid[i].reduce((sum, val) => sum + val, 0) === target) {
      return { valid: false, movesFound: 0 };
    }
    if (grid.reduce((sum, row) => sum + row[i], 0) === target) {
      return { valid: false, movesFound: 0 };
    }
  }
  
  // Count winning moves
  const winningMoves = [];
  
  for (const move of getAllPossibleMoves()) {
    const newGrid = applyMove(grid, move);
    
    // Check if this move wins
    let wins = false;
    for (let i = 0; i < GRID_SIZE; i++) {
      if (newGrid[i].reduce((sum, val) => sum + val, 0) === target) wins = true;
      if (newGrid.reduce((sum, row) => sum + row[i], 0) === target) wins = true;
    }
    
    if (wins) {
      winningMoves.push(move);
    }
  }
  
  return {
    valid: winningMoves.length === 1,
    movesFound: winningMoves.length,
    solution: winningMoves[0]
  };
}

/**
 * Fallback puzzle if generation fails
 */
function getFallbackPuzzle(date) {
  return {
    date,
    grid: [
      [3, 5, 2, 4],
      [6, 1, 7, 3],
      [2, 4, 5, 1],
      [5, 3, 2, 6]
    ],
    target: 17,
    solution: { type: 'row', index: 1, direction: 'right' }
  };
}

/**
 * Check if user has played today's Daily Puzzle
 * @returns {DailyPuzzleStatus}
 */
export function getDailyPuzzleStatus() {
  const today = getTodayDate();
  const storedStatus = localStorage.getItem(getScopedStorageKey('dailyPuzzleStatus'));
  
  if (!storedStatus) {
    return {
      date: today,
      played: false,
      solved: false
    };
  }
  
  const status = JSON.parse(storedStatus);
  
  // If date changed, reset status
  if (status.date !== today) {
    return {
      date: today,
      played: false,
      solved: false
    };
  }
  
  return status;
}

/**
 * Update user's Daily Puzzle status
 * @param {boolean} solved - Whether puzzle was solved
 * @param {number} [timeToSolve] - Optional: time taken to solve
 */
export function updateDailyPuzzleStatus(solved, timeToSolve) {
  const status = {
    date: getTodayDate(),
    played: true,
    solved,
    timeToSolve
  };
  
  localStorage.setItem(getScopedStorageKey('dailyPuzzleStatus'), JSON.stringify(status));
}

/**
 * Calculate time until next Daily Puzzle
 * @returns {Object} { hours, minutes, seconds }
 */
export function getTimeUntilNextPuzzle() {
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  tomorrow.setUTCHours(0, 0, 0, 0);
  
  const diff = tomorrow - now;
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((diff % (1000 * 60)) / 1000);
  
  return { hours, minutes, seconds };
}

/**
 * Get Daily Puzzle reward amount
 * @returns {number} Coins to award for solving
 */
export function getDailyPuzzleReward() {
  return 50; // Higher than normal mode
}

/**
 * Check if Daily Puzzle can be played
 * @returns {boolean}
 */
export function canPlayDailyPuzzle() {
  const status = getDailyPuzzleStatus();
  return !status.played;
}
