import type { EvalWeights } from "../../src/ai.ts";
import { AI_CONFIG, CONFIG } from "../../src/config.ts";
import type { GameConfig, InitialPawn } from "../../src/types.ts";
import type {
  AdjudicationMode,
  ArenaAiProfile,
  ArenaAiSettings,
  ArenaRunSettings,
  TunableGameConfig,
} from "./types.ts";

export const DEFAULT_MATCHES = 10;
export const DEFAULT_MAX_MOVES = 100;
export const DEFAULT_ADJUDICATE: AdjudicationMode = "material";
export const DEFAULT_SWAP_SIDES = true;
export const DEFAULT_COMPUTER_PRESET = "computer";

export const ARENA_LIMITS = {
  maxMatches: 10_000,
  maxWorkers: 512,
  maxMoves: 1_000_000,
  maxDepth: 100,
  maxPawnsPerSide: 64,
  minBoardSize: 2,
  maxBoardSize: 20,
} as const;

export function cloneWeights(weights: EvalWeights): EvalWeights {
  return {
    charge: weights.charge,
    pawn: weights.pawn,
    advancement: weights.advancement,
    centerColumn: weights.centerColumn,
    score: weights.score,
    zoneControl: weights.zoneControl,
    zoneCharge: weights.zoneCharge,
    ap: weights.ap,
  };
}

function clonePawns(pawns: readonly InitialPawn[]): InitialPawn[] {
  return pawns.map((pawn) => ({ row: pawn.row, col: pawn.col, charges: pawn.charges }));
}

/** Extract only the simulation-affecting parts of a GameConfig. */
export function tunableGameConfig(config: GameConfig): TunableGameConfig {
  return {
    startingPlayer: config.startingPlayer,
    boardSize: config.boardSize,
    players: {
      top: { pawns: clonePawns(config.players.top.pawns) },
      bottom: { pawns: clonePawns(config.players.bottom.pawns) },
    },
    rules: {
      ...config.rules,
      actionCosts: { ...config.rules.actionCosts },
    },
    zones: {
      ...config.zones,
      values: config.zones.values.map((row) => [...row]),
    },
  };
}

/**
 * Combine the tunable fields with the shipped presentation settings and player
 * metadata. The returned object is a fresh GameConfig safe to hand to a worker.
 */
export function buildGameConfig(tunable: TunableGameConfig): GameConfig {
  const config = structuredClone(CONFIG);
  config.startingPlayer = tunable.startingPlayer;
  config.boardSize = tunable.boardSize;
  for (const player of ["top", "bottom"] as const) {
    config.players[player].pawns = clonePawns(tunable.players[player].pawns);
  }
  config.rules = {
    ...tunable.rules,
    actionCosts: { ...tunable.rules.actionCosts },
  };
  config.zones = {
    ...tunable.zones,
    values: tunable.zones.values.map((row) => [...row]),
  };
  return config;
}

function serializableLimit(value: number): number | null {
  return Number.isFinite(value) ? value : null;
}

/** The shipped AI exactly as AI_CONFIG describes it. */
export function defaultAiSettings(): ArenaAiSettings {
  return {
    name: AI_CONFIG.label,
    preset: DEFAULT_COMPUTER_PRESET,
    maxDepth: AI_CONFIG.maxDepth,
    timeBudgetMs: serializableLimit(AI_CONFIG.timeBudgetMs),
    temperature: serializableLimit(AI_CONFIG.temperature),
    weights: cloneWeights(AI_CONFIG.weights),
  };
}

export function aiSettingsFromProfile(profile: ArenaAiProfile): ArenaAiSettings {
  return {
    name: profile.name,
    preset: profile.id,
    maxDepth: profile.maxDepth,
    timeBudgetMs: profile.timeBudgetMs,
    temperature: profile.temperature,
    weights: cloneWeights(profile.weights),
  };
}

export function defaultRunSettings(workers: number): ArenaRunSettings {
  return {
    matches: DEFAULT_MATCHES,
    workers,
    maxMoves: DEFAULT_MAX_MOVES,
    adjudicate: DEFAULT_ADJUDICATE,
    swapSides: DEFAULT_SWAP_SIDES,
    seed: null,
    participants: {
      A: defaultAiSettings(),
      B: defaultAiSettings(),
    },
    game: tunableGameConfig(CONFIG),
  };
}
