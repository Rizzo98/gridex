import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { AI_CONFIG } from "../src/config.ts";
import {
  BENCHMARK_OPPONENT_WEIGHTS,
  benchmarkRequests,
  evaluateBenchmark,
  inProcessBenchmarkRunner,
} from "../dev/ai-training/benchmark.ts";
import type { BenchmarkConfig } from "../dev/ai-training/benchmark.ts";
import {
  DEFAULT_HALL_OF_FAME_CONFIG,
  HallOfFame,
  cosineDistance,
  cosineSimilarity,
} from "../dev/ai-training/hall-of-fame.ts";
import type { HallOfFameIndividual } from "../dev/ai-training/hall-of-fame.ts";
import type { MatchResult } from "../dev/ai-training/match.ts";
import { TrainingRun } from "../dev/ai-training/training.ts";
import type { TrainingConfig } from "../dev/ai-training/training.ts";

interface TestCandidate extends HallOfFameIndividual {
  id: string;
  label: string;
  generation: number;
  genome: number[];
  benchmarkScore: number;
}

function makeCandidate(
  id: string,
  genome: number[],
  benchmarkScore: number,
  generation = 1,
): TestCandidate {
  return {
    id,
    label: id.toUpperCase(),
    generation,
    genome,
    benchmarkScore,
  };
}

function ids(entries: readonly { individual: TestCandidate }[]): string[] {
  return entries.map((entry) => entry.individual.id);
}

function assertNoDuplicateIndividuals(
  hof: HallOfFame<TestCandidate>,
): void {
  const all = [...hof.performanceArchive, ...hof.diversityArchive];
  const idSet = new Set(all.map((entry) => entry.individual.id));
  const genomeSet = new Set(all.map((entry) => entry.individual.genome.join(",")));
  assert.equal(idSet.size, all.length, "individual ids must be unique across both archives");
  assert.equal(genomeSet.size, all.length, "parameter vectors must be unique across both archives");
}

function fakeResult(winner: "top" | "bottom" | null): MatchResult {
  return {
    winner,
    termination: winner === null ? "cap-draw" : "adjudicated",
    plies: 1,
    material: { top: { pawns: 4, charges: 8 }, bottom: { pawns: 4, charges: 8 } },
    scores: { top: 0, bottom: 0 },
    durationMs: 0,
  };
}

test("Hall of Fame defaults and empty insertion", () => {
  assert.deepEqual(DEFAULT_HALL_OF_FAME_CONFIG, {
    performanceArchiveSize: 10,
    diversityArchiveSize: 20,
    similarityThreshold: 0.98,
    benchmarkScoreKey: "benchmarkScore",
  });

  const logs: string[] = [];
  const hof = new HallOfFame<TestCandidate>({ onLog: (line) => logs.push(line) });
  assert.equal(hof.size, 0);
  assert.deepEqual(hof.occupancy, {
    performance: 0,
    diversity: 0,
    performanceCapacity: 10,
    diversityCapacity: 20,
  });

  const result = hof.addCandidate(makeCandidate("c1", [1, 0, 0, 0], 3));
  assert.equal(result.performance.action, "inserted");
  assert.equal(ids(hof.performanceArchive).length, 1);
  assert.equal(hof.performanceArchive[0]?.individual.id, "c1");
  // The Performance Archive claims an individual first; it is never duplicated in Diversity.
  assert.equal(result.diversity.action, "skipped");
  assert.equal(hof.diversityArchive.length, 0);
  assert.equal(hof.size, 1);
  assert.ok(logs.some((line) => line.includes("inserted c1") && line.includes("Performance Archive")));
  assert.ok(logs.some((line) => line.includes("occupancy performance 1/10, diversity 0/20")));

  const diversityOnly = new HallOfFame<TestCandidate>({
    performanceArchiveSize: 0,
    diversityArchiveSize: 2,
  });
  const diversityResult = diversityOnly.addCandidate(makeCandidate("d1", [0, 1, 0, 0], 1));
  assert.equal(diversityResult.performance.action, "disabled");
  assert.equal(diversityResult.diversity.action, "inserted");
  assert.equal(diversityOnly.diversityArchive.length, 1);
  assert.equal(diversityOnly.diversityArchive[0]?.individual.id, "d1");
  assertNoDuplicateIndividuals(diversityOnly);
});

test("archives insert while free capacity is available", () => {
  const hof = new HallOfFame<TestCandidate>({
    performanceArchiveSize: 1,
    diversityArchiveSize: 2,
  });
  const first = hof.addCandidate(makeCandidate("a", [1, 0, 0, 0], 10));
  assert.equal(first.performance.action, "inserted");

  const second = hof.addCandidate(makeCandidate("b", [0, 1, 0, 0], 5));
  assert.equal(second.performance.action, "rejected");
  assert.equal(second.diversity.action, "inserted");
  assert.equal(hof.diversityArchive[0]?.individual.id, "b");

  const third = hof.addCandidate(makeCandidate("c", [0, 0, 1, 0], 4));
  assert.equal(third.performance.action, "rejected");
  assert.equal(third.diversity.action, "inserted");
  assert.deepEqual(ids(hof.diversityArchive), ["b", "c"]);
  assert.deepEqual(hof.occupancy, {
    performance: 1,
    diversity: 2,
    performanceCapacity: 1,
    diversityCapacity: 2,
  });
  assertNoDuplicateIndividuals(hof);
});

test("Performance Archive replaces its weakest member with a stronger candidate", () => {
  const logs: string[] = [];
  const hof = new HallOfFame<TestCandidate>({
    performanceArchiveSize: 2,
    diversityArchiveSize: 0,
    onLog: (line) => logs.push(line),
  });
  hof.addCandidate(makeCandidate("a", [1, 0, 0, 0], 10));
  hof.addCandidate(makeCandidate("b", [0, 1, 0, 0], 5));
  assert.deepEqual(ids(hof.performanceArchive), ["a", "b"]);

  const replacement = hof.addCandidate(makeCandidate("c", [0, 0, 1, 0], 7));
  assert.equal(replacement.performance.action, "replaced");
  assert.equal(replacement.performance.removed?.id, "b");
  assert.deepEqual(ids(hof.performanceArchive).sort(), ["a", "c"]);
  assert.equal(hof.occupancy.performance, 2);
  assert.ok(logs.some((line) => line.includes("replacing b") && line.includes("removed b")));
  assertNoDuplicateIndividuals(hof);
});

test("Performance Archive rejects a weaker candidate when full", () => {
  const hof = new HallOfFame<TestCandidate>({
    performanceArchiveSize: 2,
    diversityArchiveSize: 0,
  });
  hof.addCandidate(makeCandidate("a", [1, 0, 0, 0], 10));
  hof.addCandidate(makeCandidate("b", [0, 1, 0, 0], 5));

  const rejected = hof.addCandidate(makeCandidate("c", [0, 0, 1, 0], 4));
  assert.equal(rejected.performance.action, "rejected");
  assert.deepEqual(ids(hof.performanceArchive), ["a", "b"]);
  assert.equal(hof.performanceArchive[1]?.benchmarkScore, 5);

  const tied = hof.addCandidate(makeCandidate("d", [0, 0, 0, 1], 5));
  assert.equal(tied.performance.action, "rejected");
  assert.deepEqual(ids(hof.performanceArchive), ["a", "b"]);
});

test("Diversity Archive rejects a redundant candidate with a lower benchmark score", () => {
  const logs: string[] = [];
  const hof = new HallOfFame<TestCandidate>({
    performanceArchiveSize: 0,
    diversityArchiveSize: 3,
    similarityThreshold: 0.99,
    onLog: (line) => logs.push(line),
  });
  hof.addCandidate(makeCandidate("a", [1, 0, 0, 0], 10));
  const redundant = hof.addCandidate(makeCandidate("b", [1, 0.01, 0, 0], 5));
  assert.equal(redundant.diversity.action, "rejected");
  assert.match(redundant.diversity.reason, /redundant/);
  assert.deepEqual(ids(hof.diversityArchive), ["a"]);
  assert.ok((redundant.diversity.nearestNeighbor?.similarity ?? 0) > 0.99);
  assert.ok(logs.some((line) => line.includes("rejected b") && line.includes("redundant")));
  assert.ok(logs.some((line) => line.includes("cosine_similarity")));
});

test("Diversity Archive replaces a redundant neighbour when the candidate is stronger", () => {
  const logs: string[] = [];
  const hof = new HallOfFame<TestCandidate>({
    performanceArchiveSize: 0,
    diversityArchiveSize: 3,
    similarityThreshold: 0.99,
    onLog: (line) => logs.push(line),
  });
  hof.addCandidate(makeCandidate("a", [1, 0, 0, 0], 10));
  const replacement = hof.addCandidate(makeCandidate("b", [1, 0.01, 0, 0], 20));
  assert.equal(replacement.diversity.action, "replaced");
  assert.equal(replacement.diversity.removed?.id, "a");
  assert.deepEqual(ids(hof.diversityArchive), ["b"]);
  assert.equal(hof.diversityArchive[0]?.benchmarkScore, 20);
  assert.ok(logs.some((line) => line.includes("replacing a") && line.includes("redundant")));
  assert.ok(logs.some((line) => line.includes("occupancy performance 0/0, diversity 1/3")));
});

test("Diversity Archive replaces its most redundant member when full", () => {
  const logs: string[] = [];
  const hof = new HallOfFame<TestCandidate>({
    performanceArchiveSize: 0,
    diversityArchiveSize: 3,
    similarityThreshold: 0.95,
    onLog: (line) => logs.push(line),
  });
  hof.addCandidate(makeCandidate("a", [1, 0, 0, 0], 10));
  hof.addCandidate(makeCandidate("b", [0.6, 0.8, 0, 0], 5));
  hof.addCandidate(makeCandidate("c", [0, 0, 1, 0], 8));
  assert.deepEqual(ids(hof.diversityArchive), ["a", "b", "c"]);

  // a and b are each other's nearest neighbour; the tie breaks toward the lower score (b).
  const replacement = hof.addCandidate(makeCandidate("d", [0, 0, 0, 1], 1));
  assert.equal(replacement.diversity.action, "replaced");
  assert.equal(replacement.diversity.removed?.id, "b");
  assert.deepEqual(ids(hof.diversityArchive).sort(), ["a", "c", "d"]);
  assert.ok(
    logs.some(
      (line) =>
        line.includes("removed b") &&
        line.includes("capacity constraints") &&
        line.includes("most redundant"),
    ),
  );
  assertNoDuplicateIndividuals(hof);
});

test("identical parameter vectors are redundant and never duplicated", () => {
  const hof = new HallOfFame<TestCandidate>({
    performanceArchiveSize: 0,
    diversityArchiveSize: 2,
    similarityThreshold: 0.98,
  });
  hof.addCandidate(makeCandidate("a", [1, 1, 0, 0], 10));
  const lower = hof.addCandidate(makeCandidate("b", [1, 1, 0, 0], 5));
  assert.equal(lower.diversity.action, "rejected");
  assert.equal(lower.diversity.nearestNeighbor?.similarity, 1);
  assert.equal(lower.diversity.nearestNeighbor?.distance, 0);
  assert.deepEqual(ids(hof.diversityArchive), ["a"]);

  const higher = hof.addCandidate(makeCandidate("c", [1, 1, 0, 0], 15));
  assert.equal(higher.diversity.action, "replaced");
  assert.equal(higher.diversity.removed?.id, "a");
  assert.deepEqual(ids(hof.diversityArchive), ["c"]);
  const proportionalSimilarity = cosineSimilarity([1, 1, 0, 0], [2, 2, 0, 0]);
  assert.ok(Math.abs(proportionalSimilarity - 1) < 1e-12);
  assert.ok(Math.abs(cosineDistance([1, 1, 0, 0], [2, 2, 0, 0])) < 1e-12);
});

test("zero vectors are handled without division by zero", () => {
  assert.equal(cosineSimilarity([0, 0, 0], [0, 0, 0]), 1);
  assert.equal(cosineDistance([0, 0, 0], [0, 0, 0]), 0);
  assert.equal(cosineSimilarity([0, 0, 0], [1, 0, 0]), 0);
  assert.equal(cosineDistance([0, 0, 0], [1, 0, 0]), 1);
  assert.equal(cosineSimilarity([1, 0, 0], [0, 0, 0]), 0);
  assert.ok(Number.isFinite(cosineSimilarity([0, 0], [0, 0])));
  assert.ok(Number.isFinite(cosineDistance([0, 0], [0, 0])));

  const hof = new HallOfFame<TestCandidate>({
    performanceArchiveSize: 0,
    diversityArchiveSize: 2,
    similarityThreshold: 0.98,
  });
  const first = hof.addCandidate(makeCandidate("z1", [0, 0, 0], 1));
  assert.equal(first.diversity.action, "inserted");
  const replacement = hof.addCandidate(makeCandidate("z2", [0, 0, 0], 2));
  assert.equal(replacement.diversity.action, "replaced");
  assert.equal(replacement.diversity.nearestNeighbor?.similarity, 1);
  const orthogonal = hof.addCandidate(makeCandidate("x", [1, 0, 0], 1));
  assert.equal(orthogonal.diversity.action, "inserted");
  assert.deepEqual(ids(hof.diversityArchive).sort(), ["x", "z2"]);
  assert.ok(Number.isFinite(orthogonal.diversity.nearestNeighbor?.similarity));
});

test("archive capacity of one behaves correctly", () => {
  const performance = new HallOfFame<TestCandidate>({
    performanceArchiveSize: 1,
    diversityArchiveSize: 0,
  });
  performance.addCandidate(makeCandidate("a", [1, 0, 0], 5));
  const weaker = performance.addCandidate(makeCandidate("b", [0, 1, 0], 4));
  assert.equal(weaker.performance.action, "rejected");
  assert.deepEqual(ids(performance.performanceArchive), ["a"]);
  const stronger = performance.addCandidate(makeCandidate("c", [0, 0, 1], 6));
  assert.equal(stronger.performance.action, "replaced");
  assert.deepEqual(ids(performance.performanceArchive), ["c"]);
  assert.equal(performance.occupancy.performance, 1);

  const diversity = new HallOfFame<TestCandidate>({
    performanceArchiveSize: 0,
    diversityArchiveSize: 1,
    similarityThreshold: 0.9,
  });
  diversity.addCandidate(makeCandidate("a", [1, 0, 0], 10));
  // With one slot, a sufficiently different candidate replaces the only archived individual
  // even when its benchmark score is lower.
  const replacement = diversity.addCandidate(makeCandidate("b", [0, 1, 0], 1));
  assert.equal(replacement.diversity.action, "replaced");
  assert.equal(replacement.diversity.removed?.id, "a");
  assert.deepEqual(ids(diversity.diversityArchive), ["b"]);
  assert.equal(diversity.occupancy.diversity, 1);
  assertNoDuplicateIndividuals(diversity);
});

test("duplicate individuals and parameter vectors are prevented across both archives", () => {
  const hof = new HallOfFame<TestCandidate>({
    performanceArchiveSize: 1,
    diversityArchiveSize: 2,
  });
  const first = makeCandidate("a", [1, 0, 0], 5);
  hof.addCandidate(first);
  assert.equal(hof.performanceArchive.length, 1);
  assert.equal(hof.diversityArchive.length, 0);

  const repeated = hof.addCandidate(first);
  assert.equal(repeated.performance.action, "duplicate");
  assert.equal(repeated.diversity.action, "duplicate");
  assert.equal(hof.size, 1);

  const sameGenomeNewId = hof.addCandidate(makeCandidate("b", [1, 0, 0], 6));
  assert.equal(sameGenomeNewId.performance.action, "replaced");
  assert.equal(sameGenomeNewId.performance.removed?.id, "a");
  assert.equal(sameGenomeNewId.diversity.action, "skipped");
  assert.deepEqual(ids(hof.performanceArchive), ["b"]);
  assert.equal(hof.diversityArchive.length, 0);

  const weakerDuplicate = hof.addCandidate(makeCandidate("c", [1, 0, 0], 4));
  assert.equal(weakerDuplicate.performance.action, "rejected");
  assert.equal(weakerDuplicate.diversity.action, "skipped");
  assert.equal(hof.size, 1);

  const different = hof.addCandidate(makeCandidate("d", [0, 1, 0], 2));
  assert.equal(different.performance.action, "rejected");
  assert.equal(different.diversity.action, "inserted");
  assert.deepEqual(ids(hof.performanceArchive), ["b"]);
  assert.deepEqual(ids(hof.diversityArchive), ["d"]);
  assertNoDuplicateIndividuals(hof);
});

test("benchmark requests are fixed, color-balanced and scored from the candidate's perspective", async () => {
  const config: BenchmarkConfig = {
    seed: "bench-seed",
    depth: 1,
    temperature: 0,
    maxMoves: 1,
    adjudicate: "draw",
  };
  const candidateWeights = AI_CONFIG.weights;
  const first = benchmarkRequests(candidateWeights, config);
  const second = benchmarkRequests(candidateWeights, config);
  assert.equal(first.length, 2);
  assert.deepEqual(
    first.map((request) => request.seed),
    second.map((request) => request.seed),
  );
  assert.equal(first[0]?.bottomWeights, candidateWeights);
  assert.equal(first[0]?.topWeights, BENCHMARK_OPPONENT_WEIGHTS);
  assert.equal(first[1]?.topWeights, candidateWeights);
  assert.equal(first[1]?.bottomWeights, BENCHMARK_OPPONENT_WEIGHTS);
  assert.deepEqual(
    benchmarkRequests(candidateWeights, { ...config, seed: "other" }).map((request) => request.seed),
    benchmarkRequests(candidateWeights, { ...config, seed: "other" }).map((request) => request.seed),
  );
  assert.notDeepEqual(
    first.map((request) => request.seed),
    benchmarkRequests(candidateWeights, { ...config, seed: "other" }).map((request) => request.seed),
  );

  const outcomes: Array<"top" | "bottom" | null> = ["bottom", "top"];
  let index = 0;
  const bothWins = await evaluateBenchmark(candidateWeights, config, async () => {
    const winner = outcomes[index] ?? null;
    index += 1;
    return fakeResult(winner);
  });
  assert.equal(bothWins.score, 2);
  assert.deepEqual(bothWins.stats, { games: 2, wins: 2, losses: 0, draws: 0, fitness: 2 });

  let lossIndex = 0;
  const bothLosses = await evaluateBenchmark(candidateWeights, config, async () => {
    const candidateBottom = lossIndex === 0;
    lossIndex += 1;
    // Candidate bottom in game 1 loses to top; candidate top in game 2 loses to bottom.
    return fakeResult(candidateBottom ? "top" : "bottom");
  });
  assert.equal(bothLosses.score, -2);
  assert.equal(bothLosses.stats.losses, 2);

  const draws = await evaluateBenchmark(candidateWeights, config, async () => fakeResult(null));
  assert.equal(draws.score, 0);
  assert.equal(draws.stats.draws, 2);
  assert.equal(draws.stats.games, 2);

  const real = await evaluateBenchmark(
    AI_CONFIG.weights,
    { ...config, maxMoves: 1, temperature: 0, adjudicate: "draw" },
    inProcessBenchmarkRunner(),
  );
  assert.equal(real.stats.games, 2);
  assert.ok(Number.isFinite(real.score));
  assert.equal(real.score, real.stats.wins - real.stats.losses);
});

test("the benchmark score field is configurable", () => {
  const custom = {
    ...makeCandidate("k", [1, 0, 0], 0),
    customScore: 7,
  };
  const hof = new HallOfFame<typeof custom>({
    performanceArchiveSize: 1,
    diversityArchiveSize: 0,
    benchmarkScoreKey: "customScore",
  });
  const result = hof.addCandidate(custom);
  assert.equal(result.performance.action, "inserted");
  assert.equal(result.performance.benchmarkScore, 7);
  assert.equal(hof.performanceArchive[0]?.benchmarkScore, 7);
});

test("Hall of Fame persists across generations and is saved with the run", async () => {
  const runDir = await mkdtemp(join(tmpdir(), "wargame-hall-of-fame-"));
  const config: TrainingConfig = {
    populationSize: 4,
    replicas: 1,
    generations: 2,
    maxMoves: 1,
    workers: 2,
    depth: 1,
    temperature: 0,
    mutationRate: 0.25,
    mutationSigma: 0.25,
    crossoverRate: 0.7,
    eliteCount: 1,
    adjudicate: "draw",
    seed: "hof-test-run",
    performanceArchiveSize: 2,
    diversityArchiveSize: 3,
    similarityThreshold: 0.98,
    benchmarkScoreKey: "benchmarkScore",
  };
  const logs: string[] = [];
  try {
    const run = new TrainingRun({
      config,
      runId: "hof-test-run",
      runDir,
      onLog: (line) => logs.push(line),
    });
    await run.start();
    const snapshot = run.snapshot();
    assert.equal(snapshot.status, "complete");
    assert.equal(snapshot.generationsCompleted, 2);
    assert.equal(snapshot.config.performanceArchiveSize, 2);
    assert.equal(snapshot.config.diversityArchiveSize, 3);
    assert.equal(snapshot.config.similarityThreshold, 0.98);
    assert.equal(snapshot.config.benchmarkScoreKey, "benchmarkScore");
    assert.equal(snapshot.totals.gamesPlayed, 12, "benchmark games must not affect tournament totals");

    assert.equal(snapshot.hallOfFame.config.performanceArchiveSize, 2);
    assert.equal(snapshot.hallOfFame.config.diversityArchiveSize, 3);
    assert.equal(snapshot.hallOfFame.performance.length, 2);
    assert.ok(snapshot.hallOfFame.diversity.length > 0);
    const allArchiveIds = [
      ...snapshot.hallOfFame.performance.map((entry) => entry.individual.id),
      ...snapshot.hallOfFame.diversity.map((entry) => entry.individual.id),
    ];
    assert.equal(new Set(allArchiveIds).size, allArchiveIds.length);
    const allGenomes = [
      ...snapshot.hallOfFame.performance.map((entry) => entry.individual.genome.join(",")),
      ...snapshot.hallOfFame.diversity.map((entry) => entry.individual.genome.join(",")),
    ];
    assert.equal(new Set(allGenomes).size, allGenomes.length);
    for (const entry of [
      ...snapshot.hallOfFame.performance,
      ...snapshot.hallOfFame.diversity,
    ]) {
      assert.ok(Number.isFinite(entry.benchmarkScore));
      assert.equal(entry.individual.benchmarkScore, entry.benchmarkScore);
      assert.ok(entry.individual.generation >= 1 && entry.individual.generation <= 2);
      assert.equal(entry.individual.genome.length, 21);
    }
    assert.ok(snapshot.bestEver);
    assert.ok(Number.isFinite(snapshot.bestEver.benchmarkScore));
    assert.ok(logs.some((line) => line.startsWith("HOF:")));
    assert.ok(logs.some((line) => line.includes("Performance Archive")));

    const savedHall = JSON.parse(
      await readFile(join(runDir, "hall-of-fame.json"), "utf8"),
    ) as {
      occupancy: { performance: number; diversity: number };
      performance: Array<{ individual: { id: string } }>;
      diversity: Array<{ individual: { id: string } }>;
    };
    assert.equal(savedHall.occupancy.performance, snapshot.hallOfFame.performance.length);
    assert.equal(savedHall.occupancy.diversity, snapshot.hallOfFame.diversity.length);
    assert.deepEqual(
      savedHall.performance.map((entry) => entry.individual.id),
      snapshot.hallOfFame.performance.map((entry) => entry.individual.id),
    );
    const savedConfig = JSON.parse(await readFile(join(runDir, "config.json"), "utf8")) as {
      config: { performanceArchiveSize: number; diversityArchiveSize: number; similarityThreshold: number };
    };
    assert.equal(savedConfig.config.performanceArchiveSize, 2);
    assert.equal(savedConfig.config.diversityArchiveSize, 3);
    assert.equal(savedConfig.config.similarityThreshold, 0.98);
  } finally {
    await rm(runDir, { recursive: true, force: true });
  }
});
