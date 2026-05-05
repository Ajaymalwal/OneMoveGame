const GRID_SIZE = 4;
const MAX_ATTEMPTS = 1000;

export const rotateRowLeft = (grid, rowIndex) => {
  const newGrid = grid.map(r => [...r]);
  const row = newGrid[rowIndex];
  const first = row[0];
  for (let i = 0; i < GRID_SIZE - 1; i++) {
    row[i] = row[i + 1];
  }
  row[GRID_SIZE - 1] = first;
  return newGrid;
};

export const rotateRowRight = (grid, rowIndex) => {
  const newGrid = grid.map(r => [...r]);
  const row = newGrid[rowIndex];
  const last = row[GRID_SIZE - 1];
  for (let i = GRID_SIZE - 1; i > 0; i--) {
    row[i] = row[i - 1];
  }
  row[0] = last;
  return newGrid;
};

export const rotateColUp = (grid, colIndex) => {
  const newGrid = grid.map(r => [...r]);
  const first = newGrid[0][colIndex];
  for (let i = 0; i < GRID_SIZE - 1; i++) {
    newGrid[i][colIndex] = newGrid[i + 1][colIndex];
  }
  newGrid[GRID_SIZE - 1][colIndex] = first;
  return newGrid;
};

export const rotateColDown = (grid, colIndex) => {
  const newGrid = grid.map(r => [...r]);
  const last = newGrid[GRID_SIZE - 1][colIndex];
  for (let i = GRID_SIZE - 1; i > 0; i--) {
    newGrid[i][colIndex] = newGrid[i - 1][colIndex];
  }
  newGrid[0][colIndex] = last;
  return newGrid;
};

export const getRowSum = (grid, rowIndex) => grid[rowIndex].reduce((sum, val) => sum + val, 0);
export const getColSum = (grid, colIndex) => grid.reduce((sum, row) => sum + row[colIndex], 0);

export const checkWinCondition = (grid, target) => {
  for (let i = 0; i < GRID_SIZE; i++) {
    if (getRowSum(grid, i) === target) return true;
  }
  for (let j = 0; j < GRID_SIZE; j++) {
    if (getColSum(grid, j) === target) return true;
  }
  return false;
};

export const countWinningMoves = (grid, target) => {
  let count = 0;
  const winningMoves = [];

  for (let r = 0; r < GRID_SIZE; r++) {
    const leftGrid = rotateRowLeft(grid, r);
    if (checkWinCondition(leftGrid, target)) {
      count++;
      winningMoves.push({ type: 'row', index: r, direction: 'left' });
    }

    const rightGrid = rotateRowRight(grid, r);
    if (checkWinCondition(rightGrid, target)) {
      count++;
      winningMoves.push({ type: 'row', index: r, direction: 'right' });
    }
  }

  for (let c = 0; c < GRID_SIZE; c++) {
    const upGrid = rotateColUp(grid, c);
    if (checkWinCondition(upGrid, target)) {
      count++;
      winningMoves.push({ type: 'column', index: c, direction: 'up' });
    }

    const downGrid = rotateColDown(grid, c);
    if (checkWinCondition(downGrid, target)) {
      count++;
      winningMoves.push({ type: 'column', index: c, direction: 'down' });
    }
  }

  return { count, winningMoves };
};

export const validatePuzzle = (grid, target) => {
  if (checkWinCondition(grid, target)) {
    return {
      valid: false,
      reason: 'Puzzle already solved on start',
      movesFound: 1
    };
  }

  const result = countWinningMoves(grid, target);

  if (result.count !== 1) {
    return {
      valid: false,
      reason: `Expected 1 solution, found ${result.count}`,
      movesFound: result.count,
      allMoves: result.winningMoves
    };
  }

  return {
    valid: true,
    solution: result.winningMoves[0],
    movesFound: 1,
    allMoves: result.winningMoves
  };
};

const getNumberRange = (level) => {
  if (level <= 5) return { min: 1, max: 6 };
  if (level <= 20) return { min: 0, max: 12 };
  if (level <= 30) return { min: 0, max: 15 };
  return { min: 0, max: 20 };
};

const generateTarget = (level, randomFn) => {
  if (level === 1) return 10;
  if (level === 2) return 10 + Math.floor(randomFn() * 3);
  if (level === 3) return 11 + Math.floor(randomFn() * 3);

  if (level <= 5) {
    const baseTarget = 10 + Math.floor((level - 1) / 2) * 2;
    const variance = Math.floor(randomFn() * 4) - 2;
    return Math.max(8, Math.min(20, baseTarget + variance));
  }

  const baseTarget = 12 + Math.floor(level / 5) * 2;
  const variance = Math.floor(randomFn() * 6) - 3;
  return Math.max(10, Math.min(40, baseTarget + variance));
};

const generateSolvedGrid = (target, level, randomFn) => {
  const { min, max } = getNumberRange(level);

  const grid = Array(GRID_SIZE).fill(0).map(() =>
    Array(GRID_SIZE).fill(0).map(() =>
      Math.floor(randomFn() * (max - min + 1)) + min
    )
  );

  const forceRow = randomFn() < 0.5;
  const index = Math.floor(randomFn() * GRID_SIZE);

  if (forceRow) {
    let currentSum = getRowSum(grid, index);
    let diff = target - currentSum;

    for (let i = 0; i < GRID_SIZE && diff !== 0; i++) {
      const adjustment = Math.min(Math.max(diff, -grid[index][i]), max - grid[index][i]);
      grid[index][i] += adjustment;
      diff -= adjustment;
    }
  } else {
    let currentSum = getColSum(grid, index);
    let diff = target - currentSum;

    for (let i = 0; i < GRID_SIZE && diff !== 0; i++) {
      const adjustment = Math.min(Math.max(diff, -grid[i][index]), max - grid[i][index]);
      grid[i][index] += adjustment;
      diff -= adjustment;
    }
  }

  return grid;
};

export const applyMove = (grid, move) => {
  const { type, index, direction } = move;

  if (type === 'row') {
    if (direction === 'left') return rotateRowLeft(grid, index);
    if (direction === 'right') return rotateRowRight(grid, index);
  }

  if (type === 'column') {
    if (direction === 'up') return rotateColUp(grid, index);
    if (direction === 'down') return rotateColDown(grid, index);
  }

  return grid;
};

const applyReverseMove = (grid, move) => {
  const reverseMap = {
    left: 'right',
    right: 'left',
    up: 'down',
    down: 'up'
  };

  return applyMove(grid, {
    ...move,
    direction: reverseMap[move.direction]
  });
};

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
});

export const generatePuzzle = (level = 1, randomFn = Math.random) => {
  if (level === 1) return getStarterPuzzle();

  const target = generateTarget(level, randomFn);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const solvedGrid = generateSolvedGrid(target, level, randomFn);
    const solutionResult = countWinningMoves(solvedGrid, target);

    if (solutionResult.count === 0) {
      continue;
    }

    const solutionMove = solutionResult.winningMoves[
      Math.floor(randomFn() * solutionResult.winningMoves.length)
    ];

    const puzzleGrid = applyReverseMove(solvedGrid, solutionMove);
    const validation = validatePuzzle(puzzleGrid, target);

    if (validation.valid) {
      return {
        grid: puzzleGrid,
        target,
        level,
        solution: validation.solution
      };
    }
  }

  const fallbackGrid = [
    [4, 3, 5, 4],
    [2, 7, 1, 6],
    [8, 2, 3, 1],
    [4, 1, 6, 2]
  ];

  const fallbackValidation = validatePuzzle(fallbackGrid, target);

  return {
    grid: fallbackGrid,
    target,
    level,
    solution: fallbackValidation.valid
      ? fallbackValidation.solution
      : { type: 'row', index: 0, direction: 'left' }
  };
};

export const dateToSeed = (date) => parseInt(date.replace(/-/g, ''), 10);

export const createSeededRandom = (seed) => {
  let state = seed % 2147483647;
  if (state <= 0) state += 2147483646;

  return function seededRandom() {
    state = (state * 48271) % 2147483647;
    return (state - 1) / 2147483646;
  };
};

export const generateDailyPuzzle = (date) => {
  const seed = dateToSeed(date);
  const randomFn = createSeededRandom(seed);

  return generatePuzzle(10, randomFn);
};

export const isValidMove = (move) => {
  if (!move || typeof move !== 'object') return false;
  const { type, index, direction } = move;

  if (type !== 'row' && type !== 'column') return false;
  if (!Number.isInteger(index) || index < 0 || index >= GRID_SIZE) return false;

  if (type === 'row' && !['left', 'right'].includes(direction)) return false;
  if (type === 'column' && !['up', 'down'].includes(direction)) return false;

  return true;
};
