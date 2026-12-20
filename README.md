# WarGame — dice-pawn tactics prototype

A mobile-first prototype of the WarGame mechanic. Play **against the computer** in single-player mode, **locally on one phone** with both players sharing the screen — the **bottom** player sits below the board, the **top** player above it, and the board is never rotated — or **create an online match** and send a friend a 6-character code or invite link so they can join from their own device. Each turn a player makes two manoeuvres with their dice pawns and action tokens. The 6×6 board is divided into nine 2×2 scoring zones; at the end of each full round, the player with the most charges in a zone earns its points, and the first to 20 points (or to wiping out the enemy pawns) wins.

Built with hand-written **HTML + CSS + TypeScript**. The site is static and deploys to GitHub Pages. Online matches use the bundled [PeerJS](https://peerjs.com/) client: the free public PeerJS Cloud broker handles discovery and signalling, and gameplay then runs browser-to-browser over a WebRTC data channel. There is no backend, account, or API key to configure.

<p align="center">
  <img src="docs/preview-home.png" width="245" alt="Home menu with Play against computer, Create online match, Play locally on one phone, and Join code field" />
  <img src="docs/preview-solo.png" width="245" alt="Single-player mode: the player (Bottom) faces the computer (Top), with the single-player bar and Menu button above the top hand" />
  <img src="docs/preview-local.png" width="245" alt="Local mode on one phone: both hands and the board stay in the fixed top/bottom orientation" />
</p>
<p align="center">
  <img src="docs/preview-online.png" width="245" alt="Online match from the host's perspective: Bottom to move, match code bar and Leave button" />
  <img src="docs/preview-online-guest.png" width="245" alt="Online match from the guest's perspective: Top's rotated board with Top's hand below it" />
  <img src="docs/preview-banner.png" width="245" alt="Turn banner announcing Bottom's turn over the mobile board" />
</p>
<p align="center">
  <img src="docs/preview-menu.png" width="245" alt="Pawn popover showing Move and action-token options" />
  <img src="docs/preview-targeting.png" width="245" alt="Action token targets highlighted on the board" />
  <img src="docs/preview-empower.png" width="245" alt="Empower token in the right action column tints the charge numbers of bottom pawns on row 5 mint" />
  <img src="docs/preview-empower-menu.png" width="245" alt="Pawn popover showing Empowered: +2 power in combat" />
</p>

## Run it

**Option A — just open it.** Open [index.html](index.html) in a modern browser (Chrome, Safari, Firefox, Edge). The prebuilt [app.js](app.js) bundle (including PeerJS) and the embedded font make single-player and local modes work directly from `file://`, offline. Online matches need an internet connection; for reliable cross-device play, serve the page over `http(s)` (Option B or GitHub Pages).

**Option B — local server.**

```bash
npm install
npm start          # builds, then serves http://127.0.0.1:4173
```

`HOST` and `PORT` can be overridden, e.g. `PORT=8080 npm run serve` (run `npm run build` first if you changed anything).

### Scripts

| Script | What it does |
| --- | --- |
| `npm run build` | Type-checks and bundles `src/main.ts` into `app.js` (plus source map). |
| `npm run watch` | Rebuilds `app.js` on changes (pair with `npm run serve`). |
| `npm run typecheck` | `tsc --noEmit` over `src`, `tests` and `dev`. |
| `npm test` | Runs the engine, protocol, computer-opponent and AI-training unit tests with Node's built-in test runner and native TypeScript support. |
| `npm start` | `npm run build` then `node server.mjs`. |
| `npm run serve` | Static server on `http://127.0.0.1:4173`. |
| `npm run train:ai` | Starts the live genetic-training lab and opens its dashboard (see below). |

> After editing [src/config.ts](src/config.ts) or other TypeScript, run `npm run build` (or keep `npm run watch` running) and refresh the page. `app.js` is generated; don't edit it by hand.
>
> `npm test` needs Node 22.18+ for native TypeScript execution (developed on Node 22.23). The built game itself is plain JS and runs anywhere modern.

## Play online

Online matches are deliberately minimal: no accounts, database, or persistent storage.

1. **Host:** Choose **Create online match**. The lobby shows a 6-character code, an invite link, and copy buttons. Keep this tab open.
2. **Guest:** Open the invite link (the code is prefilled) or choose **Join** and type the code.
3. **Play:** The host is **Bottom**, the guest is **Top**, and Bottom starts. The host's browser runs the engine; the guest sends manoeuvres and receives the resulting snapshot. Both players' hands are visible to both players. The guest's screen is flipped locally: the board is rotated 180° and Top's hand sits at the bottom, so each player plays from their own near edge. Piece numbers, token icons and hand labels stay upright.
4. **Undo and restart:** Either player can use Undo. A guest's undo/restart request is applied by the host, and **Play again** works the same way. The online bar shows the code, your side, and **Leave**.
5. **Leaving:** Leaving ends the match for both players. A normal tab close or navigation tells the other side immediately. If a player's browser or network vanishes while their tab is active, the other side sees a timeout after roughly 20–25 seconds. If a player switches tabs or apps, the other side waits without timing them out.

**Caveats:** the public PeerJS Cloud broker and its STUN/TURN service are best-effort. Match codes are not secrets; anyone with the code can take the open seat. There is no reconnect/resume, spectating, chat, or match history. Both players must be on the same deployment/config version. For anything beyond playtesting, self-host a PeerServer/TURN service and add proper authentication.

## Play locally

Choose **Play locally on one phone** on the home screen. No connection, account, or match code is needed. The shared screen keeps its fixed orientation — Top's hand and side stay at the top, Bottom's stay at the bottom, and the board is never rotated. The 180° view flip applies only to an online guest.

Undo, Restart, the win overlays and the **Menu** button work normally. Starting a local game after leaving an online match always restores the unrotated layout.

## Play against the computer

Choose **Play against computer** on the home screen. You play as **Bottom** (the red side, moving first with the default config) and the computer plays as **Top**. The visual layout matches local mode — fixed orientation, both hands visible — and the bar under the HUD reads **Single player · you are Bottom** with a **Menu** button. No connection or account is needed.

- On your turn, tap pawns, action tokens and hand tokens exactly as in local mode.
- On the computer's turn its hand is highlighted, your hand and the board are locked (a board tap shows **Computer is thinking…**), and the hint reads **Computer is thinking…**. The computer plays its two manoeuvres one at a time, with the usual turn banner, combat report and charge highlights after each move. Each computer manoeuvre is easy to follow: its source cell gets a fading dashed outline and its destination/target cell a pulsing bright ring for about a second, moved pawns and tokens slide from their old cell to the new one, and a short notice names the manoeuvre (for example **Computer used Charge on a pawn.**). The highlight clears as soon as you act, and the next computer manoeuvre waits for the highlight to finish.
- **Undo** rolls back to the start of your last turn, including the computer's reply, so the computer does not simply replay the move you undid. You can also press **Undo** while the computer is thinking: the pending move is cancelled and your turn is restored.
- **Restart**, **Play again**, **Undo last manoeuvre** on the win overlay, **Back to menu** and the single-player **Menu** confirmation work normally. A computer win shows **Computer wins**; your win shows **You win**.

### Computer opponent

The engine lives in [src/ai.ts](src/ai.ts) and is pure (no DOM access); the UI only schedules its moves.

- **Move generation** — `generateLegalMoves` uses the same candidate functions as the rules engine and UI, listing every legal manoeuvre: pawn moves, token placement, token steps, flips, inversions, and every activation/target (charge, attack targets, split cells). Search drops provably equivalent moves such as placing two identical hand tokens on the same cell, or inverting two same-type, same-face tokens; every move it returns is still legal.
- **Search** — `chooseComputerMove` runs iterative-deepening minimax with alpha-beta pruning. At the root every distinct legal manoeuvre is searched with a full window, and the resulting scores are turned into a softmax distribution using `AI_CONFIG.temperature`; the computer then randomly samples its manoeuvre from that distribution instead of always taking the best one (`temperature: 0` restores always-best play). Terminal scores prefer faster wins and slower losses; draws score 0. A transposition table, static child ordering at deeper nodes and a cheap priority ordering on the last ply keep the tree manageable. Each depth iteration is kept only when completed within the soft time budget; if even depth 1 runs out of time, a one-ply fallback scores every move and samples from those scores, so the computer always has something to play.
- **Evaluation** — `evaluateState` scores pawn charges and bodies, advancement toward the enemy back rank, central columns, scoreboard points, control of scoring zones (weighted by each zone's current value), own charges stationed in valuable zones, live Empower bonuses (per point of bonus power), token values by type in hand / active on the board / consumed, and an alignment bonus for active placed tokens. The positional and token weights are inherited from the genetic-training lab's previous best genome (trained before zones and movement-token removal) with the retired entries removed; the score and zone weights are hand-picked starting values. Run the trainer with the current ruleset and at least one full round of depth for tuned weights. The search limits and sampling temperature remain hand-picked.
- **Tuning** — all limits and weights are in `AI_CONFIG` in [src/config.ts](src/config.ts): search depth cap (`maxDepth`), soft thinking budget per move (`timeBudgetMs`, default 900 ms), pause before the computer's first move (`moveDelayMs`), root softmax temperature (`temperature`, default 0: always picks the best move, higher values are more random, `Infinity` is uniform) and the `weights` object described by `EvalWeights` in [src/ai.ts](src/ai.ts). The duration of the last-move highlight (which also spaces the computer's two manoeuvres) is `ui.computerMoveHighlightMs`, default 1200 ms. One full round is four manoeuvres, so a search needs at least depth 4 to see end-of-round scoring directly; with the default 900 ms budget the computer usually completes depth 2–3, and raising the budget or depth cap makes it stronger at the cost of a longer pause.
  The weights can be searched automatically with the genetic-training lab below.

### Genetic-training lab

[dev/ai-training](dev/ai-training/README.md) evolves all 21 evaluation weights with a genetic algorithm and streams a live dashboard. Each generation is a full round robin: every pairing of genomes plays `N` color-balanced replica matches, each match capped at 50 manoeuvres. A genome's fitness is its tournament points (+1 win, −1 loss, 0 draw). Search depth defaults to 4 manoeuvres (one full round: two turns, four manoeuvres) and cannot be set lower, so the search can see end-of-round zone scoring. Capped games are adjudicated by score first, then material (more pawns, then more charges) so the tournament still produces a selection signal; `--adjudicate draw` uses pure draws instead. Search depth and a small positive softmax temperature are held fixed across matches; the population evolves with elitism, crossover and mutation. Matches play concurrently on a worker-thread pool (`--workers`, default: available CPU threads), which keeps the dashboard responsive and uses multiple cores; each individual move search remains single-threaded.

```bash
./dev/ai-training/run.sh          # starts the server, opens the dashboard
npm run train:ai                  # same thing through npm
./dev/ai-training/run.sh --help   # every training and server option
```

The dashboard shows generations, the live tournament progress and standings, recent matches, per-generation fitness history, and the all-time best weights (copy/download). Results and full-precision best weights are written to `dev/ai-training/runs/` (git-ignored). The trainer never edits the game; see [the lab README](dev/ai-training/README.md) for the genome, fitness and tuning details.

## Deploy to GitHub Pages

The repository includes [deploy.yml](.github/workflows/deploy.yml), which installs dependencies, runs the tests, builds `app.js`, stages a static site in `dist/`, and publishes it with GitHub Pages.

1. Push the project to a GitHub repository's `main` branch. If this folder is not a git repository yet:
   ```bash
   git init -b main
   git add .
   git commit -m "Add online matches and GitHub Pages deployment"
   git remote add origin https://github.com/<your-user>/<your-repo>.git
   git push -u origin main
   ```
2. In the repository, open **Settings → Pages → Build and deployment** and set **Source** to **GitHub Actions**.
3. Push to `main` again, or run the **Deploy to GitHub Pages** workflow manually from the **Actions** tab.
4. Open `https://<your-user>.github.io/<your-repo>/`, create a match, and press **Copy invite link**. Invite links use the public Pages URL automatically.

No secrets are needed. The workflow rebuilds the bundle from `src/`; it does not require generated files to be committed, though this repo keeps them so [index.html](index.html) can also be opened directly from disk. GitHub Pages on a private repository depends on your GitHub plan; the free option is a public repository.

## How to play

These controls apply in local mode, on your own turn in single-player mode, and in online matches. In an online match you can only act on your own turn; the hint reads **Waiting for …** while it is the other player's move. In single-player mode the board is locked while the computer thinks.

1. The banner announces whose turn it is and how many manoeuvres remain. The active player's hand is bright and the other hand is dimmed.
2. **Tap a pawn.** A small menu pops up above it with up to three choices: any active action token it lines up with (one in its action column and/or one in its action row) plus **Move pawn**. Disabled options explain why they are unavailable.
3. **Tap a token in your hand.** All empty action cells that belong to you light up; tap one to place the token active-face up.
4. **Tap a placed token.** Its menu offers **Flip** (only when consumed), **Move** (always shown) and **Invert** (always shown).
5. When a choice needs a target, valid cells/pawns light up bright yellow and a **Cancel** button appears. Tap a highlighted target to complete the manoeuvre.
6. After two manoeuvres (or earlier if no legal manoeuvre remains) the turn passes automatically. There is no End Turn button.
7. **Undo** (top-left) rolls back the last completed manoeuvre. **Restart** (top-right) asks for confirmation. The winning/losing/draw overlay also offers **Undo last manoeuvre** when there is history and **Back to menu**. In local mode the bar above the top hand shows **Local mode · pass & play** with a **Menu** button that returns to the mode picker (the current board is lost).
8. The HUD shows each player's score and the current round. At the end of a full round the engine scores every zone and adjusts zone power: each scoring zone pays its value to the dominating player and loses 1, while each empty zone gains 1. The round animation visits every zone whose power changes, one at a time in board order with a very short pause between them. A scoring zone's badge pulses once per point as that player's score ticks up one by one; then its badge — or an empty zone's badge gaining its point — grows with the old value, switches to the new value at its largest, and shrinks back down with a little jiggle. Zones whose value does not change are skipped. Input is blocked until the animation finishes and the next turn banner appears; that banner is delayed until after the animation.

Visual feedback:

- Changed charge numbers turn yellow until the next manoeuvre (an empowered pawn keeps its mint number with a temporary yellow glow).
- Own pawns standing in a placed Empower token's board line show their charge numbers in mint, even outside combat. The pawn popover shows the current bonus, e.g. **Empowered: +2 power in combat**, and the placed Empower token's own menu names the line it affects (e.g. **Own pawns on row 5: +2 power in combat**). Enemy pawns in the same line are not affected.
- Enemy pawns, empty cells, action cells, tokens and counter-pieces (for Invert) all use the same bright highlight when they are valid targets.
- Combat resolves at once and shows a short battle report with raw charges, Empower bonuses, effective power and the damage each pawn takes.
- Turn changes animate a colour-coded turn banner over the board.
- Each 2×2 zone shows a single circle badge at its centre with the zone's current point value written inside it; the badge takes the colour of the player currently dominating the zone, or a neutral colour on a tie/empty zone (zero-value zones use the same opaque badge), and updates live as pawns move and after each round's zone value changes. A kill bonus pops the badge and raises its label. At the end of a round, each zone whose power changes gets a short grow, value-swap, shrink-and-jiggle animation (mint glow when it gains 1, red glow when it loses 1), run one zone at a time. Alternating zones use light and dark shades of the cell colour to distinguish the 3×3 zone layout.

## Rules as implemented

### Board and ownership

- 6×6 board, coordinates `(0,0)` top-left to `(5,5)` bottom-right.
- Action cells are outside the board, corners excluded.
- **Top** owns `UP_ACTION_ROW` and `LEFT_ACTION_COLUMN`; **Bottom** owns `BOTTOM_ACTION_ROW` and `RIGHT_ACTION_COLUMN`.
- Players can only place tokens in cells they own. A token already on the board stays in its line when it moves.
- Starting pieces and hands come from [src/config.ts](src/config.ts): four 2-charge pawns each and the hand *1 Charge, 1 Attack, 1 Split, 1 Empower*. No tokens start on the board. **Bottom starts** (`startingPlayer` is configurable).

### Manoeuvres (1 each)

- **Move a pawn:** move a pawn like a chess queen any distance along a row, column or diagonal to a free cell, without jumping another pawn (the first pawn in each direction blocks the line). Costs 1 manoeuvre and no charges, and every pawn can move regardless of its stored charges.
- **Activate a token:** use an active token in line with one of your pawns.
- **Place a hand token:** put it on an empty action cell you own, active face up.
- **Move a token:** one cell along its own action row/column into an empty action cell.
- **Flip a token:** a consumed token returns to its active face.
- **Invert two tokens:** swap the positions of two of your own placed tokens (even across an action row and an action column). Consumed/active faces travel with the tokens.

### Action tokens

Every activation requires the pawn and token to share the action-line coordinate: an **action-row** token pairs with pawns in the same **column**; an **action-column** token pairs with pawns in the same **row**.

| Token | Effect | Face |
| --- | --- | --- |
| **Charge** | The activating pawn gains 2 charges, up to the pawn cap of 6 (so 5 → 6 only gains 1). A pawn already at 6 cannot activate the Charge token. | Consumed after use. |
| **Attack** | The activating pawn chooses an adjacent enemy pawn (diagonals included) and fights it. | Consumed after use, even if the fight is a tie. |
| **Split** | The pawn splits into two. The original keeps the larger half (`ceil`), and the new pawn gets the smaller half (`floor`) in an adjacent free cell along the split line. Example: 5 → 3 + 2. Needs at least 2 charges and a free adjacent cell. | Consumed after use. |
| **Empower** | Passive. Own pawns on the token's board line show mint charge numbers and add 2 power whenever they fight. Multiple aligned Empower tokens stack; enemy pawns never receive the bonus. | Never activated, never consumed, no Flip option. |

Both players start with one Empower token in hand. It is still placed, moved and inverted like any other token; it simply never activates and never shows a Flip option. Its effect is positional and live: as soon as it sits in an action cell, every own pawn on the shared board line shows the mint empowered charge number, and the colour disappears when the token moves away, is inverted elsewhere, or the pawn leaves the line. The +2 is added to power in combat; the pawn's stored charge value does not change.

#### Line direction

A token's effect follows the board line it lines up with. Activation and effect therefore use the same line:

| Token location | Shared board line (pawn must match) | Split token effect | Empower token effect |
| --- | --- | --- | --- |
| ACTION_ROW | pawn's **column** | new pawn spawns in an adjacent cell along that **column** | own pawns in that **column** show mint numbers and add +2 power in combat |
| ACTION_COLUMN | pawn's **row** | new pawn spawns in an adjacent cell along that **row** | own pawns in that **row** show mint numbers and add +2 power in combat |

Examples: a Split token in Bottom's action row at `(6,2)` can be used by a pawn at `(2,2)`, and the new pawn spawns in an adjacent cell along **column 2**. An Empower token in the right action column at `(5,6)` gives Bottom's pawns on **row 5** mint charge numbers and +2 power in their fights. Both use the same shared board line.

The UI reflects this in menu descriptions, target highlights, split targets and Empower charge-number colours. For experimenting, `rules.splitTokenAxis` defaults to `"aligned"`; setting it to `"action-cell"` reverses those two axes.

### Combat

- Only an Attack token starts a combat; target and attacker must be adjacent (diagonals included).
- `power = charges + Empower bonuses`.
- Charges cap at 6, but Empower is added on top: with the default single Empower token (+2), a fully charged empowered pawn fights with power 8.
- Both pawns strike simultaneously: the attacker loses **defender power** charges, and the defender loses **attacker power** charges.
- A pawn whose charges reach 0 or less is destroyed. Both can be destroyed in the same combat, in which case the last-pawn check can end the game in a draw.
- Damage is applied to raw charges, not to effective power. For example, an empowered power-2 pawn (power 4) versus a normal power-3 pawn: the defender takes 4 damage and dies, the attacker takes 3 damage and dies (it only had 2 charges), so both are destroyed.
- The Attack token is consumed and the manoeuvre spent even if both pawns survive or both are destroyed.
- Losing your last pawn loses the game immediately — including when the attacker is the one destroyed. If both players lose their last pawn simultaneously, the result is a draw.
- **Kill bonus:** every pawn destroyed in combat raises the value of the zone containing that pawn's cell by 1, up to the configured cap of +5 above the zone's base value (configurable with `zones.killBonusCap`). The bonus is persistent for the whole game. If both pawns are destroyed in the same zone, the zone gains +2; if they fall in different zones, each zone gains +1 in its own right. Kill bonuses are added on top of the zone's current value, which also changes at end-of-round scoring (see below).

### Zones, rounds and scoring

- The 6×6 board is divided into nine 2×2 zones in a 3×3 layout. Base zone values are configured in `CONFIG.zones.values` (top row 0, middle row 2 / 3 / 2, bottom row 0 by default). Change the top/bottom rows to 1 in the config to make every zone worth points.
- A **round** is one turn for each player: the starting player plays a full turn, then the other player plays a full turn, and scoring happens after both have played. The round counter starts at 1 and increases after each scoring.
- Each zone's current value starts at its configured base value and changes persistently at the end of every round:
  - **Scored zone:** when a player is awarded the zone's points, the zone's value drops by 1 for future rounds. A zone worth 0 awards no points and does not drop below 0.
  - **Empty zone:** a zone containing no pawns at all (of either player) gains 1 value at the end of the round, even if its base value was 0.
  - **Occupied tie:** a zone with pawns in it that awards no points because both players have equal charge sums keeps the same value.
- At scoring, each zone's charge sum is computed for both players from their pawns inside the zone. The player with the strictly higher sum gains the zone's current value (base value + kill bonus + round value adjustments). A tie — including an empty zone, or two sides with equal charge sums — awards no points. Scoring pays out the zone's value before that zone's value drops by 1 for the next round.
- A player wins by **reaching the win score** (`CONFIG.zones.winScore`, default 20) at end-of-round scoring. If both players reach it in the same scoring, the higher score wins; if their scores are equal, the game is a draw. Immediate elimination (no enemy pawns) still wins at once, before any scoring. Score changes and zone awards are engine state/events, so undo, online sync and the AI search all see the same rules.

### Turn flow, stalemates and wins

- A player with no pawns loses as soon as the action resolves; the opponent wins.
- A player reaching the configured win score at end-of-round scoring wins after that round's scoring.
- After the second manoeuvre the turn passes. If a player still has manoeuvres left but no legal action, the turn passes automatically (with a toast).
- If the player who would receive the turn has no legal action, the engine declares a draw/stalemate. With free queen-like pawn moves and the default 6×6 board this is practically unreachable, but custom configs (empty hands, tiny full boards) can trigger it.
- No manual pass; at most two manoeuvres; no banking.

### Other decisions worth knowing

- **Invert targets:** only two of the current player's own placed tokens. Allowing a swap with the opponent would break the rule that each player's tokens stay in their own action lines. `engine.ts` makes this easy to revisit if that was the intent.
- **Pawn freedom:** every pawn moves like a chess queen in all eight directions for one manoeuvre and no charge cost. It can slide any distance along a row, column or diagonal, but cannot land on another pawn or jump over one. Movement action tokens were removed; this free queen-like movement replaces them.
- **Charge cap:** a pawn's own charges never exceed 6 (`rules.maxPawnCharges`). Charge gains clamp to the cap (5 → 6 gains 1), and a pawn already at 6 cannot activate a Charge token: the pawn menu shows the option disabled as **Already at max (6 charges)**, and the engine rejects the activation without consuming the token. Starting pawns above the cap in a custom config are clamped when the game is created. Combat power can still reach 8 because Empower's +2 is added to the capped charges rather than stored in them.
- **Manoeuvre cost:** every listed operation costs exactly 1 manoeuvre, including flipping and inverting. Activation includes its attack/split within the same manoeuvre.
- **Auto-end turn:** the last manoeuvre's charge highlights and combat toast remain readable while the next turn begins; the next successful manoeuvre clears old charge highlights.

## Configuration

Everything intended for tuning lives in [src/config.ts](src/config.ts). The stylesheet reads runtime CSS custom properties, so no colour literals need to be edited in CSS.

```ts
CONFIG = {
  startingPlayer: "bottom",
  boardSize: 6,
  players: {
    top: {
      label, color, strongColor, deepColor, lightColor,
      actionColor, actionInk,
      pawns: [{ row, col, charges }, ...],
      hand: ["charge", "attack", "split", "empower"],
    },
    bottom: { ... },
  },
  tokens: { charge, empower, attack, split }, // names, descriptions, passive flags
  rules: {
    manoeuvresPerTurn, chargeTokenGain, maxPawnCharges,
    empowerBonus, splitMinCharges, splitTokenAxis,
  },
  zones: {
    size: 2,
    values: [[0, 0, 0], [2, 3, 2], [0, 0, 0]],
    killBonusCap: 5,
    winScore: 20,
  },
  theme: { background, onColor, surface, ..., cell, highlight, changedCharge, empoweredCharge, ... },
  ui: {
    turnBannerMs, computerMoveHighlightMs, toastMs, combatToastMs, historyLimit, maxBoardPx,
    scoringStartDelayMs, scoringZoneDelayMs, scoringCircleDelayMs,
    scoringZoneHoldMs, scoringValueChangeMs, scoringFinishDelayMs, killBonusPopMs,
  },
}

AI_CONFIG = {
  label: "Computer",
  maxDepth, timeBudgetMs, moveDelayMs, temperature,
  weights: {
    charge, pawn, advancement, centerColumn, score, zoneControl, zoneCharge, empowerPower,
    tokenInHand, tokenActive, tokenConsumed, tokenAligned,
  },
}
```

Key player colours are exported as `TOP_COLOR`, `BOTTOM_COLOR`, `TOP_ACTION_COLOR`, `BOTTOM_ACTION_COLOR`. Change one of these and the pawns, hand tokens, placed tokens, turn banner, action cells, glows and modal accents all follow. The UI derives active/hover/target styles from those values with `color-mix`.

The hand grid automatically uses as many equal slot columns as the largest starting hand (four with the default setup), so adding or removing starting tokens keeps both hands aligned. The board grid is generated from `boardSize`, but the CSS uses an 8-column ring; the prototype is intended for the 6×6 board.

`AI_CONFIG` tunes the single-player computer opponent: its search depth cap and soft time budget, the short delay before each computer manoeuvre, the softmax temperature used for move sampling, and the position-evaluation weights (see `EvalWeights` in [src/ai.ts](src/ai.ts) for what each weight means).

## Project map

| Path | Purpose |
| --- | --- |
| [index.html](index.html) | Shell, accessible landmarks, overlay layers. |
| [styles.css](styles.css) | All layout and visual states. |
| [app.js](app.js) / `app.js.map` | Generated browser bundle + source map. |
| [src/config.ts](src/config.ts) | **Tunables:** colours, setup, rules, token definitions, timing. |
| [src/types.ts](src/types.ts) | Shared data types. |
| [src/engine.ts](src/engine.ts) | Pure game rules: validation, move candidates, combat, turn flow. No DOM access. |
| [src/ai.ts](src/ai.ts) | Computer opponent: full legal move generation, static evaluation, iterative-deepening minimax with alpha-beta pruning, transposition table, move ordering and temperature-based softmax move sampling. No DOM access. |
| [src/main.ts](src/main.ts) | UI state, rendering, popovers, modals, events, and online-session glue. |
| [src/protocol.ts](src/protocol.ts) | Match codes, invite URLs, wire message types, and runtime validation. |
| [src/net.ts](src/net.ts) | PeerJS host/guest links, join handshake, heartbeats and disconnect detection. |
| [src/theme.ts](src/theme.ts) | Copies config colours/timings to CSS custom properties. |
| [src/icons.ts](src/icons.ts) | Inline SVG icon set (no external requests). |
| [tests/engine.test.ts](tests/engine.test.ts) | 50 engine tests: setup, legality, combat, free queen-like pawn moves, split, axes, charge cap, turn flow, auto-pass/draw, zone control, end-of-round scoring, dynamic zone values, kill bonuses, score wins and input immutability. |
| [tests/protocol.test.ts](tests/protocol.test.ts) | 13 protocol tests: codes, links, messages, snapshots and malformed input. |
| [tests/ai.test.ts](tests/ai.test.ts) | 14 computer-opponent tests: move generation matches legality across random playouts, zero-sum/terminal evaluation, score and zone-control evaluation, search immutability and deterministic temperature-0 search, softmax probabilities and sampling, injected-RNG root sampling, mate-in-one, zero-budget fallback, no-move/terminal handling, self-play smoke test and charge-cap move filtering. |
| [tests/ai-training.test.ts](tests/ai-training.test.ts) | 8 AI-training tests: genome decode/round-trip, bounded deterministic mutation/crossover, pairing and color balance, +1/−1/0 fitness accounting, score/material adjudication, capped-match cap/determinism, worker-pool parity with in-process matches, and a complete mini training run with saved best weights. |
| [dev/ai-training](dev/ai-training/README.md) | Genetic-training lab: genome/tournament/evolution modules, capped self-play match runner, CLI server, live SSE dashboard and the `run.sh` launcher. |
| [.github/workflows/deploy.yml](.github/workflows/deploy.yml) | GitHub Actions workflow: test, build and deploy to GitHub Pages. |
| [server.mjs](server.mjs) | Tiny zero-dependency static server. |
| [assets/fonts](assets/fonts) | Space Grotesk font, embedded stylesheet, OFL licence. |
| [favicon.svg](favicon.svg) | App icon. |
| [docs](docs) | Preview screenshots referenced above. |

## Tests and browser checks

- `npm test` → **83 passing** (48 engine + 13 protocol + 14 computer-opponent + 8 AI-training; Node 22.23). `npm run typecheck` → clean (including `dev/**/*.ts`).
- The built local UI was exercised in headless Chrome at **320×568, 360×640 and 390×844** (touch input too). Flows checked include placement, stepping, Attack/Charge/Split activations, Flip, Move, Invert, Empower bonuses on attack and defence, Empower charge-number highlighting in both token directions, the empowered-pawn popover note, moving an Empower token updating affected pawns, undo/reset modals, win/stalemate overlays, no horizontal overflow, and opening directly from `file://`. Auto-pass and draw edge cases were additionally exercised with seeded states. The page is prebuilt and the font is embedded, so local mode needs no network.
- Online flows were exercised with two headless Chrome browser contexts against the public PeerJS Cloud broker: creating a room, joining via a prefilled invite link, host and guest moves with turn hand-off, guest-requested undo and restart, unknown/full-code errors, cancelling a lobby, leave/disconnect dialogs, immediate notification on tab close/navigation, heartbeat detection when the other page's JavaScript was paused (about 21–24 s), and an idle match staying connected for 32 s. The new menu and online layouts were also checked at **320×568 and 390×844**.
- The guest's flipped view was checked at 390×844 and 320×568: board rotated 180°, Top's hand below the board, opponent hand above, HUD/online bar unrotated and no overflow. Board-cell selection, a hand-token placement and turn sync with the host were exercised from that flipped view.
- Local mode was checked after the guest flip was added: at 390×844 and 320×568 the board, hands, HUD and hand order stay unrotated; two-move turn handoff and hand-token placement work; and leaving an online guest session before starting local mode clears the flip.
- The six-charge cap was exercised in headless Chrome in local mode: two Charge activations took a pawn 2 → 4 → 6, and with the Charge token flipped active again the pawn menu showed **Charge** disabled as **Already at max (6 charges)**; clicking that disabled option left the pawn's charges, token face and manoeuvre count unchanged, with no console errors.
- Single-player mode was exercised in headless Chrome at 390×844 and 320×568: the home menu shows all three play modes plus Join without horizontal overflow; **Play against computer** starts a Bottom-vs-Top game with the single-player bar and only the human hand interactive; two human steps pass the turn to the computer, lock board/hand input with the **Computer is thinking…** hint and notice, and the computer plays both manoeuvres and hands the turn back; Undo after the computer's turn restores the start of the human turn; Undo while the computer is thinking cancels its pending move (no move lands afterwards); Restart resets board/history; leaving to the menu works; no console errors or uncaught exceptions occurred. The same script also confirmed the computer's legal move selection repeatedly via the UI; the flow was re-run successfully after the switch to softmax move sampling.
- The genetic-training dashboard was exercised in headless Chrome at 1440×1200 and 390×844 against live 50-manoeuvre training runs. SSE pushed match-by-match updates without a reload, two 56-game generations completed, the fitness chart, standings, recent matches, generation history and the best-parameter panel rendered, and both the copy and download buttons worked. There was no horizontal overflow at either size and no console error or uncaught exception. The dashboard also kept the final state available after training completed. After matches moved to depth-4 worker threads, a live run was rechecked in headless Chrome at 1280×1000: the page loaded immediately while both workers were searching, SSE connected, the config listed the worker count, and there were no uncaught exceptions.
- There is no automated browser-test suite in the repo; engine, protocol, computer-opponent and AI-training tests are the shipped regression suite.

## Known limits / possible next steps

- Online play depends on the public PeerJS Cloud signalling/TURN service. If it is unavailable, blocked, or a network cannot establish a direct connection, rooms may fail to connect. There is no reconnect/resume, spectating, chat, or match history.
- Online state lives only in the host's browser tab, so the host must keep the tab open. Both players see both hands. Loss detection pauses while a tab is hidden, so a player who abandons a backgrounded tab is not timed out until that tab is active again.
- Guests request undo/restart, which the host applies. Undo covers completed manoeuvres, not in-progress target selection (use Cancel for that).
- The computer is a heuristic alpha-beta player with a roughly one-second thinking budget per manoeuvre; it samples from a softmax over its root move scores using `AI_CONFIG.temperature`. Its positional and token weights are inherited from the previous training run (before zones and the removal of movement tokens); the score and zone weights are hand-picked starting values, and the whole set needs a fresh training run with the zone ruleset. Because the search is time-limited its depth (and therefore move quality) can vary with device speed, and one second may not reach a full four-manoeuvre round. In single-player you always play Bottom against the Top computer.
- No sound or persistence across reloads; single-player and local mode remain single-device.
- Portrait-first layout. Very short landscape viewports keep everything on-screen but shrink the board considerably.
- No in-app rulebook: token menus, highlights and the [config file](src/config.ts) are the reference. Token descriptions are configured and exposed as tooltips.
- The corrected line-direction default (`splitTokenAxis`) remains switchable in the config for experimentation.

## Font licence

Space Grotesk is used under the SIL Open Font License 1.1. The licence text is in [assets/fonts/OFL.txt](assets/fonts/OFL.txt).
