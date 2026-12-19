/**
 * Fixed benchmark scoring for the AI trainer.
 *
 * Tournament fitness is relative to the current generation's opponents, so it
 * cannot be compared across generations. This module plays candidate weights
 * against a fixed benchmark opponent (the shipped evaluation weights) over a
 * fixed, generation-independent seed and both colours. The resulting score is
 * wins minus losses over those fixed games, matching the tournament's +1/-1/0
 * convention, and is directly comparable across generations.
 *
 * The benchmark reuses the existing match simulation and never changes the
 * tournament's fitness, selection, crossover or mutation.
 */

import type { EvalWeights } from "../../src/ai.ts";
import { AI_CONFIG } from "../../src/config.ts";
import { emptyStats, mulberry32, seedFromParts } from "./ga.ts";
import type { FitnessStats } from "./ga.ts";
import { playMatch } from "./match.ts";
import type { AdjudicationMode, MatchResult } from "./match.ts";
import type { MatchRequest } from "./pool.ts";

/** The benchmark opponent is always the shipped evaluation configuration. */
export const BENCHMARK_OPPONENT_WEIGHTS: EvalWeights = AI_CONFIG.weights;

export interface BenchmarkConfig {
  /** Run seed; combined with fixed parts to derive generation-independent game seeds. */
  seed: string;
  depth: number;
  temperature: number;
  maxMoves: number;
  adjudicate: AdjudicationMode;
}

export interface BenchmarkEvaluation {
  /** Wins minus losses across the fixed benchmark games. */
  score: number;
  stats: FitnessStats;
}

export type BenchmarkMatchRunner = (request: MatchRequest) => Promise<MatchResult>;

interface BenchmarkSide {
  candidateBottom: boolean;
  tag: string;
}

const BENCHMARK_SIDES: readonly BenchmarkSide[] = [
  { candidateBottom: true, tag: "candidate-bottom" },
  { candidateBottom: false, tag: "candidate-top" },
];

/** Fixed benchmark requests for one candidate: one game per colour. */
export function benchmarkRequests(
  candidateWeights: EvalWeights,
  config: BenchmarkConfig,
): MatchRequest[] {
  return BENCHMARK_SIDES.map((side) => ({
    topWeights: side.candidateBottom ? BENCHMARK_OPPONENT_WEIGHTS : candidateWeights,
    bottomWeights: side.candidateBottom ? candidateWeights : BENCHMARK_OPPONENT_WEIGHTS,
    seed: seedFromParts(config.seed, "benchmark", side.tag),
    depth: config.depth,
    temperature: config.temperature,
    maxMoves: config.maxMoves,
    adjudicate: config.adjudicate,
  }));
}

/** Evaluate a candidate's fixed benchmark score using the supplied match runner. */
export async function evaluateBenchmark(
  candidateWeights: EvalWeights,
  config: BenchmarkConfig,
  runMatch: BenchmarkMatchRunner,
): Promise<BenchmarkEvaluation> {
  const requests = benchmarkRequests(candidateWeights, config);
  const results = await Promise.all(requests.map((request) => runMatch(request)));
  const stats = emptyStats();
  for (let index = 0; index < results.length; index += 1) {
    const result = results[index];
    const side = BENCHMARK_SIDES[index];
    if (!result || !side) continue;
    stats.games += 1;
    if (result.winner === null) {
      stats.draws += 1;
      continue;
    }
    const candidateWon = side.candidateBottom
      ? result.winner === "bottom"
      : result.winner === "top";
    if (candidateWon) {
      stats.wins += 1;
      stats.fitness += 1;
    } else {
      stats.losses += 1;
      stats.fitness -= 1;
    }
  }
  return { score: stats.fitness, stats };
}

/** In-process runner using the existing playMatch; useful for tests and tooling. */
export function inProcessBenchmarkRunner(): BenchmarkMatchRunner {
  return async (request) =>
    playMatch({
      topWeights: request.topWeights,
      bottomWeights: request.bottomWeights,
      rng: mulberry32(request.seed),
      depth: request.depth,
      temperature: request.temperature,
      maxMoves: request.maxMoves,
      adjudicate: request.adjudicate,
    });
}
