import { chooseComputerMove } from "../../src/ai.ts";
import { applyMove, createInitialState } from "../../src/engine.ts";
import type { GameConfig, GameState, PlayerId } from "../../src/types.ts";
import { mulberry32 } from "./random.ts";
import type {
  ArenaMatchRequest,
  ArenaMatchResult,
  MatchTermination,
  ParticipantId,
  TurnRecord,
} from "./types.ts";

interface PendingTurn {
  participant: ParticipantId;
  side: PlayerId;
  round: number;
  plies: number;
  actions: number;
  thinkMs: number;
  wallMs: number;
}

function participantForSide(
  side: PlayerId,
  topParticipant: ParticipantId,
  bottomParticipant: ParticipantId,
): ParticipantId {
  return side === "top" ? topParticipant : bottomParticipant;
}

function materialOf(state: GameState): Record<PlayerId, { pawns: number; charges: number }> {
  const material: Record<PlayerId, { pawns: number; charges: number }> = {
    top: { pawns: 0, charges: 0 },
    bottom: { pawns: 0, charges: 0 },
  };
  for (const pawn of state.pawns) {
    const side = material[pawn.owner];
    side.pawns += 1;
    side.charges += pawn.charges;
  }
  return material;
}

function materialWinner(
  material: Record<PlayerId, { pawns: number; charges: number }>,
): PlayerId | null {
  if (material.top.pawns !== material.bottom.pawns) {
    return material.top.pawns > material.bottom.pawns ? "top" : "bottom";
  }
  if (material.top.charges !== material.bottom.charges) {
    return material.top.charges > material.bottom.charges ? "top" : "bottom";
  }
  return null;
}

function sideAlive(state: GameState, side: PlayerId): boolean {
  return state.pawns.some((pawn) => pawn.owner === side);
}

/**
 * Play one complete match with a tunable GameConfig and per-side AI search
 * parameters. The result includes per-turn timing and engine-move counts for
 * the dashboard's distributions.
 */
export function playArenaMatch(request: ArenaMatchRequest): ArenaMatchResult {
  const startedAt = performance.now();
  const game: GameConfig = request.game;
  const rng = mulberry32(request.seed);
  let state = createInitialState(game);
  let plies = 0;
  let thinkMs = 0;
  let stalled = false;
  const turns: TurnRecord[] = [];
  let pending: PendingTurn | null = null;

  const beginTurn = (): PendingTurn => ({
    participant: participantForSide(
      state.currentPlayer,
      request.topParticipant,
      request.bottomParticipant,
    ),
    side: state.currentPlayer,
    round: state.round,
    plies: 0,
    actions: 0,
    thinkMs: 0,
    wallMs: 0,
  });

  while (state.winner === null && plies < request.maxMoves) {
    pending ??= beginTurn();
    const side = state.currentPlayer;
    const ai = side === "top" ? request.topAi : request.bottomAi;
    const moveStartedAt = performance.now();
    const search = chooseComputerMove(state, game, {
      maxDepth: ai.maxDepth,
      timeBudgetMs: ai.timeBudgetMs === null ? Number.POSITIVE_INFINITY : ai.timeBudgetMs,
      temperature: ai.temperature === null ? Number.POSITIVE_INFINITY : ai.temperature,
      rng,
      weights: ai.weights,
    });
    const moveWallMs = performance.now() - moveStartedAt;

    if (!search.move) {
      stalled = true;
      break;
    }

    const applied = applyMove(state, search.move, game);
    if (!applied.ok) {
      throw new Error(`Arena AI produced an illegal move: ${applied.error}`);
    }
    state = applied.state;
    plies += 1;
    pending.plies += 1;
    if (search.move.kind !== "endTurn") pending.actions += 1;
    pending.thinkMs += search.elapsedMs;
    pending.wallMs += moveWallMs;
    thinkMs += search.elapsedMs;

    if (applied.events.some((event) => event.type === "turnEnded")) {
      turns.push({ ...pending, completed: true });
      pending = null;
    }
  }

  if (pending !== null && pending.plies > 0) {
    turns.push({ ...pending, completed: false });
  }

  const material = materialOf(state);
  let winnerSide: PlayerId | null = null;
  let termination: MatchTermination;

  if (state.winner === "top" || state.winner === "bottom") {
    winnerSide = state.winner;
    termination =
      !sideAlive(state, "top") || !sideAlive(state, "bottom") ? "elimination" : "score";
  } else if (state.winner === "draw") {
    termination = "engine-draw";
  } else if (stalled) {
    termination = "no-moves";
  } else {
    // The match reached the move cap without a rules winner.
    if (request.adjudicate === "material") {
      if (state.scores.top !== state.scores.bottom) {
        winnerSide = state.scores.top > state.scores.bottom ? "top" : "bottom";
      } else {
        winnerSide = materialWinner(material);
      }
    }
    termination = winnerSide === null ? "cap-draw" : "adjudicated";
  }

  return {
    index: request.index,
    seed: request.seed,
    topParticipant: request.topParticipant,
    bottomParticipant: request.bottomParticipant,
    winner: winnerSide,
    winnerParticipant:
      winnerSide === null
        ? null
        : participantForSide(
            winnerSide,
            request.topParticipant,
            request.bottomParticipant,
          ),
    termination,
    plies,
    rounds: state.round,
    scores: { top: state.scores.top, bottom: state.scores.bottom },
    material,
    turns,
    durationMs: performance.now() - startedAt,
    thinkMs,
  };
}
