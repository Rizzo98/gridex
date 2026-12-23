import type { EvalWeights } from "../../src/ai.ts";
import type {
  GameConfig,
  InitialPawn,
  PlayerId,
  RulesConfig,
  ZonesConfig,
} from "../../src/types.ts";

// ─────────────────────────────────────────────────────────────────────────────
//  Participants and settings
// ─────────────────────────────────────────────────────────────────────────────

export type ParticipantId = "A" | "B";
export type AdjudicationMode = "material" | "draw";

/** The evaluation and search parameters that actually make a move. */
export interface AiSearchSettings {
  maxDepth: number;
  /** null means no wall-clock limit (the search runs to maxDepth). */
  timeBudgetMs: number | null;
  /** null means uniform sampling (temperature Infinity). */
  temperature: number | null;
  weights: EvalWeights;
}

/** One seat's AI, including the name shown in results. */
export interface ArenaAiSettings extends AiSearchSettings {
  name: string;
  /** Roster preset this seat started from, for display and reproducibility. */
  preset: string | null;
}

/** A selectable AI in the roster. Presets are starting points; every field is editable. */
export interface ArenaAiProfile extends AiSearchSettings {
  id: string;
  name: string;
  description: string;
  source: "builtin" | "trained";
  /** Present for profiles discovered from the genetic-training lab. */
  runId?: string;
  generation?: number;
  benchmarkScore?: number;
}

/** The parts of GameConfig that affect a simulated match. */
export interface TunableGameConfig {
  startingPlayer: PlayerId;
  boardSize: number;
  players: Record<PlayerId, { pawns: InitialPawn[] }>;
  rules: RulesConfig;
  zones: ZonesConfig;
}

export interface ArenaRunSettings {
  matches: number;
  workers: number;
  maxMoves: number;
  adjudicate: AdjudicationMode;
  swapSides: boolean;
  /** null asks the server to choose a random seed. */
  seed: string | null;
  participants: Record<ParticipantId, ArenaAiSettings>;
  game: TunableGameConfig;
}

export interface ResolvedArenaRunSettings extends Omit<ArenaRunSettings, "seed"> {
  seed: string;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Matches
// ─────────────────────────────────────────────────────────────────────────────

export type MatchTermination =
  | "elimination"
  | "score"
  | "adjudicated"
  | "cap-draw"
  | "engine-draw"
  | "no-moves";

export interface TurnRecord {
  participant: ParticipantId;
  side: PlayerId;
  /** Round number at the start of the turn. */
  round: number;
  /** Engine moves in the turn, including a final endTurn when it was played. */
  plies: number;
  /** Engine moves other than endTurn. */
  actions: number;
  /** Sum of search times for the moves in this turn. */
  thinkMs: number;
  /** Wall-clock time from the first move's search start to the turn's last applied move. */
  wallMs: number;
  /** False when the match ended before the turn's normal endTurn. */
  completed: boolean;
}

export interface ArenaMatchRequest {
  /** Zero-based schedule index. */
  index: number;
  seed: number;
  topParticipant: ParticipantId;
  bottomParticipant: ParticipantId;
  topAi: AiSearchSettings;
  bottomAi: AiSearchSettings;
  game: GameConfig;
  maxMoves: number;
  adjudicate: AdjudicationMode;
}

export interface ArenaMatchResult {
  index: number;
  seed: number;
  topParticipant: ParticipantId;
  bottomParticipant: ParticipantId;
  winner: PlayerId | null;
  winnerParticipant: ParticipantId | null;
  termination: MatchTermination;
  plies: number;
  rounds: number;
  scores: Record<PlayerId, number>;
  material: Record<PlayerId, { pawns: number; charges: number }>;
  turns: TurnRecord[];
  durationMs: number;
  thinkMs: number;
}

export interface ArenaMatchSide {
  participant: ParticipantId;
  name: string;
}

export interface ArenaMatchSummary {
  index: number;
  seed: number;
  top: ArenaMatchSide;
  bottom: ArenaMatchSide;
  winner: (ArenaMatchSide & { side: PlayerId }) | null;
  termination: MatchTermination;
  plies: number;
  rounds: number;
  scores: Record<PlayerId, number>;
  durationMs: number;
  turns: number;
  topPawns: number;
  bottomPawns: number;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Statistics
// ─────────────────────────────────────────────────────────────────────────────

export interface HistogramBin {
  label: string;
  count: number;
}

export interface ParticipantStats {
  participant: ParticipantId;
  name: string;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  /** wins / games */
  winRate: number;
  /** (wins + 0.5 * draws) / games */
  scoreRate: number;
  averageScore: number;
  /** Average own final score minus the opponent's final score. */
  averageScoreDiff: number;
  turns: number;
  averageThinkMsPerTurn: number;
}

export interface TerminationStat {
  termination: MatchTermination;
  label: string;
  count: number;
  rate: number;
}

export interface ArenaStatsSnapshot {
  matches: number;
  wins: { A: number; B: number; draws: number };
  winRates: { A: number; B: number; draw: number };
  sides: { top: number; bottom: number; draws: number };
  sideRates: { top: number; bottom: number; draw: number };
  participants: ParticipantStats[];
  terminations: TerminationStat[];
  scores: {
    topAverage: number;
    bottomAverage: number;
    averageAbsoluteGap: number;
    medianAbsoluteGap: number;
    maxAbsoluteGap: number;
  };
  pointGaps: HistogramBin[];
  matchLength: {
    average: number;
    median: number;
    min: number;
    max: number;
    histogram: HistogramBin[];
  };
  turns: {
    total: number;
    averagePerMatch: number;
    averagePlies: number;
    averageActions: number;
    averageThinkMs: number;
    averageWallMs: number;
    pliesHistogram: HistogramBin[];
    timeHistogram: HistogramBin[];
  };
  time: {
    totalMatchDurationMs: number;
    averageMatchDurationMs: number;
    maxMatchDurationMs: number;
    totalThinkMs: number;
    averageThinkMsPerMatch: number;
    averageThinkMsPerTurn: number;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Run snapshots and bootstrap payload
// ─────────────────────────────────────────────────────────────────────────────

export type RunStatus = "idle" | "running" | "stopping" | "complete" | "stopped" | "error";

export interface ArenaRunSnapshot {
  status: RunStatus;
  runId: string | null;
  startedAt: number | null;
  finishedAt: number | null;
  error: string | null;
  settings: ResolvedArenaRunSettings | null;
  completed: number;
  total: number;
  stats: ArenaStatsSnapshot | null;
  recent: ArenaMatchSummary[];
  updatedAt: number;
}

export interface GameFieldDef {
  path: string;
  label: string;
  kind?: "number" | "select";
  options?: readonly string[];
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  hint?: string;
  /** Changing this field can resize the scoring-zone value grid. */
  redrawZones?: boolean;
}

export interface WeightFieldDef {
  key: keyof EvalWeights;
  label: string;
  hint: string;
}

export interface ArenaBootstrap {
  roster: ArenaAiProfile[];
  defaults: ArenaRunSettings;
  fields: {
    board: GameFieldDef[];
    rules: GameFieldDef[];
    weights: WeightFieldDef[];
  };
  limits: {
    maxMatches: number;
    maxWorkers: number;
  };
  server: {
    workers: number;
  };
}
