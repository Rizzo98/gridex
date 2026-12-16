# WarGame — dice-pawn tactics prototype

A mobile-first, two-player prototype of the WarGame mechanic. Play **locally on one phone** with both players sharing the screen — the **bottom** player sits below the board, the **top** player above it, and the board is never rotated — or **create an online match** and send a friend a 6-character code or invite link so they can join from their own device. Each turn a player makes two manoeuvres with their dice pawns and action tokens.

Built with hand-written **HTML + CSS + TypeScript**. The site is static and deploys to GitHub Pages. Online matches use the bundled [PeerJS](https://peerjs.com/) client: the free public PeerJS Cloud broker handles discovery and signalling, and gameplay then runs browser-to-browser over a WebRTC data channel. There is no backend, account, or API key to configure.

<p align="center">
  <img src="docs/preview-home.png" width="245" alt="Home menu with Create online match, Play locally on one phone, and Join code field" />
  <img src="docs/preview-local.png" width="245" alt="Local mode on one phone: both hands and the board stay in the fixed top/bottom orientation" />
  <img src="docs/preview-online.png" width="245" alt="Online match from the host's perspective: Bottom to move, match code bar and Leave button" />
</p>
<p align="center">
  <img src="docs/preview-online-guest.png" width="245" alt="Online match from the guest's perspective: Top's rotated board with Top's hand below it" />
  <img src="docs/preview-banner.png" width="245" alt="Turn banner announcing Bottom's turn over the mobile board" />
  <img src="docs/preview-menu.png" width="245" alt="Pawn popover showing Movement and Step options" />
</p>
<p align="center">
  <img src="docs/preview-targeting.png" width="245" alt="Movement token targets highlighted in column 2" />
  <img src="docs/preview-empower.png" width="245" alt="Empower token in the right action column tints the charge numbers of bottom pawns on row 5 mint" />
  <img src="docs/preview-empower-menu.png" width="245" alt="Pawn popover showing Empowered: +2 power in combat" />
</p>

## Run it

**Option A — just open it.** Open [index.html](index.html) in a modern browser (Chrome, Safari, Firefox, Edge). The prebuilt [app.js](app.js) bundle (including PeerJS) and the embedded font make local mode work directly from `file://`, offline. Online matches need an internet connection; for reliable cross-device play, serve the page over `http(s)` (Option B or GitHub Pages).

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
| `npm run typecheck` | `tsc --noEmit` over `src` and `tests`. |
| `npm test` | Runs the engine and protocol unit tests with Node's built-in test runner and native TypeScript support. |
| `npm start` | `npm run build` then `node server.mjs`. |
| `npm run serve` | Static server on `http://127.0.0.1:4173`. |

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

These controls apply in local mode and online matches. In an online match you can only act on your own turn; the hint reads **Waiting for …** while it is the other player's move.

1. The banner announces whose turn it is and how many manoeuvres remain. The active player's hand is bright and the other hand is dimmed.
2. **Tap a pawn.** A small menu pops up above it with up to three choices: any active action token it lines up with (one in its action column and/or one in its action row) plus **Step 1 cell**. Disabled options explain why they are unavailable.
3. **Tap a token in your hand.** All empty action cells that belong to you light up; tap one to place the token active-face up.
4. **Tap a placed token.** Its menu offers **Flip** (only when consumed), **Move** (always shown) and **Invert** (always shown).
5. When a choice needs a target, valid cells/pawns light up bright yellow and a **Cancel** button appears. Tap a highlighted target to complete the manoeuvre.
6. After two manoeuvres (or earlier if no legal manoeuvre remains) the turn passes automatically. There is no End Turn button.
7. **Undo** (top-left) rolls back the last completed manoeuvre. **Restart** (top-right) asks for confirmation. The winning/losing/draw overlay also offers **Undo last manoeuvre** when there is history and **Back to menu**. In local mode the bar above the top hand shows **Local mode · pass & play** with a **Menu** button that returns to the mode picker (the current board is lost).

Visual feedback:

- Changed charge numbers turn yellow until the next manoeuvre (an empowered pawn keeps its mint number with a temporary yellow glow).
- Own pawns standing in a placed Empower token's board line show their charge numbers in mint, even outside combat. The pawn popover shows the current bonus, e.g. **Empowered: +2 power in combat**, and the placed Empower token's own menu names the line it affects (e.g. **Own pawns on row 5: +2 power in combat**). Enemy pawns in the same line are not affected.
- Enemy pawns, empty cells, action cells, tokens and counter-pieces (for Invert) all use the same bright highlight when they are valid targets.
- Combat resolves at once and shows a short battle report with raw charges, Empower bonuses, effective power and the damage each pawn takes.
- Turn changes animate a colour-coded turn banner over the board.

## Rules as implemented

### Board and ownership

- 6×6 board, coordinates `(0,0)` top-left to `(5,5)` bottom-right.
- Action cells are outside the board, corners excluded.
- **Top** owns `UP_ACTION_ROW` and `LEFT_ACTION_COLUMN`; **Bottom** owns `BOTTOM_ACTION_ROW` and `RIGHT_ACTION_COLUMN`.
- Players can only place tokens in cells they own. A token already on the board stays in its line when it moves.
- Starting pieces and hands come from [src/config.ts](src/config.ts): four 2-charge pawns each and the hand *2 Movement, 1 Charge, 1 Attack, 1 Split, 1 Empower*. No tokens start on the board. **Bottom starts** (`startingPlayer` is configurable).

### Manoeuvres (1 each)

- **Step:** spend 1 charge and move a pawn to an adjacent cell (diagonals included) that has no pawn.
- **Activate a token:** use an active token in line with one of your pawns.
- **Place a hand token:** put it on an empty action cell you own, active face up.
- **Move a token:** one cell along its own action row/column into an empty action cell.
- **Flip a token:** a consumed token returns to its active face.
- **Invert two tokens:** swap the positions of two of your own placed tokens (even across an action row and an action column). Consumed/active faces travel with the tokens.

### Action tokens

Every activation requires the pawn and token to share the action-line coordinate: an **action-row** token pairs with pawns in the same **column**; an **action-column** token pairs with pawns in the same **row**.

| Token | Effect | Face |
| --- | --- | --- |
| **Movement** | The activating pawn moves along its movement line without paying a charge, but it stops at the first pawn (of either owner) in each direction: that pawn and every cell beyond it cannot be reached. | Consumed after use. |
| **Charge** | The activating pawn gains 2 charges. | Consumed after use. |
| **Attack** | The activating pawn chooses an adjacent enemy pawn (diagonals included) and fights it. | Consumed after use, even if the fight is a tie. |
| **Split** | The pawn splits into two. The original keeps the larger half (`ceil`), and the new pawn gets the smaller half (`floor`) in an adjacent free cell along the split line. Example: 5 → 3 + 2. Needs at least 2 charges and a free adjacent cell. | Consumed after use. |
| **Empower** | Passive. Own pawns on the token's board line show mint charge numbers and add 2 power whenever they fight. Multiple aligned Empower tokens stack; enemy pawns never receive the bonus. | Never activated, never consumed, no Flip option. |

Both players start with one Empower token in hand. It is still placed, moved and inverted like any other token; it simply never activates and never shows a Flip option. Its effect is positional and live: as soon as it sits in an action cell, every own pawn on the shared board line shows the mint empowered charge number, and the colour disappears when the token moves away, is inverted elsewhere, or the pawn leaves the line. The +2 is added to power in combat; the pawn's stored charge value does not change.

#### Line direction

A token's effect follows the board line it lines up with. Activation and effect therefore use the same line:

| Token location | Shared board line (pawn must match) | Movement token effect | Split token effect | Empower token effect |
| --- | --- | --- | --- | --- |
| ACTION_ROW | pawn's **column** | move along that **column** until the first pawn | new pawn spawns in an adjacent cell along that **column** | own pawns in that **column** show mint numbers and add +2 power in combat |
| ACTION_COLUMN | pawn's **row** | move along that **row** until the first pawn | new pawn spawns in an adjacent cell along that **row** | own pawns in that **row** show mint numbers and add +2 power in combat |

Examples: a Movement token in Bottom's action row at `(6,2)` can be used by a pawn at `(5,2)`, which then moves along **column 2** until the first pawn. If an enemy pawn stands at `(2,2)`, the reachable cells are `(4,2)` and `(3,2)`; `(2,2)` and `(1,2)` are blocked. The same token in the right action column at `(5,6)` lets that pawn move along **row 5**. An Empower token in that right action column at `(5,6)` gives Bottom's pawns on **row 5** mint charge numbers and +2 power in their fights. Empower uses the same shared board line.

The UI reflects this in menu descriptions, target highlights, split targets and Empower charge-number colours. For experimenting, `rules.movementTokenAxis` and `rules.splitTokenAxis` both default to `"aligned"`; setting either to `"action-cell"` reverses those two axes for that token type.

### Combat

- Only an Attack token starts a combat; target and attacker must be adjacent (diagonals included).
- `power = charges + Empower bonuses`.
- Both pawns strike simultaneously: the attacker loses **defender power** charges, and the defender loses **attacker power** charges.
- A pawn whose charges reach 0 or less is destroyed. Both can be destroyed in the same combat, in which case the last-pawn check can end the game in a draw.
- Damage is applied to raw charges, not to effective power. For example, an empowered power-2 pawn (power 4) versus a normal power-3 pawn: the defender takes 4 damage and dies, the attacker takes 3 damage and dies (it only had 2 charges), so both are destroyed.
- The Attack token is consumed and the manoeuvre spent even if both pawns survive or both are destroyed.
- Losing your last pawn loses the game immediately — including when the attacker is the one destroyed. If both players lose their last pawn simultaneously, the result is a draw.

### Turn flow, stalemates and wins

- A player with no pawns loses as soon as the action resolves; the opponent wins.
- After the second manoeuvre the turn passes. If a player still has manoeuvres left but no legal action, the turn passes automatically (with a toast).
- If the player who would receive the turn has no legal action, the engine declares a draw/stalemate. With the default setup and token economy this is practically unreachable, but custom configs (empty hands, very low charges, tiny boards) can trigger it.
- No manual pass; at most two manoeuvres; no banking.

### Other decisions worth knowing

- **Step with 1 charge:** by default a pawn needs at least 2 charges to make a regular step (the brief does not say what happens if a step reduces it to 0). Set `rules.allowLastChargeMove: true` to allow it: the pawn moves, drops to 0 and is removed; losing the last pawn this way loses the game. The UI warns in the Step menu.
- **Invert targets:** only two of the current player's own placed tokens. Allowing a swap with the opponent would break the rule that each player's tokens stay in their own action lines. `engine.ts` makes this easy to revisit if that was the intent.
- **Movement target:** any free cell on the line up to (but not including) the first pawn in each direction. The obstacle may belong to either player.
- **Charge cap:** none. The brief says a Charge token adds 2 and does not give a d6 cap, so totals such as 8 are displayed (the number font shrinks for 2+ digits).
- **Manoeuvre cost:** every listed operation costs exactly 1 manoeuvre, including flipping and inverting. Activation includes its movement/attack/split within the same manoeuvre.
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
      hand: ["movement", "movement", "charge", "attack", "split", "empower"],
    },
    bottom: { ... },
  },
  tokens: { movement, charge, empower, attack, split }, // names, descriptions, passive flags
  rules: {
    manoeuvresPerTurn, pawnMoveChargeCost, allowLastChargeMove,
    chargeTokenGain, empowerBonus, splitMinCharges,
    movementTokenAxis, splitTokenAxis,
  },
  theme: { background, onColor, surface, ..., cell, highlight, changedCharge, empoweredCharge, ... },
  ui: { turnBannerMs, toastMs, combatToastMs, historyLimit, maxBoardPx },
}
```

Key player colours are exported as `TOP_COLOR`, `BOTTOM_COLOR`, `TOP_ACTION_COLOR`, `BOTTOM_ACTION_COLOR`. Change one of these and the pawns, hand tokens, placed tokens, turn banner, action cells, glows and modal accents all follow. The UI derives active/hover/target styles from those values with `color-mix`.

The hand grid automatically uses as many equal slot columns as the largest starting hand (six with the default setup), so adding or removing starting tokens keeps both hands aligned. The board grid is generated from `boardSize`, but the CSS uses an 8-column ring; the prototype is intended for the 6×6 board.

## Project map

| Path | Purpose |
| --- | --- |
| [index.html](index.html) | Shell, accessible landmarks, overlay layers. |
| [styles.css](styles.css) | All layout and visual states. |
| [app.js](app.js) / `app.js.map` | Generated browser bundle + source map. |
| [src/config.ts](src/config.ts) | **Tunables:** colours, setup, rules, token definitions, timing. |
| [src/types.ts](src/types.ts) | Shared data types. |
| [src/engine.ts](src/engine.ts) | Pure game rules: validation, move candidates, combat, turn flow. No DOM access. |
| [src/main.ts](src/main.ts) | UI state, rendering, popovers, modals, events, and online-session glue. |
| [src/protocol.ts](src/protocol.ts) | Match codes, invite URLs, wire message types, and runtime validation. |
| [src/net.ts](src/net.ts) | PeerJS host/guest links, join handshake, heartbeats and disconnect detection. |
| [src/theme.ts](src/theme.ts) | Copies config colours/timings to CSS custom properties. |
| [src/icons.ts](src/icons.ts) | Inline SVG icon set (no external requests). |
| [tests/engine.test.ts](tests/engine.test.ts) | 45 engine tests: setup, legality, combat, blocking movement, split, axes, turn flow, auto-pass/draw and input immutability. |
| [tests/protocol.test.ts](tests/protocol.test.ts) | 13 protocol tests: codes, links, messages, snapshots and malformed input. |
| [.github/workflows/deploy.yml](.github/workflows/deploy.yml) | GitHub Actions workflow: test, build and deploy to GitHub Pages. |
| [server.mjs](server.mjs) | Tiny zero-dependency static server. |
| [assets/fonts](assets/fonts) | Space Grotesk font, embedded stylesheet, OFL licence. |
| [favicon.svg](favicon.svg) | App icon. |
| [docs](docs) | Preview screenshots referenced above. |

## Tests and browser checks

- `npm test` → **58 passing** (45 engine + 13 protocol; Node 22.23). `npm run typecheck` → clean.
- The built local UI was exercised in headless Chrome at **320×568, 360×640 and 390×844** (touch input too). Flows checked include placement, stepping, Movement/Attack/Charge/Split activations, Flip, Move, Invert, Empower bonuses on attack and defence, Empower charge-number highlighting in both token directions, the empowered-pawn popover note, moving an Empower token updating affected pawns, undo/reset modals, win/stalemate overlays, no horizontal overflow, and opening directly from `file://`. Auto-pass and draw edge cases were additionally exercised with seeded states. The page is prebuilt and the font is embedded, so local mode needs no network.
- Online flows were exercised with two headless Chrome browser contexts against the public PeerJS Cloud broker: creating a room, joining via a prefilled invite link, host and guest moves with turn hand-off, guest-requested undo and restart, unknown/full-code errors, cancelling a lobby, leave/disconnect dialogs, immediate notification on tab close/navigation, heartbeat detection when the other page's JavaScript was paused (about 21–24 s), and an idle match staying connected for 32 s. The new menu and online layouts were also checked at **320×568 and 390×844**.
- The guest's flipped view was checked at 390×844 and 320×568: board rotated 180°, Top's hand below the board, opponent hand above, HUD/online bar unrotated and no overflow. Board-cell selection, a hand-token placement and turn sync with the host were exercised from that flipped view.
- Local mode was checked after the guest flip was added: at 390×844 and 320×568 the board, hands, HUD and hand order stay unrotated; two-move turn handoff and hand-token placement work; and leaving an online guest session before starting local mode clears the flip.
- There is no automated browser-test suite in the repo; engine and protocol tests are the shipped regression suite.

## Known limits / possible next steps

- Online play depends on the public PeerJS Cloud signalling/TURN service. If it is unavailable, blocked, or a network cannot establish a direct connection, rooms may fail to connect. There is no reconnect/resume, spectating, chat, or match history.
- Online state lives only in the host's browser tab, so the host must keep the tab open. Both players see both hands. Loss detection pauses while a tab is hidden, so a player who abandons a backgrounded tab is not timed out until that tab is active again.
- Guests request undo/restart, which the host applies. Undo covers completed manoeuvres, not in-progress target selection (use Cancel for that).
- No AI, sound, or persistence across reloads; local mode remains single-device.
- Portrait-first layout. Very short landscape viewports keep everything on-screen but shrink the board considerably.
- No in-app rulebook: token menus, highlights and the [config file](src/config.ts) are the reference. Token descriptions are configured and exposed as tooltips.
- The corrected line-direction default and the last-charge rule remain switchable in the config for experimentation.

## Font licence

Space Grotesk is used under the SIL Open Font License 1.1. The licence text is in [assets/fonts/OFL.txt](assets/fonts/OFL.txt).
