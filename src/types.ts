// Shared types for the WarGame prototype.
// Rule data lives in config.ts; mutable game state lives in engine.ts.

export type PlayerId = "top" | "bottom";
export type Winner = PlayerId | "draw";
export type TokenType = "charge" | "empower" | "attack" | "split";
export type ActionZone = "up" | "left" | "bottom" | "right";
export type Axis = "row" | "col";
export type EffectAxisMode = "action-cell" | "aligned";
export type TokenLocation = "hand" | "board";

export const PLAYER_IDS: readonly PlayerId[] = ["top", "bottom"];
export const TOKEN_TYPES: readonly TokenType[] = ["charge", "empower", "attack", "split"];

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

export interface ActionToken {
  id: string;
  type: TokenType;
  owner: PlayerId;
  location: TokenLocation;
  /** Action-cell coordinate while placed; null while in hand. */
  row: number | null;
  col: number | null;
  /** false = active face, true = consumed face. Empower tokens never become consumed. */
  consumed: boolean;
}

export interface GameState {
  pawns: Pawn[];
  tokens: ActionToken[];
  currentPlayer: PlayerId;
  manoeuvresLeft: number;
  winner: Winner | null;
  /** Pawns whose charge number should be highlighted after the latest manoeuvre. */
  changedPawnIds: string[];
  nextPawnNumber: number;
  nextTokenNumber: number;
  /** Cumulative points earned from end-of-round zone scoring. */
  scores: Record<PlayerId, number>;
  /** Current round number, starting at 1. A round is one turn per player. */
  round: number;
  /** Persistent kill bonus per board zone, in row-major zone order. */
  zoneBonuses: number[];
  /**
   * Persistent value adjustments from end-of-round zone rules, in row-major
   * zone order: a scored zone loses 1, an empty zone gains 1. Signed.
   */
  zoneValueOffsets: number[];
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

export interface TokenDefinition {
  name: string;
  description: string;
  /** Passive tokens cannot be activated by a pawn and are never consumed. */
  passive: boolean;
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
  hand: TokenType[];
}

export interface RulesConfig {
  manoeuvresPerTurn: number;
  chargeTokenGain: number;
  /** Hard cap on a pawn's stored charges (the d6 limit). Empower adds power on top in combat. */
  maxPawnCharges: number;
  empowerBonus: number;
  splitMinCharges: number;
  /**
   * "aligned" (default) spawns the split-created pawn along the board line
   * shared by the pawn and the action cell:
   *   action-row token    -> pawn's column
   *   action-column token -> pawn's row
   * "action-cell" is an alternate mapping that reverses those two axes.
   * Activation always requires sharing the token's board column/row.
   */
  splitTokenAxis: EffectAxisMode;
}

export interface ZonesConfig {
  /** Side length in cells of one scoring zone (2 means a 2x2 subgrid). */
  size: number;
  /** Base point value per zone in row-major order: values[zoneRow][zoneCol]. */
  values: number[][];
  /** Maximum kill bonus added above a zone's base value (persistent all game). */
  killBonusCap: number;
  /** Points needed to win at end-of-round scoring. */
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
  /** Charge-number colour for own pawns standing in an Empower token's line. */
  empoweredCharge: string;
  danger: string;
  overlay: string;
  shadow: string;
}

export interface UiConfig {
  turnBannerMs: number;
  /** How long the computer's latest manoeuvre stays highlighted. */
  computerMoveHighlightMs: number;
  toastMs: number;
  combatToastMs: number;
  historyLimit: number;
  maxBoardPx: number;
  /** End-of-round scoring animation timings. */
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
}

export interface GameConfig {
  startingPlayer: PlayerId;
  boardSize: number;
  players: Record<PlayerId, PlayerConfig>;
  tokens: Record<TokenType, TokenDefinition>;
  rules: RulesConfig;
  zones: ZonesConfig;
  theme: ThemeConfig;
  ui: UiConfig;
}
