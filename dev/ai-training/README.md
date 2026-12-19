# WarGame AI training lab

A self-contained dev tool that evolves the computer opponent's 21 evaluation weights with a genetic algorithm and streams a live HTML dashboard. The search imports the real rules engine and AI from `../../src`; it never edits the game or its shipped configuration.

## Quick start

From the repository root:

```bash
./dev/ai-training/run.sh
# or
npm run train:ai
```

This uses the repository's Node 22.18+ requirement for native TypeScript execution.

The launcher starts a local training run, opens the dashboard in the default browser (normally at <http://127.0.0.1:4317/>), and prints the same URL in the terminal. Stop the process with `Ctrl+C`. Training completion does not close the server, so the final dashboard stays available until you stop it.

The default run is 8 genomes, 2 replicas of every pairing, 20 generations, a 50-manoeuvre match cap, fixed search depth 4 (one full round: two turns of two manoeuvres, enough to see end-of-round zone scoring), and fixed softmax temperature 1. Matches run on a pool of worker threads sized to the available CPU threads by default, which keeps the dashboard responsive and uses multiple cores.

Pass any option through the script:

```bash
./dev/ai-training/run.sh --population 10 --replicas 4 --generations 0 --seed my-run
npm run train:ai -- --port 4400 --depth 4 --no-open
node dev/ai-training/server.ts --workers 6 --no-open
```

`--generations 0` runs until you stop it. `--no-open` is useful on a headless machine: open the printed URL yourself.

To run the server directly without a browser launch:

```bash
node dev/ai-training/server.ts --no-open --port 4317
node dev/ai-training/server.ts --help
```

## What is evolved

A genome is a vector of 21 positive multipliers, one for each field of `EvalWeights` in `src/ai.ts`: the nine positional weights (`charge`, `pawn`, `advancement`, `centerColumn`, `score`, `zoneControl`, `zoneCharge`, `empowerPower`, `tokenAligned`) and the in-hand / active / consumed weights for the four token types (`charge`, `attack`, `split`, `empower`). The actual weights used by search are:

```text
actual weight = default weight in AI_CONFIG.weights × multiplier
```

Multipliers are bounded to `0.01×`–`4×`. Multipliers are used instead of raw weight values because the evaluation is only meaningful up to a common scale; this keeps the search space well-scaled and avoids runaway global scale drift.

Held fixed for every match (and deliberately **not** part of the genome):

- **Search depth** — `--depth`, default 4 and enforced at a minimum of 4 plies. Because zone scoring happens after both players have played a turn (one full round = 2 turns × 2 manoeuvres = 4 manoeuvres), shallower searches cannot see the scoring consequence of their moves. Training search is not time-limited, so match outcomes depend only on genomes, seed and depth rather than machine speed; depth 4 is noticeably slower than the old depth-2 default.
- **Softmax temperature** — `--temperature`, default 1 evaluation point. Higher values flatten the root distribution and add more randomness; 0 is fully greedy. The tool does not change the game's `AI_CONFIG.temperature`.
- **Match rules** — the normal game rules and starting position.

The in-game computer uses a 900 ms soft time budget and `AI_CONFIG.maxDepth = 6`; the trainer intentionally uses a fixed depth (normally 4) so every match sees a complete round. Weights tuned at depth 4 with temperature 1 should be checked in the real UI with the same settings.

## Tournament and fitness

Each generation is one complete round-robin tournament:

- Every unordered pair of genomes plays `N` games (`--replicas`, default 2).
- Colors alternate within each pairing. With even `N` each genome is Bottom (the first player) equally often; with odd `N` the extra Bottom seat alternates between pairings.
- A match ends when a player has no pawns left (immediate elimination), reaches the configured 20-point win score at end-of-round scoring, or the rules engine declares a draw.
- Every match has a cap of **50 manoeuvres** by default (`--max-moves`). A manoeuvre is one engine action, so 50 manoeuvres is 25 turns at the default two manoeuvres per turn. Use `--max-moves 100` if you want 50 full turns.
- If the cap is reached without a winner, the default `--adjudicate material` declares the side with the higher board score the winner; if scores tie, more living pawns wins, then more total charges, otherwise a draw. Set `--adjudicate draw` to count all capped games as draws instead.

Each game is therefore worth +1 to the winner and −1 to the loser; a draw is 0:

```text
fitness(genome) = wins − losses = sum(points from all its games in the tournament)
```

The maximum possible fitness in one generation is `(population − 1) × replicas`. Because every decisive game gives one genome +1 and another −1, the population mean is always zero. Fitness is relative to `this` generation's opponents, so raw best fitness across generations is not a perfect absolute rating.

**Why adjudication is on by default:** at a 50-manoeuvre cap, competent self-play bots rarely eliminate every pawn (splitting and careful combat often keep games alive to the cap). Treating every capped game as a draw left initial tournaments almost entirely at 0-0, so the fitness landscape had no selection signal. Score-then-material adjudication supplies a meaningful winner while preserving the +1/−1 point definition. Use `--adjudicate draw` for literal draw scoring.

## Evolution

1. Generation 1 contains the default weights plus log-normal random genomes around them.
2. Genomes are ranked by fitness; ties are broken by wins, then draws.
3. The top `--elite` genomes are copied unchanged as elites.
4. Remaining slots are filled by tournament selection (`k = 3`), uniform crossover (`--crossover-rate`, default 0.8), and per-gene log-normal mutation (`--mutation-rate`, default 0.2; `--mutation-sigma`, default 0.25).
5. The new population plays the next round-robin tournament.

Mutation and crossover are performed on the multiplier genome and clamped to the `0.01×`–`4×` range.

## Hall of Fame

The trainer keeps a Hall of Fame for the whole run and updates it after every
generation. It has two independently sized sections:

- **Performance Archive** (default 10 slots) keeps the historically strongest
  individuals by a fixed benchmark score, regardless of their generation.
- **Diversity Archive** (default 20 slots) keeps parameter configurations that
  are spread apart in cosine space, regardless of benchmark strength.

An individual is stored at most once across both sections. The Performance
Archive is checked first; a candidate that is not kept there may enter the
Diversity Archive. Parameter vectors equal to an archived one are treated as
duplicates and never stored twice.

**Fixed benchmark score.** Tournament fitness is relative to the current
generation, so it cannot compare individuals across generations. After each
tournament every distinct genome plays two extra games — one as Bottom and one
as Top — against the fixed benchmark opponent (`AI_CONFIG.weights`). The game
seeds depend only on the run seed and the candidate's colour, never on the
generation. The score is wins minus losses over those games (`+1`/`−1`/`0`),
matching the tournament's point convention. Benchmark games use the same
`playMatch` code and worker pool, but they do not count in tournament games,
standings, history or fitness, and they do not change selection, crossover or
mutation.

**Performance Archive insertion.** An empty slot accepts the candidate. When
full, the candidate replaces the archived individual with the lowest benchmark
score only if its own score is strictly higher; otherwise it is rejected.

**Diversity Archive insertion.** Each candidate's cosine similarity to every
archived diversity individual is computed (`cosine_similarity(A, B)`, using the
parameter vector `genome`). If the nearest neighbour's similarity is at least
the threshold (default `0.98`, i.e. cosine distance at most `0.02`), the
candidate is redundant: it replaces that neighbour only when its benchmark
score is strictly higher and is otherwise discarded. A sufficiently different
candidate takes a free slot. When the archive is full, each archived
individual's nearest-neighbour distance inside the archive is computed and the
individual with the smallest such distance (the most redundant, ties broken by
lower benchmark score) makes room for the candidate. Zero vectors are handled
without division by zero: two zero vectors have similarity 1, while a zero
vector against a non-zero vector has similarity 0.

The archive logs each insertion, replacement, redundancy rejection, removal and
current occupancy with individual ids, generations, benchmark scores and the
candidate's nearest-neighbour cosine similarity/distance. Occupancy and entries
are exposed in the snapshot (`hallOfFame`) and saved to
`dev/ai-training/runs/<run-id>/hall-of-fame.json` after each generation.

## Dashboard

The dashboard is read-only and updates from the running trainer over Server-Sent Events (no polling):

- **Generation / current tournament / current leader / all-time best / games played** summary cards.
- **Fitness by generation** chart of each completed generation's best and median points, with the axis scaled to the maximum possible fitness.
- **Best parameters** grouped by position and token state, showing actual weights and their multipliers, plus buttons to copy the weights JSON or download the best-data JSON.
- **Current tournament** standings with rank, origin, fitness and W/L/D, updating as each game finishes.
- **Recent matches** with both players, the sides they played, result, move count, finish reason, duration and, for capped games, the final material.
- **Generation history** with best/median, elimination/cap/draw counts and generation time. Generations marked with a star set a new all-time best.
- **Run configuration** including seed, output folder and match worker count.

The header shows the live connection state, run status, run id and generation. On completion the page stays connected with the final results. The page reconnects automatically and receives a fresh snapshot if the browser is refreshed.

The dashboard is intentionally local (default bind address `127.0.0.1`) and has no write controls. Use `--host` only on networks you trust; there is no authentication.

## CLI reference

```text
Usage: ./dev/ai-training/run.sh [options]
       node dev/ai-training/server.ts [options]

  --host <host>            Bind address (default: 127.0.0.1)
  --port <port>            Dashboard port; 0 chooses any free port (default: 4317)
  --open                   Open the dashboard in the default browser
  --no-open                Do not open a browser (overrides --open)
  --population <n>         Genomes per generation (default: 8)
  --replicas <n>           Games per pairing (default: 2)
  --generations <n>        Generations to run; 0 runs forever (default: 20)
  --workers <n>            Match worker threads (default: available CPU threads)
  --depth <plies>          Fixed search depth, at least 4 = one full round (default: 4)
  --max-moves <plies>      Match cap in individual manoeuvres (default: 50)
  --temperature <points>   Fixed softmax temperature for every match (default: 1)
  --mutation-rate <0..1>   Per-gene mutation probability (default: 0.2)
  --mutation-sigma <x>     Log-space mutation step size (default: 0.25)
  --crossover-rate <0..1>  Uniform crossover probability (default: 0.8)
  --elite <n>              Genomes copied unchanged (default: 2, capped at population − 1)
  --performance-archive-size <n>  Performance Archive slots (default: 10)
  --diversity-archive-size <n>    Diversity Archive slots (default: 20)
  --similarity-threshold <x>      Cosine similarity redundancy threshold (default: 0.98)
  --benchmark-score-key <key>     Field holding the fixed benchmark score (default: benchmarkScore)
  --adjudicate <mode>      material | draw for games that reach the cap (default: material)
  --seed <text>            Reproducible random seed (default: random)
  --help, -h               Show this help
```

`run.sh` and `npm run train:ai` pass `--open`; a later `--no-open` overrides it. Unknown or invalid arguments print the help text and exit.

## Output files

Each run writes to `dev/ai-training/runs/<run-id>/` (ignored by git):

- `config.json` — the full run settings, derived tournament sizes, gene metadata and baseline weights.
- `history.json` — one record per completed generation with fitness summaries and outcome counts.
- `hall-of-fame.json` — the current Performance and Diversity Archive entries, occupancy and config.
- `best.json` — the all-time best genome, its full-precision weights, stats and config. It is updated after every generation.

The dashboard shows the run folder path; the same data is available at `GET /api/state`.

### Applying the best weights

Copy the `weights` object from `best.json` into `AI_CONFIG.weights` in `src/config.ts`, then run `npm run build`. The trainer does not edit game files automatically. For a like-for-like test, also check the game's `AI_CONFIG.temperature` and search settings; training used the fixed temperature and depth shown in the run config.

## Files

| File | Purpose |
| --- | --- |
| `run.sh` | Convenience launcher for the server with `--open`. |
| `server.ts` | CLI parsing, local HTTP server, SSE stream and browser launch. |
| `training.ts` | Training loop, round-robin scheduling, elitism/crossover/mutation, snapshots and result persistence. |
| `pool.ts`, `worker.ts` | Fixed-size worker-thread pool and the per-match worker entry point. |
| `ga.ts` | Genome fields, decoding, PRNG helpers, mutation/crossover, pairings, fitness stats and material adjudication. |
| `hall-of-fame.ts` | Performance and Diversity Archive management, cosine similarity/distance and HOF logging. |
| `benchmark.ts` | Fixed benchmark scoring of candidate weights against the shipped benchmark opponent. |
| `match.ts` | One capped AI-versus-AI match using the real engine and search. |
| `dashboard.html`, `dashboard.css`, `dashboard.js` | Zero-dependency live dashboard. |

## Performance and reproducibility

Self-play matches are distributed over a fixed pool of Node worker threads (`--workers`, default: available CPU threads). Each worker runs one complete match at a time; the main thread only schedules games, aggregates results and serves the dashboard. This keeps the dashboard responsive during long depth-4 searches and uses multiple CPU cores. Raising `--workers` beyond the number of CPU threads or beyond the number of games available in the current tournament adds no throughput. A single move's alpha-beta search is still single-threaded: parallelism is across independent games, not inside one move.

Every game is seeded from the run seed, generation, pairing and replica, so changing `--workers` does not change tournament outcomes or evolution; only completion order in the recent-matches list and wall-clock durations differ. Each generation time is shown in the dashboard and terminal. Raising population, replicas or depth, or keeping the 50-move cap, multiplies the cost; lowering depth is the easiest speed/strength trade-off.

Randomness is seeded: game sampling derives a seed from the run seed, generation, pairing and replica; evolution uses a separate derived seed per generation. The same settings and seed reproduce the same tournament and offspring on the same Node version.

`npm test` covers the trainer logic with `tests/ai-training.test.ts` (genome round-trips, mutation/crossover bounds, pairing and color balance, fitness accounting, material adjudication, capped-match behavior, worker-pool parity with in-process matches and a complete mini training run on two workers) and `tests/hall-of-fame.test.ts` (archive insertion, performance replacement/rejection, diversity redundancy/replacement, full-archive redundancy removal, identical and zero vectors, capacity one, cross-archive duplicate prevention, fixed benchmark scoring and Hall of Fame persistence across generations). `npm run typecheck` includes `dev/**/*.ts`.
