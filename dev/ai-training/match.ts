import { chooseComputerMove } from "../../src/ai.ts";
import type { EvalWeights } from "../../src/ai.ts";
import { CONFIG } from "../../src/config.ts";
import { applyAction, createInitialState } from "../../src/engine.ts";
import type { PlayerId } from "../../src/types.ts";
import { materialWinner, summarizeMaterial } from "./ga.ts";
import type { MaterialSummary, Rng } from "./ga.ts";

/** How a training match ended. */
export type MatchTermination =
  | "elimination"
  | "score"
  | "adjudicated"
  | "cap-draw"
  | "engine-draw"
  | "no-moves";

export type AdjudicationMode = "material" | "draw";

export interface MatchOptions {
  topWeights: EvalWeights;
  bottomWeights: EvalWeights;
  /** Random source for the root softmax sampling. */
  rng: Rng;
  /** Fixed search depth for both sides. */
  depth: number;
  /** Fixed softmax temperature for both sides. */
  temperature: number;
  /** Maximum number of individual manoeuvres before the match is capped. */
  maxMoves: number;
  /** How to resolve a game that reaches maxMoves without a winner. */
  adjudicate: AdjudicationMode;
}

export interface MatchResult {
  /** Top or Bottom after late adjudication, or null for a draw. */
  winner: PlayerId | null;
  termination: MatchTermination;
  /** Manoeuvres actually played (at most maxMoves). */
  plies: number;
  material: MaterialSummary;
  /** Final scores at the moment the match ended or was capped. */
  scores: Record<PlayerId, number>;
  durationMs: number;
}

/**
 * Play one training match. Search depth and temperature are held fixed for both
 * players and the search is not time-limited, so the only randomness is the
 * supplied RNG driving the root softmax. Each manoeuvre counts against the
 * maxMoves cap (default 50).
 */
export function playMatch(options: MatchOptions): MatchResult {
  const startedAt = performance.now();
  let state = createInitialState(CONFIG);
  let plies = 0;
  let stalled = false;

  while (state.winner === null && plies < options.maxMoves) {
    const weights = state.currentPlayer === "top" ? options.topWeights : options.bottomWeights;
    const search = chooseComputerMove(state, CONFIG, {
      maxDepth: options.depth,
      timeBudgetMs: Number.POSITIVE_INFINITY,
      temperature: options.temperature,
      rng: options.rng,
      weights,
    });
    if (!search.move) {
      stalled = true;
      break;
    }
    const applied = applyAction(state, search.move, CONFIG);
    if (!applied.ok) {
      throw new Error(`Training AI produced an illegal manoeuvre: ${applied.error}`);
    }
    state = applied.state;
    plies += 1;
  }

  const material = summarizeMaterial(state);
  const scores = { top: state.scores.top, bottom: state.scores.bottom };
  const durationMs = performance.now() - startedAt;

  if (state.winner === "top" || state.winner === "bottom") {
    const topAlive = state.pawns.some((pawn) => pawn.owner === "top");
    const bottomAlive = state.pawns.some((pawn) => pawn.owner === "bottom");
    const termination = !topAlive || !bottomAlive ? "elimination" : "score";
    return { winner: state.winner, termination, plies, material, scores, durationMs };
  }
  if (state.winner === "draw") {
    return { winner: null, termination: "engine-draw", plies, material, scores, durationMs };
  }
  if (stalled) {
    return { winner: null, termination: "no-moves", plies, material, scores, durationMs };
  }

  // Cap adjudication: a higher board score wins first; if scores are level,
  // fall back to material (pawn count, then charges) when material mode is on.
  let winner: PlayerId | null = null;
  if (options.adjudicate === "material") {
    if (scores.top !== scores.bottom) winner = scores.top > scores.bottom ? "top" : "bottom";
    else winner = materialWinner(material);
  }
  return {
    winner,
    termination: winner === null ? "cap-draw" : "adjudicated",
    plies,
    material,
    scores,
    durationMs,
  };
}
