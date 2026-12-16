// Shared types for the WarGame prototype.
// Rule data lives in config.ts; mutable game state lives in engine.ts.

export type PlayerId = "top" | "bottom";
export type Winner = PlayerId | "draw";
export type TokenType = "movement" | "charge" | "empower" | "attack" | "split";
export type ActionZone = "up" | "left" | "bottom" | "right";
export type Axis = "row" | "col";
export type EffectAxisMode = "action-cell" | "aligned";
export type TokenLocation = "hand" | "board";

export const PLAYER_IDS: readonly PlayerId[] = ["top", "bottom"];
export const TOKEN_TYPES: readonly TokenType[] = ["movement", "charge", "empower", "attack", "split"];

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
  /** How many charges a regular pawn step costs. */
  pawnMoveChargeCost: number;
  /** If true, a pawn may spend its last charge to move and is removed afterwards. */
  allowLastChargeMove: boolean;
  chargeTokenGain: number;
  empowerBonus: number;
  splitMinCharges: number;
  /**
   * "aligned" (default) uses the board line shared by the pawn and the action cell:
   *   action-row token    -> pawn's column
   *   action-column token -> pawn's row
   * "action-cell" is an alternate mapping that reverses those two axes.
   * Activation always requires sharing the token's board column/row.
   */
  movementTokenAxis: EffectAxisMode;
  /** Same two modes, applied to where the split-created pawn is spawned. */
  splitTokenAxis: EffectAxisMode;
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
  toastMs: number;
  combatToastMs: number;
  historyLimit: number;
  maxBoardPx: number;
}

export interface GameConfig {
  startingPlayer: PlayerId;
  boardSize: number;
  players: Record<PlayerId, PlayerConfig>;
  tokens: Record<TokenType, TokenDefinition>;
  rules: RulesConfig;
  theme: ThemeConfig;
  ui: UiConfig;
}
