import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { AI_CONFIG, CONFIG } from "../src/config.ts";
import { createInitialState } from "../src/engine.ts";
import {
  GENE_COUNT,
  GENE_FIELDS,
  GENE_MAX,
  GENE_MIN,
  aPlaysBottom,
  applyGameResult,
  baselineGenome,
  buildPairings,
  compareFitnessStats,
  crossoverGenomes,
  decodeGenome,
  emptyStats,
  encodeWeights,
  gamesPerGeneration,
  materialWinner,
  maxFitnessForTournament,
  mulberry32,
  mutateGenome,
  pairingsPerGeneration,
  pickTournamentWinner,
  randomInitialGenome,
  summarizeMaterial,
} from "../dev/ai-training/ga.ts";
import type { FitnessStats } from "../dev/ai-training/ga.ts";
import { playMatch } from "../dev/ai-training/match.ts";
import { MatchWorkerPool } from "../dev/ai-training/pool.ts";
import { TrainingRun } from "../dev/ai-training/training.ts";
import type { TrainingConfig } from "../dev/ai-training/training.ts";

test("genome multipliers decode to EvalWeights and round-trip", () => {
  assert.equal(GENE_COUNT, 21);
  assert.equal(GENE_FIELDS.length, 21);
  assert.deepEqual(Object.keys(AI_CONFIG.weights.tokenInHand).sort(), [
    "attack",
    "charge",
    "empower",
    "split",
  ]);
  assert.ok(GENE_FIELDS.every((field) => !field.id.includes("movement")));

  const baseline = baselineGenome();
  assert.deepEqual(decodeGenome(baseline), AI_CONFIG.weights);
  assert.deepEqual(encodeWeights(AI_CONFIG.weights), baseline);

  const doubled = decodeGenome(GENE_FIELDS.map(() => 2));
  assert.equal(doubled.charge, AI_CONFIG.weights.charge * 2);
  assert.equal(doubled.tokenInHand.attack, AI_CONFIG.weights.tokenInHand.attack * 2);
  assert.equal(doubled.tokenConsumed.empower, AI_CONFIG.weights.tokenConsumed.empower * 2);
  assert.equal(doubled.score, AI_CONFIG.weights.score * 2);
  assert.equal(doubled.zoneControl, AI_CONFIG.weights.zoneControl * 2);
  assert.equal(doubled.zoneCharge, AI_CONFIG.weights.zoneCharge * 2);

  const custom = baselineGenome();
  custom[0] = 0.5;
  custom[6] = 3;
  const roundTripped = encodeWeights(decodeGenome(custom));
  assert.equal(roundTripped[0], 0.5);
  assert.ok(Math.abs((roundTripped[6] ?? 0) - 3) < 1e-12, "multiplier round-trips within floating-point tolerance");
});

test("mutation and crossover produce bounded, deterministic genomes", () => {
  const baseline = baselineGenome();
  const changed = mutateGenome(baseline, mulberry32(11), 1, 0.5);
  assert.equal(changed.length, GENE_COUNT);
  assert.ok(changed.some((value, index) => value !== baseline[index]));
  for (const value of changed) {
    assert.ok(value >= GENE_MIN && value <= GENE_MAX, `gene ${value} out of bounds`);
  }
  assert.deepEqual(mutateGenome(baseline, mulberry32(11), 1, 0.5), changed);
  assert.deepEqual(mutateGenome(baseline, mulberry32(99), 0, 5), baseline);

  const first = randomInitialGenome(mulberry32(7));
  const second = randomInitialGenome(mulberry32(8));
  assert.equal(first.length, GENE_COUNT);
  assert.ok(first.every((value) => value >= GENE_MIN && value <= GENE_MAX));
  assert.notDeepEqual(first, second);

  const child = crossoverGenomes(first, second, mulberry32(3));
  assert.equal(child.length, GENE_COUNT);
  child.forEach((value, index) => {
    assert.ok(value === first[index] || value === second[index]);
  });
  let pickIndex = 0;
  const rolls = [0.9, 0.1, 0.9];
  const winner = pickTournamentWinner(
    ["best", "middle", "worst"],
    () => rolls[pickIndex++] ?? 0,
    3,
  );
  assert.equal(winner, "best");
});

test("round-robin pairing counts and color assignment are balanced", () => {
  const pairings = buildPairings(4);
  assert.equal(pairings.length, pairingsPerGeneration(4));
  assert.equal(pairings.length, gamesPerGeneration(4, 1));
  assert.equal(gamesPerGeneration(4, 2), 12);
  assert.equal(maxFitnessForTournament(4, 2), 6);

  const keys = new Set<string>();
  const bottomCounts = new Map<number, number>();
  const topCounts = new Map<number, number>();
  for (const pairing of pairings) {
    keys.add(`${pairing.a}:${pairing.b}`);
    for (const replica of [0, 1]) {
      const aBottom = aPlaysBottom(pairing.index, replica);
      const bottom = aBottom ? pairing.a : pairing.b;
      const top = aBottom ? pairing.b : pairing.a;
      bottomCounts.set(bottom, (bottomCounts.get(bottom) ?? 0) + 1);
      topCounts.set(top, (topCounts.get(top) ?? 0) + 1);
    }
  }
  assert.equal(keys.size, 6);
  for (let genomeIndex = 0; genomeIndex < 4; genomeIndex += 1) {
    assert.equal(bottomCounts.get(genomeIndex), 3);
    assert.equal(topCounts.get(genomeIndex), 3);
  }
});

test("fitness is +1 for a win, -1 for a loss, 0 for a draw, and antisymmetric", () => {
  const a = emptyStats();
  const b = emptyStats();
  applyGameResult(a, b, "a");
  applyGameResult(a, b, "b");
  applyGameResult(a, b, "draw");
  applyGameResult(a, b, "a");
  assert.deepEqual(a, { games: 4, wins: 2, losses: 1, draws: 1, fitness: 1 });
  assert.deepEqual(b, { games: 4, wins: 1, losses: 2, draws: 1, fitness: -1 });
  assert.equal(a.fitness + b.fitness, 0);
  assert.ok(compareFitnessStats(a, b) < 0);
  assert.ok(compareFitnessStats(b, a) > 0);
  assert.equal(compareFitnessStats({ ...a }, { ...a }), 0);

  const summed: FitnessStats = emptyStats();
  summed.games = 2;
  summed.wins = 2;
  summed.fitness = 2;
  assert.ok(compareFitnessStats(summed, a) < 0);
});

test("material adjudication prefers pawns, then charges, then draws", () => {
  const initial = summarizeMaterial(createInitialState(CONFIG));
  assert.deepEqual(initial, {
    top: { pawns: 4, charges: 8 },
    bottom: { pawns: 4, charges: 8 },
  });
  assert.equal(materialWinner(initial), null);
  assert.equal(
    materialWinner({
      top: { pawns: 5, charges: 3 },
      bottom: { pawns: 4, charges: 24 },
    }),
    "top",
  );
  assert.equal(
    materialWinner({
      top: { pawns: 4, charges: 5 },
      bottom: { pawns: 4, charges: 9 },
    }),
    "bottom",
  );
  assert.equal(
    materialWinner({
      top: { pawns: 4, charges: 9 },
      bottom: { pawns: 4, charges: 9 },
    }),
    null,
  );
});

test("training matches respect the move cap and are deterministic at temperature 0", () => {
  const options = {
    topWeights: AI_CONFIG.weights,
    bottomWeights: AI_CONFIG.weights,
    depth: 1,
    temperature: 0,
    maxMoves: 1,
    adjudicate: "draw" as const,
  };
  const first = playMatch({ ...options, rng: mulberry32(1) });
  const second = playMatch({ ...options, rng: mulberry32(1) });
  assert.equal(first.plies, 1);
  assert.equal(first.winner, null);
  assert.equal(first.termination, "cap-draw");
  assert.equal(first.material.top.pawns, 4);
  assert.equal(first.material.bottom.pawns, 4);
  assert.equal(second.winner, first.winner);
  assert.equal(second.termination, first.termination);
  assert.equal(second.plies, first.plies);
  assert.deepEqual(second.material, first.material);
});

test("match worker pool reproduces direct playMatch results", async () => {
  const seed = 20_260_218;
  const options = {
    topWeights: AI_CONFIG.weights,
    bottomWeights: AI_CONFIG.weights,
    depth: 1,
    temperature: 0,
    maxMoves: 2,
    adjudicate: "material" as const,
  };
  const direct = playMatch({ ...options, rng: mulberry32(seed) });
  const pool = new MatchWorkerPool(2);
  try {
    const pooled = await pool.run({ ...options, seed });
    assert.deepEqual(
      { ...pooled, durationMs: 0 },
      { ...direct, durationMs: 0 },
      "a worker must reproduce the in-process game exactly",
    );
    assert.ok(pooled.durationMs >= 0);
  } finally {
    await pool.close();
  }
});

test("a complete mini training run evolves and saves its best weights", async () => {
  const runDir = await mkdtemp(join(tmpdir(), "wargame-ai-training-"));
  const config: TrainingConfig = {
    populationSize: 3,
    replicas: 2,
    generations: 2,
    maxMoves: 4,
    workers: 2,
    depth: 1,
    temperature: 0,
    mutationRate: 0.25,
    mutationSigma: 0.25,
    crossoverRate: 0.7,
    eliteCount: 1,
    adjudicate: "material",
    seed: "test-run",
  };
  try {
    const run = new TrainingRun({ config, runId: "test-run", runDir });
    await run.start();
    const snapshot = run.snapshot();
    assert.equal(snapshot.status, "complete");
    assert.equal(snapshot.phase, "complete");
    assert.equal(snapshot.error, null);
    assert.equal(snapshot.generation, 2);
    assert.equal(snapshot.generationsCompleted, 2);
    assert.equal(snapshot.history.length, 2);
    assert.equal(snapshot.standings.length, 3);
    assert.equal(snapshot.totals.gamesPlayed, 12);
    assert.ok(snapshot.bestEver);
    assert.equal(
      snapshot.standings.reduce((sum, individual) => sum + individual.stats.fitness, 0),
      0,
    );
    assert.ok(snapshot.history.every((record) => record.games === 6));

    const savedBest = JSON.parse(await readFile(join(runDir, "best.json"), "utf8")) as {
      weights: typeof AI_CONFIG.weights;
      fitness: number;
    };
    const savedHistory = JSON.parse(await readFile(join(runDir, "history.json"), "utf8")) as {
      generationsCompleted: number;
      history: unknown[];
    };
    assert.equal(savedBest.fitness, snapshot.bestEver.stats.fitness);
    assert.deepEqual(savedBest.weights, snapshot.bestEver.weights);
    assert.equal(savedHistory.generationsCompleted, 2);
    assert.equal(savedHistory.history.length, 2);
  } finally {
    await rm(runDir, { recursive: true, force: true });
  }
});
