# FIRE App — Product Requirements Document

**Version:** 2.0
**Date:** March 2026
**Author:** Solo project
**Status:** Draft

---

## Table of Contents

1. Product Overview
2. Core Inputs & Data Ingestion
3. Calculations Engine
4. Visualizations
5. FIRE Variants, Discovery & Location
6. UX & Design
7. Gamification & Engagement
8. Advanced Features
9. Data Persistence
10. Recommended Architecture & Build Structure

---

## 1. Product Overview

### Vision

Help users plan their timeline to financial independence — doing all the hard calculation work so users can focus entirely on the decisions that matter: how to accelerate their retirement and what that retirement will actually look like.

### One-sentence pitch

"Know your number, own your timeline — no jargon, no spreadsheets, no boring."

### Target users

Adults aged 22–45 with modest personal finance backgrounds. They understand roughly what savings and investments are, but they are not financial professionals. They may be FIRE-curious beginners or intermediate planners who want something more powerful than a basic calculator.

### Tone & personality

Finance doesn't have to be boring. The app should feel more like a game you want to play than a spreadsheet you have to fill out. Every interaction — from entering your first number to crossing a milestone — should feel rewarding.

Core personality principles:

- **Gamified progression** — XP, levels, badges, streaks, quests, and celebrations make the journey tangible
- **FIRE-themed wordplay** throughout the UI ("You're on fire!", "Coast is clear", "Barista mode: activated", "Your stash is stacking up")
- **Whimsy in every state** — loading states, empty states, error states, and zero states all have personality
- **Sound design** — subtle audio cues for milestones and achievements (off by default, toggleable)
- **Full campfire dark mode** — not just a color swap, but an atmospheric experience with ember particles and starfields

### Landing page "above the fold" requirements

The following four metrics must be visible instantly, before any scroll, with zero required input (using smart defaults):

- **Time to FIRE** — shown in the most human-readable unit (e.g. "14 years, 3 months" or "5,220 days")
- **Total assets** — current and projected
- **Total liabilities** — current
- **Net worth projection** — a simple sparkline or headline number showing trajectory

### Non-goals (v1)

- Mobile app (website only)
- User accounts or authentication
- Backend server or database
- Success analytics/metrics tracking
- Social features or user-to-user comparisons

---

## 2. Core Inputs & Data Ingestion

### Philosophy

Minimize manual data entry. The app should accept real financial documents and extract data automatically. Where manual entry is needed, defaults should be smart enough that a first-time user sees a meaningful result within 60 seconds without filling out a full form.

### File upload & parsing

Users should be able to upload the following document types, with Claude/AI-assisted parsing to extract relevant fields:

| Document type | Key fields extracted |
|---|---|
| Paystub (PDF/image) | Gross income, net income, pay frequency, YTD figures |
| Bank statements (PDF/CSV) | Monthly cash flow, average balance, recurring transactions |
| Credit card statements (PDF/CSV) | Monthly spending by category, minimum payments, balances |
| YNAB / Mint export (CSV) | Budget categories, income, spending history |
| Retirement account statements | Balance, contribution rate, employer match |
| Investment account statements | Balance, account type (taxable/IRA/Roth) |
| Debt statements (loans, mortgage) | Balance, interest rate, minimum payment, payoff date |

**Parsing approach:** Use client-side extraction where possible (PDF.js for PDFs, PapaParse for CSVs). Flag ambiguous fields for user confirmation rather than silently guessing.

**Build priority:** This is the most complex and least critical-path feature. Build it last. The manual input path should be so smooth and delightful that users never miss document parsing.

### Manual input fields (detailed mode — v1 default)

**Income**
- Gross annual income
- Net (take-home) monthly income
- Pay frequency (weekly / bi-weekly / semi-monthly / monthly)
- Expected annual raise (%, default: 2%)
- Other income sources (rental, side income, etc.)

**Spending**
- Monthly essential expenses (housing, food, transport, utilities)
- Monthly discretionary expenses (entertainment, dining, subscriptions)
- Annual one-time expenses (travel, car maintenance, etc.)
- Expected spending in retirement (defaults to 80% of current)

**Assets**
- 401(k) / 403(b) balance and contribution rate
- Roth IRA balance and annual contribution
- Traditional IRA balance
- Taxable brokerage balance
- Cash / emergency fund
- Home equity (optional)
- Other assets

**Liabilities**
- Mortgage balance, rate, monthly payment
- Student loans (balance, rate, minimum payment)
- Auto loans
- Credit card balances and rates
- Other debts

**Assumptions (always visible and editable)**
- Expected annual real return (default: 7%)
- Safe withdrawal rate (default: 4%)
- Inflation rate (default: 3%)
- Tax rate in retirement (default: 15%)
- Current age / target retirement age

### Display mode toggle

All monetary outputs should support toggling between:
- **Current dollars** (inflation-adjusted, real terms)
- **Nominal dollars** (raw future dollars)

This toggle should be persistent and clearly labeled throughout the app.

---

## 3. Calculations Engine

### Core methodology

The engine is based on the **Trinity Study** framework. All assumptions are surfaced and editable — no black boxes.

### Key calculations

**FIRE number**
```
FIRE Number = Annual Retirement Spending / Safe Withdrawal Rate
Example: $60,000 / 0.04 = $1,500,000
```

**Years to FIRE**
Solved iteratively using compound growth of net worth toward the FIRE number, accounting for annual savings contributions and investment returns.

**Net worth projection**
Annual net worth = previous net worth × (1 + return rate) + annual savings

**Crossover point**
The year in which projected annual passive income (net worth × SWR) exceeds projected annual expenses.

### Account type separation

The engine must model pre-tax and post-tax accounts separately:

- **Tax-deferred** (Traditional 401k, IRA): contributions reduce taxable income now; withdrawals taxed in retirement
- **Tax-free** (Roth IRA, Roth 401k): contributions made post-tax; growth and withdrawals tax-free
- **Taxable brokerage**: subject to capital gains tax on growth

### Inflation handling

- All projections must be computable in both real (inflation-adjusted) and nominal terms
- Default display: real (current dollars) — most intuitive for users
- Clearly label which mode is active at all times

### Sequence-of-returns risk

Model the impact of poor early returns in retirement using a historical return distribution, not just a fixed average. Show the range of outcomes (optimistic / median / pessimistic) based on historical data.

### Dynamic spending rules

In addition to the fixed 4% rule, offer:
- **Guardrails method**: reduce spending if portfolio drops below a threshold, increase if it exceeds one
- **Floor-and-ceiling rule**: spending stays between X% and Y% of portfolio
- These should be selectable, not mandatory

---

## 4. Visualizations

### Primary chart: net worth projection curve

- X-axis: age or calendar year
- Y-axis: net worth in current or nominal dollars (per toggle)
- Shows a single bold projection line with a clear, labeled **FIRE crossover point**
- Optionally overlays confidence band from Monte Carlo simulation
- Dragging any input slider updates the chart in real time

### Secondary charts

| Chart | Description |
|---|---|
| Savings rate sensitivity | How much does increasing savings rate by 1%, 5%, 10% move the FIRE date? |
| Spending impact simulator | Slider: "What if I spend $X more/less per month?" → shows impact on timeline |
| Milestone timeline | Horizontal bar: key milestones (first $100k, $500k, FIRE number) with estimated dates |
| Asset allocation over time | Stacked area chart: how the portfolio composition shifts |
| Debt payoff timeline | For users with debt: payoff curves per account |
| Monte Carlo distribution | Bell curve or fan chart showing range of outcomes across 1,000+ scenarios |

### Interactivity requirements

- All sliders update projections in real time (no "calculate" button needed)
- Charts must be smooth and performant
- Hovering on chart points shows a tooltip with the year, age, and net worth

---

## 5. FIRE Variants, Discovery & Location

### Supported FIRE types

Each variant represents a different target number and lifestyle assumption. Users should be able to toggle between them as "lenses" on the same underlying data — not separate calculators.

| Variant | Description | Target formula |
|---|---|---|
| **Lean FIRE** | Bare-bones frugal retirement | Low annual spending / SWR |
| **Regular FIRE** | Standard comfortable retirement | Current spending / SWR |
| **Fat FIRE** | Abundant lifestyle retirement | High annual spending / SWR |
| **Barista FIRE** | Semi-retire with part-time income | (Spending − part-time income) / SWR |
| **Coast FIRE** | Invest early, stop contributing, coast to FIRE | Back-calculate: how much do I need now to coast? |

### FIRE Discovery Module

**Purpose:** Help users figure out which FIRE variant actually fits their life — not just pick one from a dropdown. This is a guided, interactive module that asks meaningful lifestyle questions and recommends a starting point.

**The FIRE Type Quiz (skippable onboarding)**

On first visit, present a 5-question illustrated quiz before the main app loads. The quiz is skippable ("Skip — I know what I want") and accessible anytime from the sidebar via a "Discover Your FIRE Type" button.

Questions (each with 2–4 visual answer cards):

1. **"What does your ideal Tuesday look like in retirement?"**
   - Reading on a porch in a small town (→ Lean)
   - Working on a passion project at a coffee shop (→ Barista)
   - Traveling internationally (→ Fat)
   - Same as now, but without the commute (→ Regular)
   - Living off investments you built in your 20s and 30s (→ Coast)

2. **"How do you feel about work?"**
   - I want to be completely done with it ASAP (→ Lean)
   - I'd love part-time work I actually enjoy (→ Barista)
   - I like what I do — I just want it to be optional (→ Regular / Coast)
   - I want the freedom to say yes to expensive experiences (→ Fat)

3. **"Pick a retirement home:"**
   - A paid-off cabin or tiny house (→ Lean)
   - A cozy apartment in a walkable city (→ Regular / Barista)
   - A beachfront property somewhere warm (→ Fat)
   - Wherever — I'll figure it out when I get there (→ Coast)

4. **"What's your relationship with spending?"**
   - I'm naturally frugal — I could live on very little (→ Lean)
   - I'm comfortable but not extravagant (→ Regular)
   - I want to enjoy life without counting every dollar (→ Fat)
   - I'd rather front-load sacrifice now for freedom later (→ Coast)

5. **"Would you keep earning some money in retirement?"**
   - Absolutely not — that defeats the purpose (→ Lean / Regular / Fat)
   - Yes — part-time work I love sounds perfect (→ Barista)
   - Maybe freelancing or consulting occasionally (→ Barista / Coast)

**Scoring:** Each answer maps to one or two FIRE variants. The variant with the most points becomes the primary recommendation. Display results as:

> "You're a **Barista FIRE** type — you want freedom, not a full stop. You'd love part-time work you actually enjoy while your investments cover the rest. Your target: $680,000."

Include a "See all variants compared" link that opens the side-by-side comparison view.

**Post-quiz:** The recommended variant becomes the default lens, but users can switch freely at any time. The quiz results are stored in localStorage and shown in the user's profile/settings area.

### FIRE variant comparison view

A dedicated section or modal that lets users:
1. Input their desired lifestyle spending per variant
2. See the FIRE number and estimated timeline for each variant side-by-side
3. Understand the tradeoffs visually (e.g. "Lean FIRE is 4 years away; Fat FIRE is 11 years away")

This view is accessible from the FIRE Playground (Section 8) and from the sidebar.

### Location selector

A location/city selector that adjusts:
- **Cost of living index** — scales spending estimates relative to the user's current city
- **State income tax rate** — adjusts post-retirement tax modeling
- **Retirement destination** — optionally model a different COL for retirement vs. working years (e.g. retire to Portugal vs. staying in NYC)

Data source: a bundled static dataset based on publicly available COL indices (no API dependency).

---

## 6. UX & Design

### Layout

- **Single-page application** — no page navigation
- **Two-panel layout (desktop):**
  - Left panel (~35% width): inputs, sliders, toggles
  - Right panel (~65% width): live charts, results, projections
- Left panel should be sticky/scrollable independently of the right panel
- No sign-up wall — all features available immediately

### Design principles

- Plain English everywhere. "Your money needs to last 30+ years" not "SWR applied to corpus"
- Progressive disclosure: show simple results first, offer "dig deeper" options
- Dark mode support with full campfire theme (see Dark Mode Theme below)
- Typography: clean sans-serif, generous whitespace, high contrast
- Color palette: warm (greens, ambers) for growth/positive; cool (blues) for projections; red only for warnings

### Dark mode: Campfire Night Theme

Dark mode is not just a color inversion — it's an atmospheric experience. When dark mode is active:

- **Background:** deep navy/charcoal (#0f1117) with a subtle animated star field — slow-drifting dots of varying brightness
- **Accent glow:** warm ember orange/amber (#f59e0b, #d97706) used for highlights, active states, and the FIRE progress indicators. These elements have a soft CSS glow/bloom effect (box-shadow with warm color, slight pulse animation)
- **Ember particles:** a lightweight canvas layer renders 15–20 small floating ember particles that drift slowly upward from the bottom of the viewport. Low opacity, slow movement, no performance impact. Particles are purely decorative and sit behind all content
- **Chart styling:** chart lines and fills use warm gradients (amber → deep orange). Grid lines are very faint. The FIRE crossover point pulses gently
- **Card surfaces:** dark cards (#1a1d28) with a faint warm inner glow on hover
- **Flame icon:** the FIRE readiness flame icon (Section 7) flickers subtly in dark mode using a CSS animation
- **Toggle transition:** switching between light and dark mode has a brief fade transition (200ms), not a hard snap

**Performance budget:** All ambient animations (stars, embers, glow pulses) must use CSS animations or requestAnimationFrame with < 1ms per frame. Provide a "Reduce motion" toggle that disables all ambient animation while keeping the color theme.

### Light mode

- Clean, bright, energetic
- White/light gray backgrounds with green and amber accents
- No particles or ambient animation — light mode is crisp and minimal
- The same warm color palette applies to charts and progress indicators

### Sound design

Subtle audio feedback for key moments. **Off by default.** Toggled via a speaker icon in the header or in settings.

| Event | Sound | Character |
|---|---|
| Badge unlocked | Short bright chime (2 notes ascending) | Celebratory, quick |
| Milestone crossed | Warm "achievement" tone (3 notes, major chord) | Satisfying, not startling |
| Level up | Ascending arpeggio (0.8s) | Exciting, game-like |
| Streak recorded | Soft crackling fire sound (0.5s) | Thematic, cozy |
| FIRE number reached (projection) | Full celebration jingle (1.5s) + confetti | The big moment |

**Implementation:** Use the Web Audio API to generate tones programmatically (no audio file dependencies). Keep all sounds under 2 seconds. Respect the browser's autoplay policies — sounds only play after user interaction has occurred on the page.

### Tone in copy

- Friendly and encouraging, not clinical
- Light FIRE puns in section headers, loading states, and milestone celebrations

### Loading state copy

Every loading state should have personality. Rotate through these randomly:

- **Monte Carlo simulation:** "Crunching 1,000 possible futures...", "Simulating timelines — yours looks good in most of them", "Rolling the dice on your retirement (1,000 times)"
- **Chart rendering:** "Drawing your future...", "Plotting your path to freedom", "Making your money look pretty"
- **Document parsing:** "Reading the fine print so you don't have to...", "Extracting the good stuff...", "Translating finance-speak into English"
- **General loading:** "Stoking the fire...", "Gathering kindling...", "Fanning the flames..."

### Empty state copy

Every empty section should feel welcoming, not blank:

| Section | Empty state message |
|---|---|
| Debts | "Nothing here — and that's a beautiful thing." |
| Assets | "Your future empire starts here. Add your first account." |
| Badges | "A blank trophy case is just a trophy case that hasn't met you yet." |
| Upload history | "No documents yet. Drop a paystub or statement and watch the magic happen." |
| FIRE Story | "Once upon a time, someone entered their income... (that's your cue)" |
| Retirement income | "This section comes alive once you're closer to the finish line." |
| Streak tracker | "Day 1 starts now. Come back tomorrow to start your streak." |

### "Your FIRE Story" — narrative feature

After inputs are entered, generate a plain-English narrative summarizing the user's situation. This is not just a tooltip — it's a prominent, styled section that reads like a short story about the user's financial life.

**Short narrative (always visible):**

> "Based on your current savings rate, you're on track to reach financial independence at age 47 — about 14 years from now. Your FIRE number is $1.4M, and you're 22% of the way there. At your current pace, every extra $500/month you save moves your date up by about 4 months."

**Timeline narrative (expandable "Your FIRE Story So Far" section):**

A vertical scrollable timeline that reads like a life story, with each node as a card:

```
📍 Age 33 — NOW
   "You started tracking today. Net worth: $312,000. FIRE number: $1.4M.
    You're 22% of the way there."

🔥 Age 35 — FIRST $500K
   "At this pace, you'll cross half a million in about 2 years.
    The first $500k is the hardest — after this, compounding does the heavy lifting."

🌊 Age 38 — COAST FIRE
   "By 38, you'll have enough invested that even if you stopped contributing,
    you'd still reach your FIRE number by 60. The coast is clear."

🏠 Age 41 — PASSIVE INCOME > RENT
   "Your projected investment income will cover your housing costs.
    That's one less thing to worry about."

🎯 Age 44 — CROSSOVER POINT
   "Your investment income exceeds your expenses. Technically, you could stop.
    But you've got momentum — why not ride it?"

🔥 Age 47 — FIRE
   "You're free. Your portfolio generates $56,000/year (in today's dollars).
    What you do next is entirely up to you."
```

This timeline updates dynamically as inputs change. Each node appears/disappears based on the user's actual projection. Dates shift in real time when sliders move.

### Progress tracker

On return visits (via localStorage), show a "since last time" comparison:
- Net worth change
- Movement toward FIRE number (percentage)
- Any milestones crossed since last visit
- Streak status

---

## 7. Gamification & Engagement

This section defines the progression systems that make the app feel like a game worth returning to. All gamification data is stored in localStorage alongside financial data.

### XP & leveling system

**Earning XP:**

| Action | XP awarded | Frequency |
|---|---|---|
| Complete the FIRE Type quiz | 50 XP | Once |
| Enter all basic income fields | 30 XP | Once |
| Enter all spending fields | 30 XP | Once |
| Enter all asset fields | 30 XP | Once |
| Enter all liability fields | 30 XP | Once |
| Upload and parse a document | 40 XP | Per document (max 10) |
| Return to the app (daily) | 10 XP | Once per day |
| Maintain a weekly streak | 25 XP | Per week |
| Unlock a badge | 20 XP | Per badge |
| Use the FIRE Playground | 15 XP | Once per day |
| Run a Monte Carlo simulation | 15 XP | First time |
| Export a report (PDF/CSV) | 20 XP | First time |
| Share via URL | 20 XP | First time |
| Adjust assumptions manually | 10 XP | First time |

**Level thresholds and titles:**

| Level | XP required | Title | Icon |
|---|---|---|---|
| 1 | 0 | Spark | 🪔 (small match) |
| 2 | 100 | Kindling | 🕯️ (candle) |
| 3 | 300 | Ember | Small flame |
| 4 | 600 | Flame | Medium flame |
| 5 | 1,000 | Blaze | Large flame |
| 6 | 1,500 | Bonfire | Bonfire |
| 7 | 2,500 | Wildfire | Spreading fire |
| 8 | 4,000 | Inferno | Roaring fire |
| 9 | 6,000 | Supernova | Exploding star |
| 10 | 10,000 | Phoenix | Phoenix rising |

**Display:** Show the current level, title, and XP progress bar in the top-right corner of the header (or sidebar). On level-up, trigger a celebration animation (confetti burst + level-up sound if enabled) and a brief modal: "You've reached Level 5: Blaze! 🔥"

### Achievement badges

A collection of unlockable badges displayed in a "Trophy Case" section accessible from the sidebar. Locked badges appear as greyed-out silhouettes with a "?" and a hint about how to unlock them.

**Onboarding badges:**

| Badge | Name | Unlock condition | Hint |
|---|---|---|---|
| 🔥 | First Spark | Complete the FIRE Type quiz | "Discover your FIRE type" |
| 📊 | Number Cruncher | Fill in all manual input fields | "Tell me everything" |
| 📄 | Paper Trail | Upload your first document | "Let the machines do the reading" |
| 🔮 | Fortune Teller | Run your first Monte Carlo simulation | "See a thousand futures" |
| 🎯 | Know Your Number | View your FIRE number for the first time | "What's THE number?" |

**Financial milestone badges:**

| Badge | Name | Unlock condition | Hint |
|---|---|---|---|
| 💯 | Six Figures | Net worth projection crosses $100,000 | "The first big milestone" |
| 🏔️ | Half Mountain | Reach 50% of your FIRE number | "Halfway up the mountain" |
| 🌊 | Coast Captain | Reach your Coast FIRE number | "Smooth sailing from here" |
| 🔥 | Fully Stoked | Reach your full FIRE number (projected) | "The big one" |
| 💪 | The 50% Club | Savings rate hits 50%+ | "Half of everything you make" |
| 🛡️ | Safety Net | Emergency fund covers 6+ months | "Six months of sleep-well money" |
| ⚔️ | Debt Slayer | Pay off a liability completely | "One less chain" |
| 🏆 | Debt Free | All liabilities reach $0 | "Unburdened" |

**Engagement badges:**

| Badge | Name | Unlock condition | Hint |
|---|---|---|---|
| 📅 | Week One | Maintain a 1-week streak | "Seven days of focus" |
| 🔥 | Month of Fire | Maintain a 4-week streak | "Consistency is compounding" |
| 🌟 | Quarter Master | Maintain a 12-week streak | "Three months strong" |
| 👑 | Year of Fire | Maintain a 52-week streak | "A full year. Legendary." |
| 🧪 | Mad Scientist | Use the FIRE Playground 10 times | "What if, what if, what if..." |
| 🗺️ | Globetrotter | Compare 5+ locations | "Where in the world will you FIRE?" |

**Badge display:** Each badge has a name, icon, date unlocked, and a one-line flavor text that appears on hover. Example: "Debt Slayer — Unlocked March 20, 2026 — You vanquished your auto loan. One less chain."

### Milestone celebrations

When a user's projected net worth crosses a major threshold, trigger a celebration:

**Thresholds:** $100k, $250k, $500k, $750k, $1M, FIRE number (custom), and each FIRE variant target.

**Celebration behavior:**
1. Brief confetti animation (2 seconds, canvas overlay, no jank)
2. A dismissible toast notification with FIRE-themed copy:
   - $100k: "Six figures! The first $100k is the hardest. You're officially building momentum."
   - $250k: "Quarter millionaire! Your money is making money now."
   - $500k: "Half a million. Most people never get here. You're not most people."
   - $1M: "MILLIONAIRE. Let that sink in for a second."
   - FIRE number: "YOU'RE FINANCIALLY INDEPENDENT. Time to decide what freedom looks like."
3. Badge unlock (if applicable)
4. Sound plays (if enabled)
5. XP awarded

**Important:** Celebrations are based on *projected* milestones updating in real time. If a user moves a slider and their projection crosses $500k, the celebration fires immediately. Celebrations for the same threshold only fire once (tracked in localStorage).

### Streak system

**Mechanic:** Track consecutive weeks the user opens the app and views/updates their data. A "week" resets on Monday at midnight local time.

**Display:** A flame icon in the header with a number (e.g. "🔥 7" for a 7-week streak). The flame icon grows in intensity with longer streaks (CSS animation: small flicker at 1–3 weeks, steady burn at 4–11, roaring at 12+, pulsing golden at 52+).

**Streak milestones:** 1 week, 4 weeks, 12 weeks, 26 weeks, 52 weeks — each unlocks a badge and bonus XP.

**Streak recovery:** If a user misses one week, show a "Rekindle" prompt on their next visit: "Your streak cooled off — but one spark is all it takes. Visit again next week to restart." No punishment beyond resetting the counter. Compassionate, not guilt-tripping.

### Quests

Actionable improvement suggestions framed as game-like quests. These appear in a "Quests" panel in the sidebar, refreshing based on the user's current financial data.

**Quest format:**
```
⚔️ QUEST: Slay the Auto Loan
"Paying off your auto loan 6 months early saves you $840 in interest
 and adds 2 points to your FIRE Readiness Score."
[Reward: 30 XP + Debt Slayer badge]
```

**Example quests (dynamically generated based on user data):**

- "Boost your savings rate by 2% — it moves your FIRE date up by 8 months." (if savings rate < 30%)
- "Build your emergency fund to 6 months — you're at 3.2 months now." (if emergency fund < 6 months expenses)
- "Try the FIRE Playground — run 3 scenarios to unlock the Mad Scientist badge." (if Playground usage < 3)
- "Max out your Roth IRA — you're contributing $4,200 of the $7,000 limit." (if Roth not maxed)
- "Explore relocating — try comparing 3 cities in the Location Selector." (if no location comparisons done)
- "Pay an extra $200/month on your highest-rate debt — you'll be free of it 14 months sooner." (if high-rate debt exists)

**Quest completion:** When a user's inputs change such that a quest condition is met, mark it as completed with a brief animation and XP reward. Completed quests move to a "Completed Quests" section (collapsible).

---

## 8. Advanced Features

### FIRE Playground (formerly "What If" Simulator)

The FIRE Playground is the app's exploration sandbox — a dedicated, full-featured panel where users experiment with scenarios to understand how decisions affect their timeline. It should feel like a game, not a calculator.

**Layout:** A tabbed or card-based interface with three sub-sections: Sliders, Scenarios, and Challenges.

#### Playground Sliders

Real-time adjustment sliders, each showing the instant impact on the FIRE date:

| Slider | Range | Live feedback |
|---|---|---|
| Monthly spending | ±$2,000 from current | "+$500/month → retire 2.3 years later" |
| Monthly savings | ±$2,000 from current | "+$500/month → retire 1.8 years earlier" |
| Investment return | 3%–12% | "8% instead of 7% → retire 1.4 years earlier" |
| Retirement age target | 30–70 | "Target 45 → need $1.2M (you have $312k)" |
| FIRE variant | All 5 variants | "Switching to Barista FIRE → retire 6 years earlier" |

All sliders update the main projection chart in real time. A "Reset" button restores all sliders to the user's actual values.

#### Pre-built Scenarios

One-click scenario cards that instantly apply a set of changes. Each card has an emoji, a title, a one-liner, and a "Try it" button:

| Emoji | Scenario | What it does |
|---|---|---|
| 💰 | "What if I got a $10k raise?" | +$10k gross income, adjusted for taxes |
| ✂️ | "What if I cut $300/month?" | −$300 monthly discretionary spending |
| 🎓 | "What if I paid off my student loans today?" | Set student loan balance to $0, remove monthly payment |
| 📉 | "What if the market crashes 30%?" | −30% to all investment balances, simulate recovery |
| 🌍 | "What if I moved to Portugal?" | Apply Portugal COL index to retirement spending |
| 🏡 | "What if I paid off my mortgage?" | Set mortgage to $0, remove payment, keep home equity |
| 👶 | "What if I had a kid?" | +$1,200/month spending (adjustable) |
| 💼 | "What if I went part-time?" | −40% income, switch to Barista FIRE lens |
| 🚀 | "What if I maxed all retirement accounts?" | Set all contributions to annual maximums |
| 🎰 | "Worst case scenario" | Apply 10th percentile Monte Carlo returns |

Each scenario shows a before/after comparison: "FIRE date moves from 2040 → 2038 (2 years earlier)". Scenarios can be stacked (apply multiple). A "Clear all" button resets to baseline.

#### FIRE Challenges

Weekly rotating prompts that encourage users to explore the Playground. These are not tied to real financial actions — they're exploratory games.

| Challenge | Prompt | Reward |
|---|---|---|
| The Optimizer | "Find the single change that moves your FIRE date up the most." | 25 XP |
| The Minimalist | "What's the lowest monthly spending you could retire on in 5 years?" | 25 XP |
| The Globetrotter | "Find a city where you could FIRE 3+ years earlier." | 25 XP |
| The Safety Net | "What savings rate gives you a 95%+ Monte Carlo success rate?" | 25 XP |
| The Speed Run | "What combination of changes gets you to FIRE in under 10 years?" | 40 XP |
| The Stress Test | "Apply the worst-case scenario. How much longer until FIRE?" | 25 XP |

Challenges refresh weekly (cycle through the set). Completed challenges are tracked and award XP + the "Mad Scientist" badge after 10 completions.

### Monte Carlo simulation

- Run 1,000+ simulations using randomized annual return sequences drawn from historical distributions
- Display: probability of success (not running out of money in 30+ years) as a single number (e.g. "87% success rate")
- Show fan chart of outcomes: 10th, 25th, 50th, 75th, 90th percentile paths
- Let users adjust the retirement duration (default: 30 years)

### FIRE Readiness Score

A single 0–100 score summarizing financial independence readiness, displayed as an animated flame that grows with the score.

**Flame visualization:**

| Score range | Flame state | Visual |
|---|---|---|
| 0–20 | Matchstick | Tiny, flickering single flame |
| 21–40 | Candle | Small steady flame |
| 41–60 | Campfire | Medium multi-flame with gentle sway |
| 61–80 | Bonfire | Large, bright, energetic flame |
| 81–100 | Inferno | Roaring fire with ember particles |

The flame animates smoothly between states when the score changes. In dark mode, the flame casts a warm glow on surrounding UI elements.

**Score composition:**

| Factor | Weight |
|---|---|
| Savings rate | 25% |
| Debt-to-income ratio | 20% |
| Emergency fund coverage | 15% |
| Investment diversification | 15% |
| Time horizon | 15% |
| Monte Carlo success probability | 10% |

**Below the score:** 3–5 specific, actionable suggestions framed as quests (see Quests in Section 7). Example: "⚔️ Quest: Slay the Auto Loan — paying it off 6 months early adds 2 points to your score and unlocks the Debt Slayer badge."

### Tax modeling

- Roth conversion ladder: model the strategy of converting Traditional IRA funds to Roth in low-income early retirement years
- Capital gains brackets: model qualified dividend and long-term capital gains tax rates based on income in retirement
- Show after-tax vs. pre-tax withdrawal amounts

### Geographic cost-of-living comparison

- Compare cost of living between current location and potential retirement destinations
- Show how relocating adjusts the FIRE number and timeline
- Bundled static dataset — no external API dependency

---

## 9. Data Persistence

### Storage approach

All data is stored locally in `localStorage` — no backend, no accounts, no data leaving the browser.

### What is persisted

- All user inputs (income, expenses, assets, debts, assumptions)
- Current FIRE variant selection and quiz results
- Chart preferences (current vs. nominal dollars, selected variant)
- Snapshot history (timestamped saves for progress tracking)
- Uploaded document parse results (as structured JSON, not raw files)
- **Gamification state:** XP total, current level, unlocked badges (with timestamps), streak data (current streak, longest streak, last visit date), completed quests, completed challenges, celebration history (which milestones have fired)
- **Preferences:** dark/light mode, sound on/off, reduce motion on/off

### Shareable URLs

- Encode the full user scenario as a compressed, Base64-encoded URL parameter
- Generates a link the user can bookmark or send to an advisor
- URL state should be self-contained (no server lookup needed)
- **Note:** Gamification state (XP, badges, streaks) is NOT included in shareable URLs — only financial data and assumptions

### Export options

- **PDF export**: full report with charts, projections, assumptions, FIRE story narrative, and FIRE readiness score
- **CSV export**: raw projection data (year-by-year net worth, income, expenses, withdrawals)
- Both exports should be client-side (no server) using print-to-PDF or a library like jsPDF

---

## 10. Recommended Architecture & Build Structure

### Overview

The app is a single HTML file (or a small set of files) with no backend. All logic runs in the browser. This makes it easy to build incrementally, validate section by section, and update without deployment complexity.

### Recommended file structure

```
fire-app/
├── index.html              # Main entry point
├── styles/
│   ├── main.css            # Global styles, CSS variables, dark mode, campfire theme
│   ├── components.css      # Panel, card, slider, chart component styles
│   ├── animations.css      # Confetti, ember particles, flame, glow effects
│   └── gamification.css    # Badge grid, trophy case, progress bars, XP display
├── scripts/
│   ├── engine.js           # Pure calculation functions (FIRE number, projections, Monte Carlo)
│   ├── inputs.js           # Input handling, validation, localStorage read/write
│   ├── charts.js           # Chart rendering (Chart.js or D3 wrappers)
│   ├── parser.js           # Document upload parsing (PDF, CSV)
│   ├── score.js            # FIRE readiness score logic + flame visualization
│   ├── story.js            # Financial independence narrative generator + timeline
│   ├── gamification.js     # XP, levels, badges, streaks, quests, celebrations, challenges
│   ├── playground.js       # FIRE Playground: sliders, scenarios, challenges
│   ├── quiz.js             # FIRE Type discovery quiz
│   ├── sound.js            # Web Audio API sound effects
│   ├── theme.js            # Dark/light mode toggle, campfire particle system, reduce motion
│   └── app.js              # Main controller: wires inputs → engine → charts → gamification
├── data/
│   ├── col-index.json      # Cost of living data by city/state
│   ├── tax-rates.json      # State tax rates, capital gains brackets
│   ├── badges.json         # Badge definitions (name, icon, condition, hint, flavor text)
│   ├── scenarios.json      # Pre-built Playground scenario definitions
│   └── challenges.json     # Weekly challenge definitions
└── libs/
    ├── chart.min.js        # Chart.js (local copy)
    ├── pdfjs/              # PDF.js for client-side PDF parsing
    └── papaparse.min.js    # CSV parsing
```

### Build & validation approach

**Build incrementally in this order:**

1. **`engine.js`** — build and unit-test all calculation functions first, in isolation. Every function should be pure (input → output, no side effects). Write a simple test harness in the browser console.

2. **`inputs.js` + `localStorage`** — wire up the input form and confirm state persists correctly across page refreshes before adding any charts.

3. **`charts.js`** — connect the engine outputs to Chart.js. Validate each chart independently with hardcoded test data before connecting live inputs.

4. **`theme.js` + `animations.css`** — implement dark/light mode, campfire particle system, and ember effects. Test performance on low-end devices. Implement "Reduce motion" toggle early.

5. **`gamification.js` + `badges.json`** — build the XP system, badge tracking, streak counter, and milestone celebrations. Test all badge unlock conditions with mock data. This should be built before the features it rewards — so that entering data, running simulations, etc. trigger XP/badges from day one.

6. **`sound.js`** — implement Web Audio API tones. Wire to gamification events. Test that sounds respect the off-by-default setting and browser autoplay policies.

7. **`quiz.js`** — build the FIRE Type discovery quiz. Test all scoring paths. Verify localStorage persistence of results.

8. **`score.js` + `story.js`** — add the FIRE readiness score with flame visualization and the narrative generator with timeline view. These depend on stable engine outputs.

9. **`playground.js` + `scenarios.json` + `challenges.json`** — build the FIRE Playground with sliders, pre-built scenarios, and challenges. This depends on the engine and charts being stable.

10. **`parser.js`** — build the document upload/parse pipeline last, since it's the most complex and least critical to the core experience.

### Validation checklist (per module)

Use this checklist when completing each module before moving to the next:

**engine.js**
- [ ] FIRE number matches manual calculation (spending / SWR)
- [ ] Years-to-FIRE is within 0.1 years of a known reference calculation
- [ ] Real vs. nominal toggle produces different but consistent values
- [ ] Monte Carlo distribution looks plausible (mean ~7%, std dev ~15%)
- [ ] Edge cases handled: zero savings rate, already at FIRE number, negative net worth

**inputs.js**
- [ ] All fields persist to localStorage on change
- [ ] Reload restores all values exactly
- [ ] Invalid inputs (negative numbers, empty fields) fall back to defaults gracefully
- [ ] Shareable URL encodes and decodes the full state without data loss

**charts.js**
- [ ] Net worth curve reaches FIRE number at the projected year
- [ ] Crossover point is visually labeled and correct
- [ ] Real-time slider updates re-render within 100ms
- [ ] Charts are readable in both light and dark mode

**theme.js**
- [ ] Dark mode campfire theme renders correctly (embers, glow, star field)
- [ ] Light mode is clean and animation-free
- [ ] "Reduce motion" disables all ambient animations
- [ ] Ember particle system uses < 1ms per frame
- [ ] Mode toggle transition is smooth (200ms fade)
- [ ] System preference (prefers-color-scheme) is respected on first load

**gamification.js**
- [ ] XP awards correctly for all tracked actions
- [ ] Level thresholds trigger level-up celebration
- [ ] All badge unlock conditions fire correctly (test with mock data)
- [ ] Streak counter increments on weekly return, resets on miss
- [ ] Milestone celebrations fire once per threshold, not on every slider move
- [ ] Gamification state persists in localStorage and survives page refresh
- [ ] Quests generate dynamically based on current user data
- [ ] Completed quests/challenges don't reappear

**sound.js**
- [ ] Sounds are off by default
- [ ] Toggle works and persists
- [ ] All sounds play correctly when triggered
- [ ] No sounds play before user interaction (autoplay policy compliance)
- [ ] All tones are generated via Web Audio API (no external audio files)

**quiz.js**
- [ ] All 5 questions render with visual answer cards
- [ ] Scoring correctly maps answers to FIRE variants
- [ ] Results screen shows correct recommendation with FIRE number
- [ ] "Skip" button works and loads the app with a default variant
- [ ] Quiz results persist in localStorage
- [ ] "Discover Your FIRE Type" sidebar button relaunches the quiz

**score.js**
- [ ] Score calculates correctly from all 6 weighted factors
- [ ] Flame visualization matches score range (matchstick → inferno)
- [ ] Flame transitions smoothly between states on score change
- [ ] Dark mode glow effect renders on flame
- [ ] Quest suggestions below score are relevant to user's weakest factors

**story.js**
- [ ] Short narrative updates in real time as inputs change
- [ ] Timeline nodes appear/disappear based on projection (no phantom milestones)
- [ ] All milestone dates shift when sliders move
- [ ] Narrative reads naturally in plain English (no jargon)

**playground.js**
- [ ] All sliders update projection in real time with feedback text
- [ ] Pre-built scenarios apply correctly and show before/after
- [ ] Multiple scenarios can be stacked
- [ ] "Reset" and "Clear all" buttons restore baseline
- [ ] Weekly challenges cycle and track completion
- [ ] FIRE variant selector in playground updates all dependent calculations

**parser.js**
- [ ] Paystub extraction: gross income, pay frequency, YTD figures
- [ ] CSV (YNAB/bank) extraction: monthly totals by category
- [ ] Ambiguous fields are flagged for user confirmation, not silently assumed
- [ ] Parsing failure returns a clear error state, not a crash

### Updating & maintaining

- All financial assumptions are in a single constants file or config object at the top of `engine.js` — changing the default SWR or inflation rate is a one-line edit
- COL and tax data are flat JSON files — updatable without touching application logic
- The narrative generator (`story.js`) uses template strings — copy changes require no logic changes
- To add a new FIRE variant: add one entry to the variants config object and the engine handles the rest
- Badge definitions are in `badges.json` — adding a new badge requires no code changes, only a new JSON entry and an unlock condition key
- Scenario and challenge definitions are in their respective JSON files — adding new ones is a data-only change
- Sound parameters (frequency, duration, envelope) are configurable in `sound.js` constants

### Recommended libraries (CDN or local)

| Library | Purpose | Why |
|---|---|---|
| Chart.js | Charts | Simple API, good performance, easy real-time updates |
| PDF.js | PDF parsing | Mozilla-maintained, runs fully client-side |
| PapaParse | CSV parsing | Fast, robust, handles malformed CSVs gracefully |
| jsPDF + html2canvas | PDF export | Client-side PDF generation |
| localForage | localStorage wrapper | Handles storage limits, async API, IndexedDB fallback |
| canvas-confetti | Celebration effects | Lightweight, performant, no dependencies |

---

*End of PRD v2.0*
