/**
 * Unit tests for puzzle validation algorithm
 * Run: npm test -- gameLogic.test.js
 */

import { validatePuzzle, countWinningMoves, checkWinCondition } from '../utils/gameLogic'

describe('Puzzle Validation Algorithm', () => {
  // Test grid 1: Valid puzzle with exactly 1 solution
  const validPuzzle1 = {
    grid: [
      [4, 3, 5, 4],
      [2, 7, 1, 6],
      [8, 2, 3, 1],
      [4, 1, 6, 2]
    ],
    target: 16,
    description: 'Valid puzzle - needs Row 0 left'
  }

  // Test grid 2: Already solved (should fail validation)
  const alreadySolved = {
    grid: [
      [1, 2, 3, 10], // sums to 16
      [5, 5, 5, 5],
      [3, 3, 3, 3],
      [2, 2, 2, 2]
    ],
    target: 16,
    description: 'Already solved - first row = 16'
  }

  // Test grid 3: No solutions possible (should fail validation)
  const noSolutions = {
    grid: [
      [1, 1, 1, 1],
      [2, 2, 2, 2],
      [3, 3, 3, 3],
      [4, 4, 4, 4]
    ],
    target: 99, // Impossible to reach
    description: 'No solutions possible'
  }

  test('Valid puzzle passes validation', () => {
    const result = validatePuzzle(validPuzzle1.grid, validPuzzle1.target)
    expect(result.valid).toBe(true)
    expect(result.movesFound).toBe(1)
    expect(result.solution).toBeDefined()
  })

  test('Already solved puzzle fails validation', () => {
    const result = validatePuzzle(alreadySolved.grid, alreadySolved.target)
    expect(result.valid).toBe(false)
    expect(result.reason).toContain('already solved')
  })

  test('Puzzle with no solutions fails validation', () => {
    const result = validatePuzzle(noSolutions.grid, noSolutions.target)
    expect(result.valid).toBe(false)
    expect(result.reason).toContain('Expected 1 solution')
  })

  test('countWinningMoves returns correct number', () => {
    const result = countWinningMoves(validPuzzle1.grid, validPuzzle1.target)
    expect(result.count).toBe(1)
    expect(result.winningMoves.length).toBe(1)
  })

  test('checkWinCondition detects winning grids', () => {
    const winningGrid = [
      [1, 2, 3, 10],
      [5, 5, 5, 5],
      [3, 3, 3, 3],
      [2, 2, 2, 2]
    ]
    const losingGrid = [
      [1, 2, 3, 4],
      [5, 6, 7, 8],
      [9, 10, 11, 12],
      [13, 14, 15, 1]
    ]

    expect(checkWinCondition(winningGrid, 16)).toBe(true)
    expect(checkWinCondition(losingGrid, 99)).toBe(false)
  })
})
