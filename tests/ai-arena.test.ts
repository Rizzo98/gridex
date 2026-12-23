import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { AI_CONFIG, CONFIG } from "../src/config.ts";
import { ArenaRun, resolveRunSettings } from "../dev/ai-arena/arena.ts";
import { buildGameConfig, defaultRunSettings, tunableGameConfig } from "../dev/ai-arena/defaults.ts";
import { playArenaMatch } from "../dev/ai-arena/match.ts";
import { ArenaWorkerPool } from "../dev/ai-arena/pool.ts";
import { seedFromParts } from "../dev/ai-arena/random.ts";
import { builtinRoster, loadRoster } from "../dev/ai-arena/roster.ts";
import { BOARD_FIELDS, RULE_FIELDS, WEIGHT_FIELDS } from "../dev/ai-arena/schema.ts";
import { ArenaStatsAccumulator } from "../dev/ai-arena/stats.ts";
import type {
  ArenaMatchRequest,
  ArenaMatchResult,
  ArenaRunSettings,
  ParticipantId,
  TurnRecord,
} from "../dev/ai-arena/types.ts";
import { parseRunSettings } from "../dev/ai-arena/validation.ts";

function cheapSettings(): ArenaRunSettings {
  const settings = defaultRunSettings(1);
  settings.matches = 2;
  settings.workers = 1;
  settings.maxMoves = 30;
  settings.seed = "arena-test";
  for (const participant of ["A", "B"] as const) {
    settings.participants[participant].maxDepth = 1;
    settings.participants[participant].timeBudgetMs = 0;
    settings.participants[participant].temperature = 0;
  }
  return settings;
}

function aiOf(settings: ArenaRunSettings, participant: ParticipantId) {
  const ai = settings.participants[participant];
  return {
    maxDepth: ai.maxDepth,
    timeBudgetMs: ai.timeBudgetMs,
    temperature: ai.temperature,
    weights: ai.weights,
  };
}

function matchRequest(
  settings: ArenaRunSettings,
  seed: number,
  topParticipant: ParticipantId = "A",
  index = 0,
): ArenaMatchRequest {
  const bottomParticipant: ParticipantId = topParticipant === "A" ? "B" : "A";
  return {
    index,
    seed,
    topParticipant,
    bottomParticipant,
    topAi: aiOf(settings, topParticipant),
    bottomAi: aiOf(settings, bottomParticipant),
    game: buildGameConfig(settings.game),
    maxMoves: settings.maxMoves,
    adjudicate: settings.adjudicate,
  };
}

function outcome(result: ArenaMatchResult) {
  return {
    index: result.index,
    seed: result.seed,
    topParticipant: result.topParticipant,
    bottomParticipant: result.bottomParticipant,
    winner: result.winner,
    winnerParticipant: result.winnerParticipant,
    termination: result.termination,
    plies: result.plies,
    rounds: result.rounds,
    scores: result.scores,
    material: result.material,
    turns: result.turns.map((turn) => ({
      participant: turn.participant,
      side: turn.side,
      round: turn.round,
      plies: turn.plies,
      actions: turn.actions,
      completed: turn.completed,
    })),
  };
}

function turn(
  participant: ParticipantId,
  side: "top" | "bottom",
  round: number,
  plies: number,
  wallMs: number,
  thinkMs: number,
  completed = true,
): TurnRecord {
  return {
    participant,
    side,
    round,
    plies,
    actions: Math.max(0, plies - 1),
    thinkMs,
    wallMs,
    completed,
  };
}

function syntheticResult(partial: Partial<ArenaMatchResult>): ArenaMatchResult {
  return {
    index: 0,
    seed: 1,
    topParticipant: "A",
    bottomParticipant: "B",
    winner: null,
    winnerParticipant: null,
    termination: "cap-draw",
    plies: 0,
    rounds: 1,
    scores: { top: 0, bottom: 0 },
    material: {
      top: { pawns: 4, charges: 8 },
      bottom: { pawns: 4, charges: 8 },
    },
    turns: [],
    durationMs: 0,
    thinkMs: 0,
    ...partial,
  };
}

test("defaults come from CONFIG and AI_CONFIG and cover every simulation parameter", () => {
  const settings = defaultRunSettings(3);
  assert.equal(settings.matches, 10);
  assert.equal(settings.workers, 3);
  assert.equal(settings.maxMoves, 100);
  assert.equal(settings.adjudicate, "material");
  assert.equal(settings.swapSides, true);
  assert.equal(settings.seed, null);
  assert.deepEqual(settings.game, tunableGameConfig(CONFIG));
  assert.deepEqual(buildGameConfig(settings.game), CONFIG);

  const expectedBudget = Number.isFinite(AI_CONFIG.timeBudgetMs) ? AI_CONFIG.timeBudgetMs : null;
  const expectedTemperature = Number.isFinite(AI_CONFIG.temperature) ? AI_CONFIG.temperature : null;
  for (const participant of ["A", "B"] as const) {
    const ai = settings.participants[participant];
    assert.equal(ai.name, AI_CONFIG.label);
    assert.equal(ai.preset, "computer");
    assert.equal(ai.maxDepth, AI_CONFIG.maxDepth);
    assert.equal(ai.timeBudgetMs, expectedBudget);
    assert.equal(ai.temperature, expectedTemperature);
    assert.deepEqual(ai.weights, AI_CONFIG.weights);
  }

  assert.deepEqual(
    BOARD_FIELDS.map((field) => field.path),
    ["startingPlayer", "boardSize", "zones.size", "zones.killBonusCap", "zones.winScore"],
  );
  const actualRulePaths: string[] = [];
  for (const [key, value] of Object.entries(CONFIG.rules)) {
    if (typeof value === "number") {
      actualRulePaths.push(key);
    } else {
      for (const [subKey, subValue] of Object.entries(value)) {
        if (typeof subValue === "number") actualRulePaths.push(`${key}.${subKey}`);
      }
    }
  }
  assert.deepEqual(
    RULE_FIELDS.map((field) => field.path).sort(),
    actualRulePaths.sort(),
  );
  assert.deepEqual(
    WEIGHT_FIELDS.map((field) => field.key),
    Object.keys(AI_CONFIG.weights),
  );

  assert.deepEqual(parseRunSettings(settings), settings);
});

test("run validation rejects impossible configs", () => {
  const base = defaultRunSettings(1);

  assert.throws(
    () => parseRunSettings({ ...base, matches: 0 }),
    /settings\.matches must be an integer/,
  );

  const board = structuredClone(base);
  board.game.boardSize = 8;
  assert.throws(
    () => parseRunSettings(board),
    /settings\.game\.zones\.values must have 4 rows/,
  );

  const weights = structuredClone(base);
  weights.participants.A.weights.charge = Number.NaN;
  assert.throws(
    () => parseRunSettings(weights),
    /settings\.participants\.A\.weights\.charge must be a finite number/,
  );

  const overlap = structuredClone(base);
  const firstTopPawn = overlap.game.players.top.pawns[0];
  assert.ok(firstTopPawn);
  overlap.game.players.bottom.pawns[0] = { ...firstTopPawn };
  assert.throws(
    () => parseRunSettings(overlap),
    /must not share the starting cell/,
  );

  const zones = structuredClone(base);
  zones.game.zones.size = 0;
  assert.throws(() => parseRunSettings(zones), /settings\.game\.zones\.size/);
});

test("the built-in roster contains the shipped AI and cheap baselines", () => {
  const roster = builtinRoster();
  assert.deepEqual(
    roster.map((profile) => profile.id),
    ["computer", "quick", "greedy", "random"],
  );
  const computer = roster.find((profile) => profile.id === "computer");
  assert.ok(computer);
  assert.equal(computer.maxDepth, AI_CONFIG.maxDepth);
  assert.deepEqual(computer.weights, AI_CONFIG.weights);
  const random = roster.find((profile) => profile.id === "random");
  assert.ok(random);
  assert.equal(random.temperature, null);
});

test("trained AIs are discovered from compatible training run output", async () => {
  const root = await mkdtemp(join(tmpdir(), "wargame-arena-"));
  try {
    const runId = "2026-01-02T03-04-05-000Z-aaaa";
    const runDir = join(root, runId);
    await mkdir(runDir);
    const bestWeights = { ...AI_CONFIG.weights, charge: AI_CONFIG.weights.charge + 1 };
    const hallWeights = { ...AI_CONFIG.weights, pawn: AI_CONFIG.weights.pawn + 2 };
    await writeFile(
      join(runDir, "config.json"),
      JSON.stringify({
        runId,
        config: { depth: 3, temperature: 0.5, maxMoves: 50 },
      }),
    );
    await writeFile(
      join(runDir, "best.json"),
      JSON.stringify({
        runId,
        generation: 4,
        benchmarkScore: 6,
        weights: bestWeights,
        config: { depth: 3, temperature: 0.5 },
      }),
    );
    await writeFile(
      join(runDir, "hall-of-fame.json"),
      JSON.stringify({
        runId,
        performance: [
          { individual: { generation: 2, weights: hallWeights }, benchmarkScore: 4 },
        ],
        diversity: [
          { individual: { generation: 2, weights: hallWeights }, benchmarkScore: 4 },
        ],
      }),
    );

    const oldRun = join(root, "1900-01-01-old-run");
    await mkdir(oldRun);
    await writeFile(
      join(oldRun, "best.json"),
      JSON.stringify({
        runId: "old",
        generation: 1,
        weights: { charge: 1, pawn: 1, advancement: 1, centerColumn: 1 },
      }),
    );

    const roster = await loadRoster(root);
    const builtinCount = builtinRoster().length;
    assert.equal(roster.length, builtinCount + 2);

    const best = roster.find((profile) => profile.id === `trained:${runId}:best`);
    assert.ok(best);
    assert.equal(best.source, "trained");
    assert.equal(best.maxDepth, 3);
    assert.equal(best.temperature, 0.5);
    assert.deepEqual(best.weights, bestWeights);

    const performance = roster.find(
      (profile) => profile.id === `trained:${runId}:performance:1`,
    );
    assert.ok(performance);
    assert.deepEqual(performance.weights, hallWeights);
    assert.equal(
      roster.filter((profile) => profile.id.startsWith(`trained:${runId}:diversity`)).length,
      0,
    );
    assert.equal(roster.some((profile) => profile.runId === "old"), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a match is deterministic and its turn records reconcile with plies", () => {
  const settings = cheapSettings();
  const seed = seedFromParts("arena-test", "match", 0);
  const request = matchRequest(settings, seed);
  const first = playArenaMatch(request);
  const second = playArenaMatch(request);
  assert.deepEqual(outcome(first), outcome(second));
  assert.equal(
    first.turns.reduce((total, entry) => total + entry.plies, 0),
    first.plies,
  );
  for (const entry of first.turns) {
    assert.equal(entry.participant, entry.side === "top" ? "A" : "B");
    assert.ok(entry.plies > 0);
  }
  assert.equal(
    first.winnerParticipant,
    first.winner === null ? null : first.winner === "top" ? "A" : "B",
  );
});

test("the match cap adjudicates a game and keeps the final partial turn", () => {
  const settings = cheapSettings();
  const request = matchRequest(settings, seedFromParts("arena-test", "cap"));
  request.maxMoves = 5;
  const result = playArenaMatch(request);
  assert.equal(result.plies, 5);
  assert.ok(result.termination === "adjudicated" || result.termination === "cap-draw");
  assert.equal(
    result.turns.reduce((total, entry) => total + entry.plies, 0),
    5,
  );
  assert.equal(result.turns.at(-1)?.completed, false);
});

test("worker threads reproduce in-process match outcomes", async () => {
  const settings = cheapSettings();
  const requests = [0, 1].map((index) =>
    matchRequest(settings, seedFromParts("worker-test", index), "A", index),
  );
  const direct = requests.map((request) => playArenaMatch(request));
  const pool = new ArenaWorkerPool(2);
  try {
    const workers = await Promise.all(requests.map((request) => pool.run(request)));
    for (let index = 0; index < requests.length; index += 1) {
      const expected = direct[index];
      const actual = workers[index];
      assert.ok(expected);
      assert.ok(actual);
      assert.deepEqual(outcome(actual), outcome(expected));
    }
  } finally {
    await pool.close();
  }
});

test("stats aggregate win, side, gap and turn distributions", () => {
  const stats = new ArenaStatsAccumulator({ A: "Alpha", B: "Beta" });
  stats.add(
    syntheticResult({
      index: 0,
      winner: "top",
      winnerParticipant: "A",
      termination: "score",
      plies: 4,
      scores: { top: 5, bottom: 2 },
      durationMs: 1000,
      thinkMs: 140,
      turns: [
        turn("A", "top", 1, 2, 100, 80),
        turn("B", "bottom", 1, 2, 80, 60),
      ],
    }),
  );
  stats.add(
    syntheticResult({
      index: 1,
      topParticipant: "B",
      bottomParticipant: "A",
      winner: "bottom",
      winnerParticipant: "A",
      termination: "elimination",
      plies: 6,
      scores: { top: 1, bottom: 4 },
      durationMs: 2000,
      thinkMs: 250,
      turns: [
        turn("B", "top", 1, 3, 150, 100),
        turn("A", "bottom", 1, 3, 200, 150, false),
      ],
    }),
  );
  stats.add(
    syntheticResult({
      index: 2,
      winner: null,
      winnerParticipant: null,
      termination: "engine-draw",
      plies: 2,
      scores: { top: 2, bottom: 2 },
      durationMs: 500,
      thinkMs: 50,
      turns: [
        turn("A", "top", 1, 1, 40, 30),
        turn("B", "bottom", 1, 1, 40, 20),
      ],
    }),
  );

  const snapshot = stats.snapshot();
  assert.equal(snapshot.matches, 3);
  assert.deepEqual(snapshot.wins, { A: 2, B: 0, draws: 1 });
  assert.deepEqual(snapshot.sides, { top: 1, bottom: 1, draws: 1 });
  assert.equal(snapshot.winRates.A, 2 / 3);
  assert.equal(snapshot.winRates.draw, 1 / 3);

  const a = snapshot.participants.find((entry) => entry.participant === "A");
  const b = snapshot.participants.find((entry) => entry.participant === "B");
  assert.ok(a);
  assert.ok(b);
  assert.deepEqual(
    { games: a.games, wins: a.wins, losses: a.losses, draws: a.draws },
    { games: 3, wins: 2, losses: 0, draws: 1 },
  );
  assert.equal(a.averageScore, 11 / 3);
  assert.equal(b.averageScore, 5 / 3);

  assert.equal(snapshot.scores.averageAbsoluteGap, 2);
  assert.equal(snapshot.scores.medianAbsoluteGap, 3);
  assert.equal(snapshot.scores.maxAbsoluteGap, 3);
  assert.deepEqual(
    snapshot.pointGaps.map((bin) => [bin.label, bin.count]),
    [
      ["0", 1],
      ["1–2", 0],
      ["3–5", 2],
      ["6–10", 0],
      ["11–15", 0],
      ["16–20", 0],
      ["21–30", 0],
      ["31+", 0],
    ],
  );

  assert.equal(snapshot.matchLength.average, 4);
  assert.equal(snapshot.matchLength.median, 4);
  assert.equal(snapshot.matchLength.min, 2);
  assert.equal(snapshot.matchLength.max, 6);
  assert.equal(
    snapshot.matchLength.histogram.find((bin) => bin.label === "0–19")?.count,
    3,
  );

  assert.equal(snapshot.turns.total, 6);
  assert.equal(snapshot.turns.averagePerMatch, 2);
  assert.equal(snapshot.turns.averagePlies, 2);
  assert.deepEqual(
    snapshot.turns.pliesHistogram.map((bin) => [bin.label, bin.count]),
    [
      ["1", 2],
      ["2", 2],
      ["3", 2],
      ["4", 0],
      ["5", 0],
      ["6–8", 0],
      ["9–12", 0],
      ["13+", 0],
    ],
  );
  assert.equal(
    snapshot.turns.timeHistogram.find((bin) => bin.label === "<50 ms")?.count,
    2,
  );
  assert.equal(
    snapshot.turns.timeHistogram.find((bin) => bin.label === "100–249 ms")?.count,
    3,
  );
  assert.equal(
    snapshot.terminations.find((entry) => entry.termination === "score")?.count,
    1,
  );
  assert.equal(snapshot.time.averageMatchDurationMs, 3500 / 3);
});

test("ArenaRun completes a schedule and alternates sides", async () => {
  const settings = cheapSettings();
  settings.matches = 2;
  settings.workers = 2;
  settings.seed = "arena-run";
  const run = new ArenaRun({ settings: resolveRunSettings(settings), runId: "test-run" });
  try {
    run.start();
    await run.waitForCompletion();
    const snapshot = run.snapshot();
    assert.equal(snapshot.status, "complete");
    assert.equal(snapshot.completed, 2);
    assert.equal(snapshot.total, 2);
    assert.equal(snapshot.stats?.matches, 2);
    assert.equal(snapshot.recent.length, 2);
    assert.equal(run.allMatches().length, 2);
    assert.deepEqual(
      run
        .allMatches()
        .map((match) => match.top.participant)
        .sort(),
      ["A", "B"],
    );
  } finally {
    await run.stop();
  }
});

test("ArenaRun can be stopped mid-run", async () => {
  const settings = defaultRunSettings(1);
  settings.matches = 1;
  settings.workers = 1;
  settings.seed = "arena-stop";
  const run = new ArenaRun({ settings: resolveRunSettings(settings), runId: "test-stop" });
  run.start();
  await run.stop();
  assert.equal(run.currentStatus, "stopped");
  assert.ok(run.snapshot().completed <= 1);
});
