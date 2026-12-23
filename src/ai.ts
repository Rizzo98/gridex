import { AI_CONFIG, otherPlayer } from "./config.ts";
import {
  applyMove,
  findPawn,
  getLegalMoves,
  getZoneCount,
  getZoneIndexAt,
  getZoneValue,
  type GameMove,
} from "./engine.ts";
import type { GameConfig, GameState, PlayerId, Winner } from "./types.ts";

// ─────────────────────────────────────────────────────────────────────────────
//  Evaluation
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Static evaluation weights, in "charge points" (one pawn charge = 100).
 * The defaults live in AI_CONFIG.weights in config.ts; these fields document
 * what each number means and let tests or future tuning passes override them.
 */
export interface EvalWeights {
  /** Per stored pawn charge. */
  charge: number;
  /** Per living pawn, regardless of charges. */
  pawn: number;
  /** Per row advanced from the owner's back rank toward the opponent. */
  advancement: number;
  /** Per step of central-column preference (0 on an edge, 2 in the middle columns on a 6x6 board). */
  centerColumn: number;
  /** Per point on the scoreboard. */
  score: number;
  /** Per point of a zone's current value when this side dominates it (strict charge lead). */
  zoneControl: number;
  /** Per own pawn charge in a zone, weighted by that zone's current point value. */
  zoneCharge: number;
  /** Per action point sitting in this side's AP stacks. */
  ap: number;
}

/** Score of a forced win at the root (before the mate-distance bonus is subtracted). */
export const MATE_SCORE = 1_000_000;
const MATE_THRESHOLD = MATE_SCORE / 2;
const INF = MATE_SCORE * 10;
const TT_SIZE_LIMIT = 200_000;

/** Thrown internally to abandon an iteration when the time budget runs out. */
const TIMEOUT = Symbol("ai-search-timeout");

function terminalScore(winner: Winner, perspective: PlayerId, ply: number): number {
  if (winner === "draw") return 0;
  // Prefer faster wins and slower losses: the mate score shrinks with ply.
  const score = MATE_SCORE - ply;
  return winner === perspective ? score : -score;
}

/**
 * Score one side's position: scoreboard points, zone control and presence,
 * pawn charges and bodies, advancement, centrality, and stored action points.
 */
function sideScore(
  state: GameState,
  side: PlayerId,
  config: GameConfig,
  weights: EvalWeights,
): number {
  const size = config.boardSize;
  const zoneCount = getZoneCount(config);
  const ownZoneCharges = new Array<number>(zoneCount).fill(0);
  const enemyZoneCharges = new Array<number>(zoneCount).fill(0);

  for (const pawn of state.pawns) {
    const zoneIndex = getZoneIndexAt(pawn.row, pawn.col, config);
    if (zoneIndex >= 0) {
      if (pawn.owner === side) {
        ownZoneCharges[zoneIndex] = (ownZoneCharges[zoneIndex] ?? 0) + pawn.charges;
      } else {
        enemyZoneCharges[zoneIndex] = (enemyZoneCharges[zoneIndex] ?? 0) + pawn.charges;
      }
    }
  }

  let score = 0;
  score += (state.scores[side] ?? 0) * weights.score;
  for (let zoneIndex = 0; zoneIndex < zoneCount; zoneIndex += 1) {
    const zoneValue = getZoneValue(state, zoneIndex, config);
    if (zoneValue <= 0) continue;
    const own = ownZoneCharges[zoneIndex] ?? 0;
    const enemy = enemyZoneCharges[zoneIndex] ?? 0;
    score += own * zoneValue * weights.zoneCharge;
    if (own > enemy) score += zoneValue * weights.zoneControl;
  }
  for (const pawn of state.pawns) {
    if (pawn.owner !== side) continue;
    const progress = side === "top" ? pawn.row : size - 1 - pawn.row;
    const centrality = (size - 1 - Math.abs(2 * pawn.col - (size - 1))) / 2;
    score +=
      pawn.charges * weights.charge +
      weights.pawn +
      progress * weights.advancement +
      centrality * weights.centerColumn;
  }

  for (const stack of state.apStacks) {
    if (stack.owner === side) score += stack.count * weights.ap;
  }

  return score;
}

/**
 * Static evaluation of a position from one player's point of view.
 * Positive is good for `perspective`; terminal positions return ±MATE_SCORE.
 */
export function evaluateState(
  state: GameState,
  config: GameConfig,
  perspective: PlayerId = state.currentPlayer,
  weights: EvalWeights = AI_CONFIG.weights,
): number {
  if (state.winner !== null) return terminalScore(state.winner, perspective, 0);
  const score =
    sideScore(state, perspective, config, weights) -
    sideScore(state, otherPlayer(perspective), config, weights);
  // Normalise negative zero so callers can compare scores with Object.is.
  return score === 0 ? 0 : score;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Move generation
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Every legal move for the side to move, delegated to the engine so the AI
 * and the rules can never disagree. Includes endTurn.
 */
export function generateLegalMoves(state: GameState, config: GameConfig): GameMove[] {
  return getLegalMoves(state, config);
}

function candidateMoves(state: GameState, config: GameConfig): GameMove[] {
  return generateLegalMoves(state, config);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Alpha-beta search
// ─────────────────────────────────────────────────────────────────────────────

interface TTEntry {
  depth: number;
  score: number;
  flag: "exact" | "lower" | "upper";
  move: GameMove | null;
}

interface SearchContext {
  config: GameConfig;
  weights: EvalWeights;
  rootSide: PlayerId;
  deadline: number;
  now: () => number;
  nodes: number;
  tt: Map<string, TTEntry>;
}

interface ChildNode {
  move: GameMove;
  state: GameState;
  staticScore: number;
}

function stateKey(state: GameState): string {
  let key = `${state.currentPlayer}|${state.movesLeft},${state.shiftsLeft},${state.actionsLeft}|${state.round}|${state.scores.top},${state.scores.bottom}|${state.zoneBonuses.join(",")}|${state.zoneValueOffsets.join(",")}|${state.zoneScoredThisRound.map((scored) => (scored ? 1 : 0)).join(",")}|`;
  for (const pawn of state.pawns) {
    key += `${pawn.id}:${pawn.owner}:${pawn.row},${pawn.col},${pawn.charges};`;
  }
  key += "|";
  const stacks = state.apStacks
    .slice()
    .sort((a, b) => a.row - b.row || a.col - b.col || (a.owner < b.owner ? -1 : 1));
  for (const stack of stacks) {
    key += `${stack.owner}:${stack.row},${stack.col},${stack.count};`;
  }
  return key;
}

function moveKey(move: GameMove): string {
  switch (move.kind) {
    case "move":
      return `m|${move.pawnId}|${move.to.row},${move.to.col}`;
    case "shift":
      return `s|${move.from.row},${move.from.col}|${move.to.row},${move.to.col}`;
    case "charge":
      return `c|${move.pawnId}|${move.ap.row},${move.ap.col}`;
    case "attack":
      return `a|${move.pawnId}|${move.targetPawnId}|${move.ap.row},${move.ap.col}`;
    case "split":
      return `sp|${move.pawnId}|${move.to.row},${move.to.col}|${move.ap.row},${move.ap.col}`;
    case "endTurn":
      return "end";
  }
}

/**
 * Cheap move-ordering priority from the point of view of the side to move.
 * Bigger numbers are tried first. No state copies are needed, so this can be
 * used even when a node is never fully expanded.
 */
function movePriority(state: GameState, move: GameMove, _config: GameConfig): number {
  switch (move.kind) {
    case "attack":
      return 900;
    case "charge":
      return 800;
    case "split":
      return 650;
    case "move": {
      const pawn = findPawn(state, move.pawnId);
      if (!pawn) return 0;
      const forward = pawn.owner === "top" ? move.to.row - pawn.row : pawn.row - move.to.row;
      return 320 + forward * 25;
    }
    case "shift":
      return 160;
    case "endTurn":
      return -500;
  }
}

function orderMovesHeuristically(
  state: GameState,
  moves: GameMove[],
  ctx: SearchContext,
  ttMoveKey: string | null,
): GameMove[] {
  const scored = moves.map((move) => ({
    move,
    priority: movePriority(state, move, ctx.config) + (moveKey(move) === ttMoveKey ? 100_000 : 0),
  }));
  scored.sort((a, b) => b.priority - a.priority);
  return scored.map((entry) => entry.move);
}

/**
 * Apply every move once and sort the resulting positions so the most promising
 * one (from the root player's point of view) is searched first. A transposition
 * table move is always promoted to the front.
 */
function buildChildren(
  state: GameState,
  moves: GameMove[],
  maximizing: boolean,
  ctx: SearchContext,
  ttMoveKey: string | null,
): ChildNode[] {
  const children: ChildNode[] = [];
  for (const move of moves) {
    const result = applyMove(state, move, ctx.config);
    if (!result.ok) continue;
    children.push({
      move,
      state: result.state,
      staticScore: evaluateState(result.state, ctx.config, ctx.rootSide, ctx.weights),
    });
    if ((children.length & 31) === 0 && ctx.now() > ctx.deadline) throw TIMEOUT;
  }

  children.sort((a, b) =>
    maximizing ? b.staticScore - a.staticScore : a.staticScore - b.staticScore,
  );

  if (ttMoveKey !== null) {
    const index = children.findIndex((child) => moveKey(child.move) === ttMoveKey);
    if (index > 0) {
      const preferred = children.splice(index, 1)[0];
      if (preferred) children.unshift(preferred);
    }
  }
  return children;
}

function evaluateNode(
  state: GameState,
  depthRemaining: number,
  alpha: number,
  beta: number,
  ctx: SearchContext,
  ply: number,
): number {
  ctx.nodes += 1;
  if ((ctx.nodes & 63) === 0 && ctx.now() > ctx.deadline) throw TIMEOUT;

  if (state.winner !== null) return terminalScore(state.winner, ctx.rootSide, ply);
  if (depthRemaining <= 0) {
    return evaluateState(state, ctx.config, ctx.rootSide, ctx.weights);
  }

  const key = stateKey(state);
  const entry = ctx.tt.get(key);
  let ttMoveKey: string | null = null;
  if (entry) {
    if (entry.depth >= depthRemaining) {
      if (entry.flag === "exact") return entry.score;
      if (entry.flag === "lower") {
        if (entry.score > alpha) alpha = entry.score;
      } else if (entry.score < beta) {
        beta = entry.score;
      }
      if (alpha >= beta) return entry.score;
    }
    if (entry.move) ttMoveKey = moveKey(entry.move);
  }

  const maximizing = state.currentPlayer === ctx.rootSide;
  const moves = candidateMoves(state, ctx.config);
  if (moves.length === 0) {
    // applyMove ends turns with no legal reply immediately, so this is only
    // reachable for hand-built positions. Treat it as a neutral leaf.
    return evaluateState(state, ctx.config, ctx.rootSide, ctx.weights);
  }
  if (depthRemaining === 1) {
    // Last ply before the static evaluation: apply moves one at a time in
    // heuristic order so an alpha-beta cutoff avoids expanding every reply.
    const ordered = orderMovesHeuristically(state, moves, ctx, ttMoveKey);
    const alphaBefore = alpha;
    const betaBefore = beta;
    let best = maximizing ? -INF : INF;
    let bestMove: GameMove | null = null;
    let examined = 0;
    for (const move of ordered) {
      examined += 1;
      if ((examined & 15) === 0 && ctx.now() > ctx.deadline) throw TIMEOUT;
      const result = applyMove(state, move, ctx.config);
      if (!result.ok) continue;
      const score =
        result.state.winner !== null
          ? terminalScore(result.state.winner, ctx.rootSide, ply + 1)
          : evaluateState(result.state, ctx.config, ctx.rootSide, ctx.weights);
      if (maximizing) {
        if (score > best) {
          best = score;
          bestMove = move;
        }
        if (best > alpha) alpha = best;
      } else {
        if (score < best) {
          best = score;
          bestMove = move;
        }
        if (best < beta) beta = best;
      }
      if (alpha >= beta) break;
    }
    if (bestMove !== null && Math.abs(best) < MATE_THRESHOLD) {
      const flag = best <= alphaBefore ? "upper" : best >= betaBefore ? "lower" : "exact";
      if (ctx.tt.size >= TT_SIZE_LIMIT) ctx.tt.clear();
      ctx.tt.set(key, { depth: depthRemaining, score: best, flag, move: bestMove });
    }
    return best;
  }

  const children = buildChildren(state, moves, maximizing, ctx, ttMoveKey);
  if (children.length === 0) {
    return evaluateState(state, ctx.config, ctx.rootSide, ctx.weights);
  }

  const alphaBefore = alpha;
  const betaBefore = beta;
  let best = maximizing ? -INF : INF;
  let bestMove: GameMove | null = null;

  for (const child of children) {
    const score = evaluateNode(child.state, depthRemaining - 1, alpha, beta, ctx, ply + 1);
    if (maximizing) {
      if (score > best) {
        best = score;
        bestMove = child.move;
      }
      if (best > alpha) alpha = best;
    } else {
      if (score < best) {
        best = score;
        bestMove = child.move;
      }
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
  }

  // Mate scores depend on the distance from the root, so keep them out of the
  // transposition table to avoid comparing scores from different plies.
  if (bestMove !== null && Math.abs(best) < MATE_THRESHOLD) {
    const flag = best <= alphaBefore ? "upper" : best >= betaBefore ? "lower" : "exact";
    if (ctx.tt.size >= TT_SIZE_LIMIT) ctx.tt.clear();
    ctx.tt.set(key, { depth: depthRemaining, score: best, flag, move: bestMove });
  }
  return best;
}

function searchRoot(
  state: GameState,
  depth: number,
  ctx: SearchContext,
  rootKey: string,
): { moves: ScoredMove[]; bestMove: GameMove; bestScore: number } | null {
  const entry = ctx.tt.get(rootKey);
  const ttMoveKey = entry?.move ? moveKey(entry.move) : null;
  const moves = candidateMoves(state, ctx.config);
  const children = buildChildren(state, moves, true, ctx, ttMoveKey);
  if (children.length === 0) return null;

  let bestScore = -INF;
  let bestMove: GameMove | null = null;
  const scoredMoves: ScoredMove[] = [];

  for (const child of children) {
    // Use a full window for every root move so the softmax below sees actual
    // scores rather than alpha-beta bounds. Pruning still happens inside each
    // subtree.
    const score = evaluateNode(child.state, depth - 1, -INF, INF, ctx, 1);
    scoredMoves.push({ move: child.move, score });
    if (score > bestScore) {
      bestScore = score;
      bestMove = child.move;
    }
  }

  if (!bestMove) return null;
  if (Math.abs(bestScore) < MATE_THRESHOLD) {
    ctx.tt.set(rootKey, { depth, score: bestScore, flag: "exact", move: bestMove });
  }
  return { moves: scoredMoves, bestMove, bestScore };
}

interface ScoredMove {
  move: GameMove;
  score: number;
}

export interface SearchOptions {
  /** Depth cap in moves (plies), including the root move. */
  maxDepth?: number;
  /** Soft thinking-time budget in milliseconds; the last completed depth is kept. */
  timeBudgetMs?: number;
  /**
   * Softmax temperature for choosing among root moves, in evaluation points
   * (one pawn charge = 100). 0 always picks the best move; higher values
   * flatten the distribution; Infinity samples uniformly.
   */
  temperature?: number;
  /** Uniform [0, 1) source used for the softmax sample; defaults to Math.random. */
  rng?: () => number;
  /** Override evaluation weights. */
  weights?: EvalWeights;
  /** Injectable clock, used by tests. */
  now?: () => number;
}

export interface SearchResult {
  /** Sampled legal move, or null when the game/position has no legal move. */
  move: GameMove | null;
  /** Search score of the returned move, from the side to move's point of view. */
  score: number;
  /** Deepest fully completed iteration (0 if even depth 1 ran out of time). */
  depth: number;
  nodes: number;
  elapsedMs: number;
  timedOut: boolean;
}

/**
 * Softmax distribution over move scores. Scores are in evaluation points
 * (one pawn charge = 100). A temperature of 0 is a one-hot distribution on
 * the best move, Infinity is uniform, and any positive value in between
 * flattens preferences as it grows. Ties share the probability mass.
 */
export function softmaxProbabilities(
  scores: readonly number[],
  temperature: number,
): number[] {
  if (scores.length === 0) return [];
  const temp = temperature > 0 ? temperature : 0;
  if (temp === 0) {
    let bestIndex = 0;
    for (let index = 1; index < scores.length; index += 1) {
      if ((scores[index] ?? -Infinity) > (scores[bestIndex] ?? -Infinity)) bestIndex = index;
    }
    return scores.map((_, index) => (index === bestIndex ? 1 : 0));
  }

  let maxScore = -Infinity;
  for (const score of scores) {
    if (score > maxScore) maxScore = score;
  }
  const weights = scores.map((score) => Math.exp((score - maxScore) / temp));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (!(total > 0) || !Number.isFinite(total)) {
    return scores.map(() => 1 / scores.length);
  }
  return weights.map((weight) => weight / total);
}

/**
 * Draw an index from the softmax distribution over `scores` using `rng`.
 * Returns -1 for an empty score list.
 */
export function sampleSoftmaxIndex(
  scores: readonly number[],
  temperature: number,
  rng: () => number = Math.random,
): number {
  const probabilities = softmaxProbabilities(scores, temperature);
  if (probabilities.length === 0) return -1;
  const rawRoll = rng();
  const roll = Number.isFinite(rawRoll)
    ? Math.min(Math.max(rawRoll, 0), 1 - Number.EPSILON)
    : 0;
  let cumulative = 0;
  let lastPositive = 0;
  for (let index = 0; index < probabilities.length; index += 1) {
    const probability = probabilities[index] ?? 0;
    if (probability > 0) lastPositive = index;
    cumulative += probability;
    if (roll < cumulative) return index;
  }
  return lastPositive;
}

/**
 * Pick a move for the side to move with iterative-deepening negamax
 * (alpha-beta pruning, transposition table, static move ordering). Every root
 * move is scored at the completed depth and the returned move is sampled from
 * a softmax distribution over those scores (see `temperature`).
 */
export function chooseComputerMove(
  state: GameState,
  config: GameConfig,
  options: SearchOptions = {},
): SearchResult {
  const now = options.now ?? (() => performance.now());
  const started = now();
  const maxDepth = Math.max(1, Math.floor(options.maxDepth ?? AI_CONFIG.maxDepth));
  const budget = Math.max(0, options.timeBudgetMs ?? AI_CONFIG.timeBudgetMs);
  const temperature = options.temperature ?? AI_CONFIG.temperature;
  const rng = options.rng ?? Math.random;
  const weights = options.weights ?? AI_CONFIG.weights;
  const rootSide = state.currentPlayer;
  const rootMoves = state.winner !== null ? [] : candidateMoves(state, config);

  if (rootMoves.length === 0) {
    return {
      move: null,
      score: evaluateState(state, config, rootSide, weights),
      depth: 0,
      nodes: 0,
      elapsedMs: now() - started,
      timedOut: false,
    };
  }

  const firstMove = rootMoves[0];
  if (!firstMove) {
    return {
      move: null,
      score: evaluateState(state, config, rootSide, weights),
      depth: 0,
      nodes: 0,
      elapsedMs: now() - started,
      timedOut: false,
    };
  }

  const ctx: SearchContext = {
    config,
    weights,
    rootSide,
    deadline: started + budget,
    now,
    nodes: 0,
    tt: new Map<string, TTEntry>(),
  };
  const rootKey = stateKey(state);
  let bestMove: GameMove = firstMove;
  let bestScore = -INF;
  let completedDepth = 0;
  let timedOut = false;
  let scoredMoves: ScoredMove[] | null = null;

  for (let depth = 1; depth <= maxDepth; depth += 1) {
    if (completedDepth > 0 && now() >= ctx.deadline) {
      timedOut = true;
      break;
    }
    try {
      const result = searchRoot(state, depth, ctx, rootKey);
      if (!result) break;
      bestMove = result.bestMove;
      bestScore = result.bestScore;
      scoredMoves = result.moves;
      completedDepth = depth;
      // A forced win is already proven; no deeper iteration can improve it.
      if (bestScore >= MATE_THRESHOLD) break;
    } catch (error) {
      if (error === TIMEOUT) {
        timedOut = true;
        break;
      }
      throw error;
    }
  }

  if (completedDepth === 0) {
    // The clock expired before even depth 1 finished: fall back to a greedy
    // one-ply evaluation of every move, then sample from those scores, so the
    // computer always has a legal move to play.
    let fallbackScore = -INF;
    const fallbackMoves: ScoredMove[] = [];
    for (const move of rootMoves) {
      const applied = applyMove(state, move, config);
      if (!applied.ok) continue;
      const score = evaluateState(applied.state, config, rootSide, weights);
      fallbackMoves.push({ move, score });
      if (score > fallbackScore) {
        fallbackScore = score;
        bestMove = move;
        bestScore = score;
      }
    }
    if (fallbackMoves.length > 0) scoredMoves = fallbackMoves;
  }

  let chosenMove = bestMove;
  let chosenScore = bestScore;
  if (scoredMoves !== null) {
    const sampledIndex = sampleSoftmaxIndex(
      scoredMoves.map((entry) => entry.score),
      temperature,
      rng,
    );
    const chosen = scoredMoves[sampledIndex];
    if (chosen) {
      chosenMove = chosen.move;
      chosenScore = chosen.score;
    }
  }

  return {
    move: chosenMove,
    score: chosenScore,
    depth: completedDepth,
    nodes: ctx.nodes,
    elapsedMs: now() - started,
    timedOut,
  };
}
