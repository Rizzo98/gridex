# WarGame AI arena

A local dev dashboard for running N AI-vs-AI matches with the real rules engine and search, then reading live statistics. It lets you pick the two AIs, retune every parameter that affects a simulated match, and inspect win rates, side advantage, point gaps, turn length/duration distributions and match endings.

The tool never modifies the game or its shipped configuration. Defaults come from `CONFIG` and `AI_CONFIG` in `src/config.ts`; everything is sent per run and every match uses a private copy of the configuration.

## Quick start

From the repository root, with Node 22.18+:

```bash
./dev/ai-arena/run.sh
# or
npm run arena:ai
```

The launcher starts the local dashboard and opens <http://127.0.0.1:4318/>. Stop the server with `Ctrl+C`; it stays available after a run completes so you can inspect the final charts.

Headless or custom-port usage:

```bash
node dev/ai-arena/server.ts --no-open --port 4318
node dev/ai-arena/server.ts --help
```

Server options:

```text
--host <host>       Bind address (default: 127.0.0.1)
--port <port>       Dashboard port; 0 chooses any free port (default: 4318)
--workers <n>       Default match worker threads (default: available CPU threads)
--open / --no-open  Open or do not open the default browser
```

The dashboard also has a per-run **Workers** field, so the CLI value is only the initial default.

## Selecting AIs

Both seats have a preset selector. A preset fills the name, search settings and eight evaluation weights; every field remains editable after selection, and the **Reset this AI to its preset** button restores it. The **customized** marker appears when the effective parameters differ from the selected preset. AI A occupies Top and AI B occupies Bottom; with alternating sides enabled the seats swap on every other scheduled match.

Built-in presets:

| Preset | What it is |
| --- | --- |
| `Computer` | The shipped AI: exactly `AI_CONFIG` (weights, depth, time budget and temperature). This is the default for both seats. |
| `Computer (quick)` | The same weights with half the configured depth and about a third of the time budget. |
| `Computer (greedy)` | One-ply greedy search with the shipped weights. |
| `Random moves` | Uniform sampling of legal moves (temperature ∞); weights and depth do not affect the choice. |

### Trained AIs

The roster also discovers compatible output from the genetic-training lab at `dev/ai-training/runs/<run-id>/`:

- `best.json` becomes a `Training best · <run label>` preset.
- Each `performance` and `diversity` entry in `hall-of-fame.json` becomes a separate preset (duplicates are skipped).

Only weight vectors containing all eight current `EvalWeights` fields are accepted; runs from the retired token/empower ruleset are ignored. Search depth and temperature come from the training run's config when present, and the time budget falls back to `AI_CONFIG` because the trainer records no wall-clock budget. The discovered files are read-only here and are re-read whenever the page loads the bootstrap payload; refresh the dashboard after a new training run.

## What is tunable

The form defaults to the values set in `src/config.ts`, including the shipped AI's full parameter set.

**Match**

- Number of matches
- Maximum number of engine moves per match (including `endTurn`)
- What happens at the cap: score, then material, or a draw
- Whether the two AIs alternate sides every match
- Seed (blank asks the server for a random seed)
- Worker threads used for this run

**Each AI**

- Preset, display name in results
- Search depth
- Time budget in milliseconds, or no time limit
- Softmax sampling temperature, or uniform random (temperature ∞)
- All eight evaluation weights: `charge`, `pawn`, `advancement`, `centerColumn`, `score`, `zoneControl`, `zoneCharge`, `ap`

**Game configuration**

- Starting player and board size
- Zone size, the base-value grid (sized automatically from board size and zone size), kill-bonus cap and win score
- Every turn/action rule: pawn moves, AP shifts and actions per turn; AP spawned per turn; AP stack cap; Charge/Attack/Split costs; charges per AP; attack bonus per extra AP; max pawn charges; split minimum charges
- Starting pawns for both sides, including adding and removing pawns

Player names/colours, `AI_CONFIG.moveDelayMs`, and the `theme` and `ui` sections of `GameConfig` affect only presentation; they are not simulation parameters and are kept from the shipped config unchanged. The browser form is generated from field metadata returned by `/api/bootstrap`, and the server validates every request before a run starts (board bounds, duplicate starting cells, zone-grid dimensions, numeric limits and so on).

## Match rules

Matches use `src/engine.ts` and `src/ai.ts` directly. Each side calls `chooseComputerMove` with its own weights, depth, budget and temperature. Every engine move (pawn move, AP shift, Charge, Attack, Split or `endTurn`) counts as one ply against the move cap. Automatic turn endings caused by using all turn budgets are recorded as part of the turn.

If the cap is reached without a rules winner:

- `Score, then material` awards the win to the higher board score, then to more living pawns, then to more total charges, otherwise a draw.
- `Draw` records a draw regardless of the score.

Each match gets a numeric seed derived only from the run seed and match index. Side swapping is applied by match index. These properties make outcomes and move counts reproducible for a given seed and AI configuration, independent of the worker count. Search time limits, worker scheduling and wall-clock durations are naturally machine-dependent.

The default both-seat AI uses the shipped temperature of 0, so an untouched form runs deterministic self-play and every match with the same side assignment repeats. Change a preset, a search parameter or the seed to get different play.

## Statistics

The dashboard updates from Server-Sent Events as matches finish. The statistics are recomputed from all completed matches on every update.

- **AI win rate** — wins divided by the seat's games. Draws are reported separately, and each AI has W/L/D, average score (with score difference) and average thinking time per turn.
- **Top vs Bottom** — wins and win shares for the two physical seats, plus draws. This is where side bias appears; with alternating sides each AI gets half of each seat.
- **Point gap distribution** — the absolute difference between the final Top and Bottom scores, bucketed from 0 through 31+. The summary also shows the mean, median and maximum.
- **Turn length distribution** — engine moves per player turn. A turn can contain a move, a shift, an action and an auto or explicit end; the histogram shows 1–13+ move turns.
- **Turn duration distribution** — wall-clock milliseconds per player turn, from the first search start to the last applied move, including AI thinking. It is useful for comparing AI settings, but it varies with hardware and worker contention.
- **Match outcomes** — score-target wins, eliminations, cap adjudications, cap draws, engine draws and no-move endings.
- **Match length distribution** — engine moves per match with mean, median, minimum and maximum.
- **Summary cards** — progress, win rates, side split, average point gap, average match length, average turn length and average match time.
- **Recent matches** — top/bottom AI, winner, final score, moves, turns, ending and wall-clock time.
- **Run configuration** — the resolved seed and every AI/game parameter used by the run, with the full settings JSON and a download link for all completed match summaries.

Progress also shows elapsed time and a rough ETA while a run is in flight. Stop keeps completed results, marks the run stopped, and leaves them inspectable; starting another run replaces the results.

## HTTP API

The dashboard uses these local endpoints:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/bootstrap` | Roster, config defaults, field metadata and limits |
| `GET` | `/api/state` | Current run snapshot, including stats and recent matches |
| `GET` | `/events` | Server-Sent Events stream of run snapshots |
| `GET` | `/api/results` | All completed match summaries and the run settings |
| `POST` | `/api/run` | Start a run; body is the same shape as `defaults` from `/api/bootstrap` |
| `POST` | `/api/stop` | Stop the current run and keep completed results |
| `POST` | `/api/clear` | Clear finished/stopped results (not allowed while running) |

`/api/run` returns `409` while another run is active and `400` with a path-specific message when the settings are invalid. The server binds to `127.0.0.1` by default and has no authentication; use `--host` only on a trusted network.

## Files

| File | Purpose |
| --- | --- |
| `run.sh` | Convenience launcher with `--open`. |
| `server.ts` | CLI, local HTTP server, SSE stream, API and browser launch. |
| `arena.ts` | `ArenaRun`: match scheduling, worker pool lifecycle, result aggregation and snapshots. |
| `match.ts` | One match using the real engine and AI, with per-turn timing and move counts. |
| `pool.ts`, `worker.ts` | Worker-thread pool and per-match worker entry point. |
| `types.ts`, `schema.ts` | Shared types and the field metadata sent to the dashboard. |
| `defaults.ts` | Defaults derived from `CONFIG` and `AI_CONFIG`; building a full `GameConfig`. |
| `validation.ts` | Server-side validation and normalization of run requests. |
| `roster.ts` | Built-in presets and discovery of compatible training-run AIs. |
| `stats.ts` | Incremental, order-independent statistics aggregation. |
| `dashboard.html`, `dashboard.css`, `dashboard.js` | Zero-dependency live dashboard. |

## Tests

`tests/ai-arena.test.ts` covers defaults and schema coverage, request validation, built-in and trained roster discovery, deterministic match play, cap adjudication and turn accounting, worker-thread parity, all statistics accumulators and an end-to-end small run (including stopping).

```bash
npm test
npm run typecheck
```

Results live in server memory. Use **Download results JSON** to save the completed match summaries; nothing is written into the repository.
