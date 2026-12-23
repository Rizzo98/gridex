// Shared types for the WarGame prototype.
// Rule data lives in config.ts; mutable game state lives in engine.ts.

export type PlayerId = "top" | "bottom";
export type Winner = PlayerId | "draw";
export type ActionZone = "up" | "left" | "bottom" | "right";
export type Axis = "row" | "col";

export const PLAYER_IDS: readonly PlayerId[] = ["top", "bottom"];

export interface Coord {
  row: number;
  col: number;
}

export interface InitialPawn {
  row: number;
  col: number;
  charges: number;
}

export interface Pawn {
  id: string;
  owner: PlayerId;
  row: number;
  col: number;
  charges: number;
}

/** A stack of action points sitting on one cell of an owner's AP track. */
export interface ApStack {
  owner: PlayerId;
  row: number;
  col: number;
  count: number;
}

/**
 * How many AP an action takes from the row track and from the column track.
 * Both values are non-negative integers; the total is the AP spent (N).
 */
export interface ApSpend {
  row: number;
  col: number;
}

export interface GameState {
  pawns: Pawn[];
  /** Action-point stacks on the action rows/columns (the AP tracks). */
  apStacks: ApStack[];
  currentPlayer: PlayerId;
  /** Turn budgets: each turn allows this many moves, shifts and actions. */
  movesLeft: number;
  shiftsLeft: number;
  actionsLeft: number;
  winner: Winner | null;
  /** Pawns whose charge number should be highlighted after the latest action. */
  changedPawnIds: string[];
  nextPawnNumber: number;
  /** Cumulative points earned from start-of-turn zone scoring. */
  scores: Record<PlayerId, number>;
  /** Current round number, starting at 1. A round is one turn per player. */
  round: number;
  /** Persistent kill bonus per board zone, in row-major zone order. */
  zoneBonuses: number[];
  /**
   * Persistent value adjustments applied by the end-of-round zone rules, in
   * row-major zone order: a scored zone loses 1, an empty zone gains 1. Signed.
   */
  zoneValueOffsets: number[];
  /**
   * Zones that paid out points at least once during the current round, in
   * row-major zone order. These lose 1 value when the round ends, then the
   * flags reset for the next round.
   */
  zoneScoredThisRound: boolean[];
}

export interface ZoneAward {
  /** Row-major index of the board zone (zoneRow * zoneCols + zoneCol). */
  zoneIndex: number;
  zoneRow: number;
  zoneCol: number;
  /** Player with the strictly higher charge sum in the zone, or null on a tie/empty zone. */
  winner: PlayerId | null;
  /** Current point value of the zone (base value + kill bonus + value offsets). */
  points: number;
  topCharges: number;
  bottomCharges: number;
}

export interface PlayerConfig {
  label: string;
  color: string;
  strongColor: string;
  deepColor: string;
  lightColor: string;
  actionColor: string;
  actionInk: string;
  pawns: InitialPawn[];
}

export interface ActionCostsConfig {
  /** Minimum AP spent on a Charge action. */
  charge: number;
  /** Minimum AP spent on an Attack action. */
  attack: number;
  /** Fixed AP cost of a Split action. */
  split: number;
}

export interface RulesConfig {
  /** Free pawn moves allowed per turn. */
  movesPerTurn: number;
  /** Free AP-stack shifts allowed per turn. */
  shiftsPerTurn: number;
  /** Paid actions (Charge / Attack / Split) allowed per turn. */
  actionsPerTurn: number;
  /** New AP created at the start of the owner's turn (split across the two tracks). */
  apSpawnPerTurn: number;
  /** Maximum AP a single track cell can hold. */
  apStackCap: number;
  /** AP costs / minimum spends for each action. */
  actionCosts: ActionCostsConfig;
  /** Charges gained per AP spent on Charge. */
  chargeGainPerAp: number;
  /** Extra attack power per AP spent beyond the first on Attack. */
  attackBonusPerAp: number;
  /** Hard cap on a pawn's stored charges (the d6 limit). */
  maxPawnCharges: number;
  splitMinCharges: number;
}

export interface ZonesConfig {
  /** Side length in cells of one scoring zone (2 means a 2x2 subgrid). */
  size: number;
  /** Base point value per zone in row-major order: values[zoneRow][zoneCol]. */
  values: number[][];
  /** Maximum kill bonus added above a zone's base value (persistent all game). */
  killBonusCap: number;
  /** Points needed to win from start-of-turn scoring. */
  winScore: number;
}

export interface ThemeConfig {
  background: string;
  /** Text and highlight colour used on top of player-coloured surfaces. */
  onColor: string;
  surface: string;
  surfaceRaised: string;
  border: string;
  text: string;
  textMuted: string;
  textFaint: string;
  cell: string;
  cellInk: string;
  highlight: string;
  highlightInk: string;
  changedCharge: string;
  danger: string;
  overlay: string;
  shadow: string;
}

export interface UiConfig {
  turnBannerMs: number;
  /** How long the computer's latest move stays highlighted. */
  computerMoveHighlightMs: number;
  toastMs: number;
  combatToastMs: number;
  historyLimit: number;
  maxBoardPx: number;
  /** Start-of-turn scoring and end-of-round zone animation timings. */
  scoringStartDelayMs: number;
  /** Pause between one zone's power-change animation and the next zone's. */
  scoringZoneDelayMs: number;
  /** Delay between scoring pulses as a zone's points tick up. */
  scoringCircleDelayMs: number;
  /** Beat after the final scoring pulse before the zone value changes. */
  scoringZoneHoldMs: number;
  /** Duration of a zone badge's grow, shrink and jiggle power-change animation. */
  scoringValueChangeMs: number;
  scoringFinishDelayMs: number;
  /** How long newly added kill-bonus circles pop before settling. */
  killBonusPopMs: number;
  /** Turn-start AP advance/spawn animation timings. */
  apShiftSlideMs: number;
  apExpireFadeMs: number;
  apSpawnPopMs: number;
}

export interface GameConfig {
  startingPlayer: PlayerId;
  boardSize: number;
  players: Record<PlayerId, PlayerConfig>;
  rules: RulesConfig;
  zones: ZonesConfig;
  theme: ThemeConfig;
  ui: UiConfig;
}
