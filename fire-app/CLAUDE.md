# FIRE App — Build Instructions

Read `FIRE_App_PRD_v2.md` first. This file covers architecture decisions and build order.

## Key Constraints

- **No external APIs.** Zero network calls at runtime. All data bundled locally.
- **No ES modules.** Plain `<script>` tags, globals on `window` (e.g., `window.FireEngine`).
- **D3.js** for all charts (loaded from CDN).
- **localStorage** (via localForage) for all persistence. No backend.
- **No frameworks.** Vanilla JS, vanilla CSS. Google Fonts (Inter) is the only external resource besides CDN libs.
- Sound effects via Web Audio API — no audio files.
- canvas-confetti from CDN for celebrations.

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
