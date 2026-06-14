# FIRE App — Build Instructions

Read `FIRE_App_PRD_v2.md` first. This file covers architecture decisions and build order.

## Key Constraints

- **No ES modules.** Plain `<script>` tags, globals on `window` (e.g., `window.FireEngine`).
- **No frameworks.** Vanilla JS, vanilla CSS. Google Fonts (Inter) is the only external resource besides CDN libs.
- **D3.js** for all charts (served locally from `vendor/`; confetti/localForage still from CDN).
- Sound effects via Web Audio API — no audio files.
- canvas-confetti from CDN for celebrations.

## Persistence & the local server (CHANGED — this doc used to say "localStorage only, no backend")

The app is **no longer browser-only**. A small dependency-free Node server
(`server.js` at the **project root**, not inside `fire-app/`) persists data and
caches external API calls. The ~19 feature modules still call `localStorage`
directly — that is now a **write-through cache in front of the server**, not the
source of truth.

- **`server.js`** — serves `fire-app/**` statically AND exposes a JSON API.
  Fixed port **8137**. NOTE: port 8000 is unusable on Windows here — it sits in a
  reserved TCP range and `bind` fails with `EACCES`; do **not** "fix" this by
  reverting to 8000. Requires Node 18+ (uses global `fetch`). No `npm install`.
- **Data** lives in `server-data/` at the project root (inside OneDrive →
  automatic cloud backup; **gitignored**): `state.json` (every localStorage key,
  stored as raw strings), `api-cache.json`, `secrets.json` (API keys/token).
  Writes are atomic (temp file + rename) with a `.bak`.
- **`scripts/storage-sync.js`** — loaded FIRST in `index.html`. Wraps
  `localStorage.setItem/removeItem` to mirror writes to `PUT /api/state`
  (debounced) and, on boot, hydrates localStorage from `GET /api/state`.
  `app.js` boot is gated on `window.StorageSync.hydrate()`. If the server is
  unreachable (e.g. the file is opened directly), it falls back to plain
  localStorage so the app still works offline.
- **API proxy** — Finnhub and YNAB calls go through the server, which holds the
  keys and caches responses: `/api/finnhub/quote` (5 min), `/api/finnhub/candle`
  (12 h), `/api/ynab/budgets` (1 h), `/api/ynab/transactions` (30 min). The
  browser no longer stores or sends API keys; `portfolio.js` / `ynab-import.js`
  POST them once to `/api/config/keys`.
- **Endpoints**: `GET /api/health`; `GET|PUT|POST /api/state`;
  `POST /api/config/keys` + `GET /api/config/keys/status`; the four proxy routes.
- **One-time migration** — `migrate-bridge.html` + storage-sync pull existing
  data once from the old `http://localhost:8000` (and `:3777`) origins via a
  hidden iframe + `postMessage`, when the server starts empty.

### Running it

`fire-app/launch.bat` (Windows), `launch.sh` (mac/Linux), or `node server.js`.
All entry points (`launch.bat`, `launch.ps1`, `serve.ps1`, `.claude/launch.json`)
now start the Node server on 8137 and it auto-opens the browser
(`NO_OPEN=1` suppresses that).

### UI notes

- First-run auto-launch of the **FIRE Type quiz** (`app.js`) and the **Retirement
  onboarding wizard** (`retirement-wizard.js`) is currently **commented out** —
  re-enable by uncommenting the marked blocks.
- **Roth Ladder** nav button was moved to the bottom of the sidebar and set apart
  with `.nav-divider` (pinned via `margin-top: auto`).

## File Structure

```
fire-app/
├── CLAUDE.md
├── FIRE_App_PRD_v2.md
├── index.html
├── styles/
│   ├── main.css            # Variables, layout, global styles, dark/light themes
│   ├── components.css      # All component styles
│   ├── animations.css      # Confetti, embers, flame, glow, star field
│   └── gamification.css    # Badges, XP bar, trophy case, quest cards
├── scripts/
│   ├── engine.js           # Pure calc functions (FIRE number, projections, Monte Carlo)
│   ├── inputs.js           # Form handling, validation, localStorage
│   ├── charts.js           # D3 chart rendering
│   ├── parser.js           # PDF/CSV upload parsing
│   ├── score.js            # Readiness score + flame visualization
│   ├── story.js            # Narrative generator + timeline
│   ├── gamification.js     # XP, badges, streaks, quests, celebrations
│   ├── playground.js       # FIRE Playground: sliders, scenarios, challenges
│   ├── quiz.js             # FIRE Type discovery quiz
│   ├── sound.js            # Web Audio API tones
│   ├── theme.js            # Dark/light toggle, ember particles, star field
│   └── app.js              # Main controller wiring everything together
├── data/
│   ├── col-index.json      # Cost of living by city (user will provide)
│   ├── tax-rates.json      # State tax rates (user will provide)
│   ├── badges.json         # Badge definitions
│   ├── scenarios.json      # Playground scenario definitions
│   └── challenges.json     # Weekly challenge definitions
└── backups/                # Checkpoint copies after each build phase
```

## Build Order (sequential — each phase depends on prior)

### Phase 1: Core Engine
- `engine.js` — all pure calc functions. Unit-test in console before moving on.
- `data/badges.json`, `data/scenarios.json`, `data/challenges.json`

### Phase 2: Shell
- `index.html` — full HTML structure (two-panel layout, all sections, modals, overlays)
- `styles/main.css` — CSS variables (light + dark campfire theme), layout grid, typography
- `styles/components.css` — cards, inputs, sliders, buttons, tabs, modals, toasts, badges

### Phase 3: Theme & Audio
- `styles/animations.css` — ember particles, star field, flame flicker, confetti, glow pulses
- `styles/gamification.css` — badge grid, XP bar, trophy case, quest cards, streak display
- `theme.js` — dark/light toggle, ember canvas, star field canvas, reduce-motion toggle
- `sound.js` — Web Audio API tones for 5 events (badge, milestone, level-up, streak, FIRE reached)

### Phase 4: Input & Charts
- `inputs.js` — bind all form fields, persist to localStorage, shareable URL encode/decode
- `charts.js` — D3: net worth projection, Monte Carlo fan chart, savings sensitivity, spending impact, milestone timeline, asset allocation, debt payoff

### Phase 5: Features
- `quiz.js` — 5-question FIRE Type quiz, scoring, results, localStorage
- `gamification.js` — XP system, badge unlocks, streaks, quests, milestone celebrations
- `score.js` — 0-100 readiness score, flame SVG visualization (matchstick → inferno)
- `story.js` — short narrative + vertical timeline with life-event nodes

### Phase 6: Playground & Parser
- `playground.js` — sliders with live feedback, pre-built scenario cards, weekly challenges
- `parser.js` — PDF.js + PapaParse for document uploads (lowest priority)

### Phase 7: Integration
- `app.js` — main controller: init sequence, event bus, wires inputs→engine→charts→gamification→sound
- End-to-end testing, bug fixes

### After each phase: `cp -r fire-app/ backups/fire-app-phase-N/`

## Global Object API

Each script exposes a global. `app.js` wires them together.

| Global | Exposes |
|---|---|
| `window.FireEngine` | All calc functions + `DEFAULTS` |
| `window.FireInputs` | `init()`, `getAll()`, `save()`, `loadFromURL()`, `generateURL()` |
| `window.FireCharts` | `init()`, `update(projection)`, `renderMonteCarlo(data)` |
| `window.FireTheme` | `init()`, `toggle()`, `setReduceMotion(bool)` |
| `window.FireSound` | `init()`, `play(eventName)`, `toggle()` |
| `window.FireGamification` | `init()`, `awardXP(amount, reason)`, `checkBadges()`, `checkMilestones(netWorth)`, `recordStreak()` |
| `window.FireQuiz` | `init()`, `show()`, `getResult()` |
| `window.FireScore` | `init()`, `calculate(inputs)`, `renderFlame(score)` |
| `window.FireStory` | `init()`, `generate(inputs, projection)` |
| `window.FirePlayground` | `init()`, `applyScenario(id)`, `resetAll()` |
| `window.FireParser` | `init()`, `parseFile(file)` |
| `window.FireApp` | `init()` — called on DOMContentLoaded |

## Validation Checklist

After each phase, verify before moving on. Full checklists are in PRD Section 10. Key ones:

- **engine.js**: FIRE number = spending/SWR. Monte Carlo mean ~7% real. Edge cases (zero savings, negative NW).
- **inputs.js**: All fields persist on refresh. URL encode/decode round-trips perfectly.
- **charts.js**: Sliders update charts in <100ms. Charts readable in both themes.
- **theme.js**: Embers use <1ms/frame. Reduce-motion kills all animation. 200ms fade on toggle.
- **gamification.js**: Each badge fires once. Celebrations don't re-trigger. XP persists on refresh.
- **sound.js**: Off by default. No sound before user interaction (autoplay policy).

## Style Notes

- Warm palette: greens/ambers for growth, blues for projections, red only for warnings.
- Dark mode = deep navy (#0f1117) + ember glow (#f59e0b). Animated star field + floating ember particles.
- Light mode = clean white, no particles, crisp.
- All copy is friendly, encouraging, FIRE-punny. See PRD Section 6 for loading/empty state copy.
- No user-to-user comparisons. This is a single-user tool.
