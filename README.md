# One Move Only - Game App

A minimalist puzzle game built as a Telegram Mini App.

## Project Structure

```
src/
├── components/
│   ├── Grid.jsx              # 4x4 grid component
│   └── screens/
│       ├── HomeScreen.jsx    # Main menu
│       ├── GameScreen.jsx    # Gameplay
│       ├── WinScreen.jsx     # Victory screen
│       └── FailScreen.jsx    # Failure screen
├── utils/
│   └── gameLogic.js          # Core game logic
├── App.jsx                   # Main app component
├── main.jsx                  # Entry point
└── index.css                 # Global styles
```

## Getting Started

1. Install dependencies:
```bash
npm install
```

2. Start development server:
```bash
npm run dev
```

3. Build for production:
```bash
npm run build
```

## Technology Stack

- **React 18** - UI framework
- **Vite** - Build tool
- **Tailwind CSS** - Styling
- **Telegram Mini App SDK** - Telegram integration

## Game Rules

- 4×4 grid with numbers
- Player gets exactly **1 move** to solve the puzzle
- Can rotate one row or column once
- Win condition: Any row/column sum equals target
- Coins are earned on wins and losses
- Undo available via coins or ads

## Development Workflow

1. ✅ Static grid rendering
2. ✅ Row/column selection state
3. ✅ Rotation logic
4. ✅ Win condition check
5. ✅ Move locking
6. ⏳ Undo stack (stubs in place)
7. ⏳ Coin system refinement
8. ⏳ UI transitions polish
9. ⏳ Daily puzzle logic
10. ⏳ Leaderboard integration

## Next Steps

1. Connect to Telegram Mini App SDK
2. Implement proper state management (Context API or Zustand)
3. Add undo functionality
4. Integrate coin system
5. Build backend APIs
6. Add daily puzzle logic
7. Implement leaderboard
