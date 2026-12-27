# History Quest

An atmospheric HTML5 Canvas and vanilla JavaScript (ES Modules) historical adventure project with an original illustrated title screen, procedural Web Audio ambience, responsive high-DPI canvas, fixed-timestep game loop, and automated core tests.

## Project Structure

```text
History-Quest/
├── index.html                 # Entry point with canvas, title menu, instructions modal, and HUD
├── package.json               # Scripts (start, test, check) with zero runtime dependencies
├── css/
│   └── styles.css             # Full-viewport responsive layout, folio styling, and transitions
├── scripts/
│   └── serve.mjs              # Lightweight zero-dependency local static server
├── src/
│   ├── main.js                # Bootstrap wiring engine, canvas, audio, menu, and scenes
│   ├── config.js              # Centralized dimensions, loop timings, and color palette
│   ├── core/
│   │   ├── audio.js           # Procedural Web Audio API sound effects & ambient drone
│   │   ├── canvas.js          # DPR-aware responsive canvas, dynamic DPR watch & transforms
│   │   ├── engine.js          # Fixed-timestep loop with alpha, visibility & error boundary
│   │   ├── hudState.js        # Reactive dirty-checked HUD state & timer formatter
│   │   ├── input.js           # Buffered actions, edge triggers & multi-touch-safe pointer
│   │   ├── sceneManager.js    # Scene lifecycle registry & iris/fade/parchment transitions
│   │   └── stateMachine.js    # Validated game state machine (loading/title/playing/paused/gameover)
│   ├── scenes/
│   │   ├── titleScene.js      # Animated historical twilight backdrop & rotating astrolabe
│   │   └── welcomeScene.js    # Interactive era expedition with landmarks, hazards & HUD wiring
│   ├── ui/
│   │   ├── hudController.js   # DOM HUD renderer (level, score, timer, progress, mistakes, hints)
│   │   └── menuController.js  # Title screen overlay, instructions modal, and sound toggle
│   └── utils/
│       └── math.js            # Shared math helpers and deterministic PRNG
└── tests/
    └── core.test.mjs          # Unit tests using Node's built-in test runner
```

## Getting Started

Because the app uses native ES modules, serve it over HTTP rather than opening `index.html` directly via `file://`.

```bash
npm start
```

Then open [http://127.0.0.1:4173](http://127.0.0.1:4173) in your browser.

## Controls

- **Start expedition:** Click **Play** or press `Enter` on the title screen
- **Instructions:** Click **Instructions** (`Esc` to close)
- **Sound:** Click the top-right sound button or press `M`
- **Move explorer (in-game):** `WASD`, Arrow keys, or click/tap on the canvas
- **Pause / Resume (in-game):** `P`, `Space`, or the on-screen button

## Scripts

```bash
npm run check   # Syntax-check all JavaScript source files
npm test        # Run core unit tests (node --test)
npm start       # Start local static server on port 4173
```
