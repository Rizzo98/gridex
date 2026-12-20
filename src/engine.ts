import { otherPlayer } from "./config.ts";
import { PLAYER_IDS } from "./types.ts";
import type {
  ActionToken,
  ActionZone,
  Axis,
  Coord,
  EffectAxisMode,
  GameConfig,
  GameState,
  Pawn,
  PlayerId,
  ZoneAward,
  Winner,
} from "./types.ts";

// ─────────────────────────────────────────────────────────────────────────────
//  Public action / result types
// ─────────────────────────────────────────────────────────────────────────────

export type Manoeuvre =
  | { kind: "pawnMove"; pawnId: string; to: Coord }
  | {
      kind: "tokenActivate";
      pawnId: string;
      tokenId: string;
      to?: Coord;
      targetPawnId?: string;
    }
  | { kind: "tokenPlace"; tokenId: string; to: Coord }
  | { kind: "tokenStep"; tokenId: string; to: Coord }
  | { kind: "tokenFlip"; tokenId: string }
  | { kind: "tokenSwap"; tokenId: string; withTokenId: string };

export type GameEvent =
  | { type: "turnEnded"; player: PlayerId; reason: "manoeuvresSpent" | "noManoeuvres" }
  | { type: "turnStarted"; player: PlayerId }
  | { type: "autoPassed"; player: PlayerId }
  | {
      type: "roundScored";
      /** Round number that was just scored (starts at 1). */
      round: number;
      /** One entry per board zone, in row-major order. */
      awards: ZoneAward[];
      scoresBefore: Record<PlayerId, number>;
      scoresAfter: Record<PlayerId, number>;
    }
  | { type: "gameOver"; winner: PlayerId }
  | { type: "draw" };

export interface ActivationPreview {
  effect: "charge" | "attack" | "split";
  tokenId: string;
  /** Axis the split spawns along. */
  axis: Axis | null;
  /** Candidate destination cells for split. */
  cells: Coord[];
  /** Candidate enemy pawns for attack. */
  targetPawnIds: string[];
}

export interface CombatantReport {
  id: string;
  owner: PlayerId;
  chargesBefore: number;
  empowerBonus: number;
  power: number;
  chargesAfter: number | null;
  destroyed: boolean;
}

export interface CombatReport {
  attacker: CombatantReport;
  defender: CombatantReport;
  /** Defender's power, applied as charge loss to the attacker. */
  damageToAttacker: number;
  /** Attacker's power, applied as charge loss to the defender. */
  damageToDefender: number;
}

export type ApplyResult =
  | {
      ok: true;
      state: GameState;
      events: GameEvent[];
      combat: CombatReport | null;
    }
  | { ok: false; error: string };

interface ValidationFailure {
  ok: false;
  error: string;
}

type ValidationResult = { ok: true } | ValidationFailure;

// ─────────────────────────────────────────────────────────────────────────────
//  Coordinates, action cells and line geometry
// ─────────────────────────────────────────────────────────────────────────────

export function coordKey(coord: Coord): string {
  return `${coord.row},${coord.col}`;
}

export function isSameCoord(a: Coord, b: Coord): boolean {
  return a.row === b.row && a.col === b.col;
}

export function isInsideBoard(coord: Coord, size: number): boolean {
  return (
    Number.isInteger(coord.row) &&
    Number.isInteger(coord.col) &&
    coord.row >= 0 &&
    coord.row < size &&
    coord.col >= 0 &&
    coord.col < size
  );
}

function isAdjacent(a: Coord, b: Coord): boolean {
  const rowDistance = Math.abs(a.row - b.row);
  const colDistance = Math.abs(a.col - b.col);
  return Math.max(rowDistance, colDistance) === 1;
}

/** Returns the action zone of a coordinate, or null when it is not an action cell. */
export function getActionZone(row: number, col: number, size: number): ActionZone | null {
  if (row === -1 && Number.isInteger(col) && col >= 0 && col < size) return "up";
  if (row === size && Number.isInteger(col) && col >= 0 && col < size) return "bottom";
  if (col === -1 && Number.isInteger(row) && row >= 0 && row < size) return "left";
  if (col === size && Number.isInteger(row) && row >= 0 && row < size) return "right";
  return null;
}

export function getZoneOwner(zone: ActionZone): PlayerId {
  return zone === "up" || zone === "left" ? "top" : "bottom";
}

/** "row" for an action row (up/bottom), "col" for an action column (left/right). */
export function getZoneKind(zone: ActionZone): Axis {
  return zone === "up" || zone === "bottom" ? "row" : "col";
}

/**
 * The board line shared by an action cell and a pawn:
 * an action-row token lives above/below a column; an action-column token
 * lives beside a row.
 */
export function getAlignedLineAxis(zone: ActionZone): Axis {
  return getZoneKind(zone) === "row" ? "col" : "row";
}

export function zonesForPlayer(player: PlayerId): ActionZone[] {
  return player === "top" ? ["up", "left"] : ["bottom", "right"];
}

function actionCellsForZone(zone: ActionZone, size: number): Coord[] {
  const cells: Coord[] = [];
  for (let index = 0; index < size; index += 1) {
    if (zone === "up") cells.push({ row: -1, col: index });
    else if (zone === "bottom") cells.push({ row: size, col: index });
    else if (zone === "left") cells.push({ row: index, col: -1 });
    else cells.push({ row: index, col: size });
  }
  return cells;
}

export function getActionCellsFor(player: PlayerId, config: GameConfig): Coord[] {
  return zonesForPlayer(player).flatMap((zone) => actionCellsForZone(zone, config.boardSize));
}

export function getBoardCells(config: GameConfig): Coord[] {
  const cells: Coord[] = [];
  for (let row = 0; row < config.boardSize; row += 1) {
    for (let col = 0; col < config.boardSize; col += 1) cells.push({ row, col });
  }
  return cells;
}

export function isOwnedActionCell(coord: Coord, owner: PlayerId, config: GameConfig): boolean {
  const zone = getActionZone(coord.row, coord.col, config.boardSize);
  return zone !== null && getZoneOwner(zone) === owner;
}

export function getTokenZone(token: ActionToken, config: GameConfig): ActionZone | null {
  if (token.location !== "board" || token.row === null || token.col === null) return null;
  return getActionZone(token.row, token.col, config.boardSize);
}

export function getEffectAxis(
  token: ActionToken,
  config: GameConfig,
  mode: EffectAxisMode,
): Axis | null {
  const zone = getTokenZone(token, config);
  if (zone === null) return null;
  return mode === "action-cell" ? getZoneKind(zone) : getAlignedLineAxis(zone);
}

function getAdjacentCells(coord: Coord, axis: Axis, size: number): Coord[] {
  const deltas: Coord[] =
    axis === "row"
      ? [
          { row: coord.row, col: coord.col - 1 },
          { row: coord.row, col: coord.col + 1 },
        ]
      : [
          { row: coord.row - 1, col: coord.col },
          { row: coord.row + 1, col: coord.col },
        ];
  return deltas.filter((cell) => isInsideBoard(cell, size));
}

// ─────────────────────────────────────────────────────────────────────────────
//  Board zones (2x2 scoring subgrids)
// ─────────────────────────────────────────────────────────────────────────────

/** Number of scoring zones along each side of the board. */
export function getZoneGridSize(config: GameConfig): number {
  const zoneSize = Math.max(1, Math.floor(config.zones.size));
  return Math.ceil(config.boardSize / zoneSize);
}

/** Number of scoring zones on the board (row-major order). */
export function getZoneCount(config: GameConfig): number {
  const grid = getZoneGridSize(config);
  return grid * grid;
}

/** Zone-grid coordinate containing a board cell, or null outside the board. */
export function getBoardZone(row: number, col: number, config: GameConfig): Coord | null {
  if (!isInsideBoard({ row, col }, config.boardSize)) return null;
  const zoneSize = Math.max(1, Math.floor(config.zones.size));
  return { row: Math.floor(row / zoneSize), col: Math.floor(col / zoneSize) };
}

/** Row-major zone index containing a board cell, or -1 outside the board. */
export function getZoneIndexAt(row: number, col: number, config: GameConfig): number {
  const zone = getBoardZone(row, col, config);
  if (!zone) return -1;
  return zone.row * getZoneGridSize(config) + zone.col;
}

export function getZoneCoords(zoneIndex: number, config: GameConfig): Coord | null {
  const grid = getZoneGridSize(config);
  if (!Number.isInteger(zoneIndex) || zoneIndex < 0 || zoneIndex >= grid * grid) return null;
  return { row: Math.floor(zoneIndex / grid), col: zoneIndex % grid };
}

/** Configured base point value of a zone, defaulting to 0 outside the table. */
export function getZoneBaseValue(config: GameConfig, zoneRow: number, zoneCol: number): number {
  return config.zones.values[zoneRow]?.[zoneCol] ?? 0;
}

/** Current value of a zone: base value + capped kill bonus + round adjustments. */
export function getZoneValue(state: GameState, zoneIndex: number, config: GameConfig): number {
  const coords = getZoneCoords(zoneIndex, config);
  if (!coords) return 0;
  const base = getZoneBaseValue(config, coords.row, coords.col);
  const cap = Math.max(0, config.zones.killBonusCap);
  const bonus = Math.min(Math.max(0, state.zoneBonuses[zoneIndex] ?? 0), cap);
  const offset = state.zoneValueOffsets[zoneIndex] ?? 0;
  return Math.max(0, base + bonus + offset);
}

/** Sum of each player's pawn charges inside a zone. */
export function getZoneChargeTotals(
  state: GameState,
  zoneIndex: number,
  config: GameConfig,
): Record<PlayerId, number> {
  const totals: Record<PlayerId, number> = { top: 0, bottom: 0 };
  for (const pawn of state.pawns) {
    if (getZoneIndexAt(pawn.row, pawn.col, config) === zoneIndex) {
      totals[pawn.owner] += pawn.charges;
    }
  }
  return totals;
}

/** Number of pawns (of either player) currently standing inside a zone. */
export function getZonePawnCount(
  state: GameState,
  zoneIndex: number,
  config: GameConfig,
): number {
  let count = 0;
  for (const pawn of state.pawns) {
    if (getZoneIndexAt(pawn.row, pawn.col, config) === zoneIndex) count += 1;
  }
  return count;
}

/** Player with strictly more charges in a zone, or null on a tie or empty zone. */
export function getZoneController(
  state: GameState,
  zoneIndex: number,
  config: GameConfig,
): PlayerId | null {
  const totals = getZoneChargeTotals(state, zoneIndex, config);
  if (totals.top === totals.bottom) return null;
  return totals.top > totals.bottom ? "top" : "bottom";
}

// ─────────────────────────────────────────────────────────────────────────────
//  Piece lookup helpers
// ─────────────────────────────────────────────────────────────────────────────

export function findPawn(state: GameState, pawnId: string): Pawn | undefined {
  return state.pawns.find((pawn) => pawn.id === pawnId);
}

export function findToken(state: GameState, tokenId: string): ActionToken | undefined {
  return state.tokens.find((token) => token.id === tokenId);
}

export function getPawnAt(state: GameState, row: number, col: number): Pawn | undefined {
  return state.pawns.find((pawn) => pawn.row === row && pawn.col === col);
}

export function getTokenAt(state: GameState, row: number, col: number): ActionToken | undefined {
  return state.tokens.find(
    (token) =>
      token.location === "board" && token.row === row && token.col === col,
  );
}

function isFreeBoardCell(state: GameState, coord: Coord, size: number): boolean {
  return isInsideBoard(coord, size) && getPawnAt(state, coord.row, coord.col) === undefined;
}

function isFreeActionCell(state: GameState, coord: Coord, size: number): boolean {
  return getActionZone(coord.row, coord.col, size) !== null && getTokenAt(state, coord.row, coord.col) === undefined;
}

export function isTokenAlignedWithPawn(
  token: ActionToken,
  pawn: Pawn,
  config: GameConfig,
): boolean {
  const zone = getTokenZone(token, config);
  if (zone === null) return false;
  return getZoneKind(zone) === "row" ? pawn.col === token.col : pawn.row === token.row;
}

/** All own tokens (active, consumed or passive) in line with a pawn. */
export function getAlignedTokensForPawn(
  state: GameState,
  pawnId: string,
  config: GameConfig,
): ActionToken[] {
  const pawn = findPawn(state, pawnId);
  if (!pawn) return [];
  return state.tokens.filter(
    (token) =>
      token.location === "board" &&
      token.owner === pawn.owner &&
      isTokenAlignedWithPawn(token, pawn, config),
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Candidate generators (shared by validation, move generation and the UI)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Charges a Charge token would add to this pawn after applying the hard
 * per-pawn cap. Zero means the pawn is already at the maximum and cannot be
 * charged.
 */
export function getChargeGain(pawn: Pawn, config: GameConfig): number {
  const gain = Math.max(0, config.rules.chargeTokenGain);
  const ceiling = Math.max(config.rules.maxPawnCharges, pawn.charges);
  const after = Math.min(pawn.charges + gain, ceiling);
  return Math.max(0, after - pawn.charges);
}

export function getRegularMoveTargets(
  state: GameState,
  pawnId: string,
  config: GameConfig,
): Coord[] {
  const pawn = findPawn(state, pawnId);
  if (!pawn) return [];
  // Pawns move like chess queens: any distance along a row, column or
  // diagonal, for one manoeuvre and no charges. Pawns are obstacles, so the
  // first pawn in a direction blocks that cell and everything beyond it.
  const directions: readonly Coord[] = [
    { row: -1, col: -1 },
    { row: -1, col: 0 },
    { row: -1, col: 1 },
    { row: 0, col: -1 },
    { row: 0, col: 1 },
    { row: 1, col: -1 },
    { row: 1, col: 0 },
    { row: 1, col: 1 },
  ];
  const cells: Coord[] = [];
  const size = config.boardSize;
  for (const direction of directions) {
    let row = pawn.row + direction.row;
    let col = pawn.col + direction.col;
    while (isInsideBoard({ row, col }, size)) {
      if (getPawnAt(state, row, col)) break;
      cells.push({ row, col });
      row += direction.row;
      col += direction.col;
    }
  }
  return cells;
}

export function getPlacementCells(
  state: GameState,
  tokenId: string,
  config: GameConfig,
): Coord[] {
  const token = findToken(state, tokenId);
  if (!token || token.location !== "hand") return [];
  return getActionCellsFor(token.owner, config).filter((cell) =>
    isFreeActionCell(state, cell, config.boardSize),
  );
}

export function getTokenStepTargets(
  state: GameState,
  tokenId: string,
  config: GameConfig,
): Coord[] {
  const token = findToken(state, tokenId);
  const zone = token ? getTokenZone(token, config) : null;
  if (!token || zone === null || token.row === null || token.col === null) return [];
  // Token steps stay on the action ring, so these candidates are not filtered
  // through the board boundary (unlike pawn moves). The zone check below
  // rejects corners, out-of-line cells and off-ring coordinates.
  const candidates: Coord[] =
    getZoneKind(zone) === "row"
      ? [
          { row: token.row, col: token.col - 1 },
          { row: token.row, col: token.col + 1 },
        ]
      : [
          { row: token.row - 1, col: token.col },
          { row: token.row + 1, col: token.col },
        ];
  return candidates.filter((cell) => {
    const destinationZone = getActionZone(cell.row, cell.col, config.boardSize);
    return destinationZone === zone && isFreeActionCell(state, cell, config.boardSize);
  });
}

export function getSwapTargets(state: GameState, tokenId: string): string[] {
  const token = findToken(state, tokenId);
  if (!token || token.location !== "board") return [];
  return state.tokens
    .filter(
      (other) =>
        other.location === "board" && other.owner === token.owner && other.id !== token.id,
    )
    .map((other) => other.id);
}

export function getEmpowerBonus(state: GameState, pawn: Pawn, config: GameConfig): number {
  const count = state.tokens.filter(
    (token) =>
      token.location === "board" &&
      token.owner === pawn.owner &&
      token.type === "empower" &&
      isTokenAlignedWithPawn(token, pawn, config),
  ).length;
  return count * config.rules.empowerBonus;
}

export function getCombatPower(state: GameState, pawn: Pawn, config: GameConfig): number {
  return pawn.charges + getEmpowerBonus(state, pawn, config);
}

function getAdjacentEnemies(state: GameState, pawn: Pawn): Pawn[] {
  return state.pawns.filter(
    (other) => other.owner !== pawn.owner && isAdjacent(pawn, other),
  );
}

/**
 * What a pawn would be able to do with a token right now.
 * Returns null when the token cannot be activated by this pawn at all:
 * wrong owner, in hand, consumed, passive, or not in line with the pawn.
 * An empty target list still returns a preview (the action is just blocked).
 */
export function getActivationTargets(
  state: GameState,
  pawnId: string,
  tokenId: string,
  config: GameConfig,
): ActivationPreview | null {
  const pawn = findPawn(state, pawnId);
  const token = findToken(state, tokenId);
  if (!pawn || !token) return null;
  if (token.location !== "board" || token.owner !== pawn.owner) return null;
  if (token.consumed || token.type === "empower") return null;
  if (!isTokenAlignedWithPawn(token, pawn, config)) return null;

  if (token.type === "charge") {
    return { effect: "charge", tokenId: token.id, axis: null, cells: [], targetPawnIds: [] };
  }

  if (token.type === "attack") {
    return {
      effect: "attack",
      tokenId: token.id,
      axis: null,
      cells: [],
      targetPawnIds: getAdjacentEnemies(state, pawn).map((enemy) => enemy.id),
    };
  }

  const axis = getEffectAxis(token, config, config.rules.splitTokenAxis);
  if (axis === null) return null;

  const cells =
    pawn.charges >= config.rules.splitMinCharges
      ? getAdjacentCells(pawn, axis, config.boardSize).filter((cell) =>
          isFreeBoardCell(state, cell, config.boardSize),
        )
      : [];
  return { effect: "split", tokenId: token.id, axis, cells, targetPawnIds: [] };
}

/**
 * Does this player have at least one legal manoeuvre?
 * Used for auto-passing and stalemate detection. Independent of the current
 * turn counter (so it can be asked about the next player before switching).
 */
export function hasAnyLegalAction(
  state: GameState,
  player: PlayerId,
  config: GameConfig,
): boolean {
  if (state.winner !== null) return false;

  const ownPawns = state.pawns.filter((pawn) => pawn.owner === player);
  if (ownPawns.length === 0) return false;

  // Place a token from hand into any empty own action cell.
  if (
    state.tokens.some((token) => token.owner === player && token.location === "hand") &&
    getActionCellsFor(player, config).some((cell) => isFreeActionCell(state, cell, config.boardSize))
  ) {
    return true;
  }

  const placedOwn = state.tokens.filter(
    (token) => token.owner === player && token.location === "board",
  );

  // Invert any two own placed tokens.
  if (placedOwn.length >= 2) return true;

  for (const token of placedOwn) {
    if (token.type !== "empower" && token.consumed) return true; // flip
    if (getTokenStepTargets(state, token.id, config).length > 0) return true;
  }

  for (const pawn of ownPawns) {
    if (getRegularMoveTargets(state, pawn.id, config).length > 0) return true;

    for (const token of getAlignedTokensForPawn(state, pawn.id, config)) {
      const preview = getActivationTargets(state, pawn.id, token.id, config);
      if (!preview) continue;
      if (preview.effect === "charge") {
        if (getChargeGain(pawn, config) > 0) return true;
        continue;
      }
      if (preview.effect === "attack" && preview.targetPawnIds.length > 0) return true;
      if (preview.effect === "split" && preview.cells.length > 0) {
        return true;
      }
    }
  }

  return false;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Initial state
// ─────────────────────────────────────────────────────────────────────────────

export function createInitialState(config: GameConfig): GameState {
  const state: GameState = {
    pawns: [],
    tokens: [],
    currentPlayer: config.startingPlayer,
    manoeuvresLeft: config.rules.manoeuvresPerTurn,
    winner: null,
    changedPawnIds: [],
    nextPawnNumber: 1,
    nextTokenNumber: 1,
    scores: { top: 0, bottom: 0 },
    round: 1,
    zoneBonuses: new Array<number>(getZoneCount(config)).fill(0),
    zoneValueOffsets: new Array<number>(getZoneCount(config)).fill(0),
  };

  let pawnCounter = 0;
  let tokenCounter = 0;

  for (const player of PLAYER_IDS) {
    const playerConfig = config.players[player];

    for (const spec of playerConfig.pawns) {
      pawnCounter += 1;
      state.pawns.push({
        id: `pawn-${player}-${pawnCounter}`,
        owner: player,
        row: spec.row,
        col: spec.col,
        charges: Math.min(spec.charges, config.rules.maxPawnCharges),
      });
    }

    for (const type of playerConfig.hand) {
      tokenCounter += 1;
      state.tokens.push({
        id: `token-${player}-${tokenCounter}`,
        type,
        owner: player,
        location: "hand",
        row: null,
        col: null,
        consumed: false,
      });
    }
  }

  state.nextPawnNumber = pawnCounter + 1;
  state.nextTokenNumber = tokenCounter + 1;
  return state;
}

/**
 * Fast deep copy of a game state. Every field is a primitive or an array of
 * flat piece objects, so a field-by-field copy is much quicker than
 * structuredClone and is what applyAction uses on every move (including in
 * the computer's search).
 */
export function cloneGameState(state: GameState): GameState {
  return {
    pawns: state.pawns.map((pawn) => ({ ...pawn })),
    tokens: state.tokens.map((token) => ({ ...token })),
    currentPlayer: state.currentPlayer,
    manoeuvresLeft: state.manoeuvresLeft,
    winner: state.winner,
    changedPawnIds: state.changedPawnIds.slice(),
    nextPawnNumber: state.nextPawnNumber,
    nextTokenNumber: state.nextTokenNumber,
    scores: { top: state.scores.top, bottom: state.scores.bottom },
    round: state.round,
    zoneBonuses: state.zoneBonuses.slice(),
    zoneValueOffsets: state.zoneValueOffsets.slice(),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Validation
// ─────────────────────────────────────────────────────────────────────────────

function fail(error: string): ValidationFailure {
  return { ok: false, error };
}

function validateAction(
  state: GameState,
  action: Manoeuvre,
  config: GameConfig,
): ValidationResult {
  if (state.winner !== null) return fail("The game is already over.");
  if (state.manoeuvresLeft <= 0) return fail("No manoeuvres left this turn.");

  const current = state.currentPlayer;
  const size = config.boardSize;

  switch (action.kind) {
    case "pawnMove": {
      const pawn = findPawn(state, action.pawnId);
      if (!pawn) return fail("Pawn not found.");
      if (pawn.owner !== current) return fail("That pawn belongs to the other player.");
      if (!isInsideBoard(action.to, size)) return fail("Choose a board cell.");
      if (getPawnAt(state, action.to.row, action.to.col)) return fail("That cell is occupied.");
      if (!getRegularMoveTargets(state, pawn.id, config).some((cell) => isSameCoord(cell, action.to))) {
        const rowDistance = Math.abs(pawn.row - action.to.row);
        const colDistance = Math.abs(pawn.col - action.to.col);
        if (rowDistance !== 0 && colDistance !== 0 && rowDistance !== colDistance) {
          return fail("A pawn can only move along a row, column or diagonal.");
        }
        return fail("Another pawn blocks that path.");
      }
      return { ok: true };
    }

    case "tokenActivate": {
      const pawn = findPawn(state, action.pawnId);
      if (!pawn) return fail("Pawn not found.");
      if (pawn.owner !== current) return fail("That pawn belongs to the other player.");
      const token = findToken(state, action.tokenId);
      if (!token) return fail("Token not found.");
      if (token.owner !== current) return fail("That token belongs to the other player.");
      if (token.location !== "board") return fail("That token is still in your hand.");
      if (token.type === "empower") {
        return fail("Empower tokens are passive and cannot be activated.");
      }
      if (token.consumed) return fail("That token is consumed. Flip it first.");
      if (!isTokenAlignedWithPawn(token, pawn, config)) {
        return fail("A token can only be activated by a pawn in line with it.");
      }

      const preview = getActivationTargets(state, pawn.id, token.id, config);
      if (!preview) return fail("That token cannot be activated by this pawn.");

      if (preview.effect === "charge") {
        if (getChargeGain(pawn, config) <= 0) {
          return fail(
            `This pawn already has the maximum ${config.rules.maxPawnCharges} charges.`,
          );
        }
        return { ok: true };
      }

      if (preview.effect === "split") {
        if (pawn.charges < config.rules.splitMinCharges) {
          return fail(
            `A pawn needs at least ${config.rules.splitMinCharges} charges to split.`,
          );
        }
        if (preview.cells.length === 0) {
          return fail("There is no free adjacent cell in the split direction.");
        }
        const to = action.to;
        if (!to || !preview.cells.some((cell) => isSameCoord(cell, to))) {
          return fail("Choose a free adjacent cell in the split direction.");
        }
        return { ok: true };
      }

      if (preview.effect === "attack") {
        if (preview.targetPawnIds.length === 0) {
          return fail("There is no adjacent enemy pawn to attack.");
        }
        if (!action.targetPawnId || !preview.targetPawnIds.includes(action.targetPawnId)) {
          return fail("Choose an adjacent enemy pawn to attack.");
        }
        return { ok: true };
      }

      return fail("Unknown token effect.");
    }

    case "tokenPlace": {
      const token = findToken(state, action.tokenId);
      if (!token) return fail("Token not found.");
      if (token.owner !== current) return fail("That token belongs to the other player.");
      if (token.location !== "hand") return fail("That token is already on the board.");
      if (!isOwnedActionCell(action.to, current, config)) {
        return fail("You can only place tokens in your own action row or column.");
      }
      if (!isFreeActionCell(state, action.to, size)) {
        return fail("That action cell is already occupied.");
      }
      return { ok: true };
    }

    case "tokenStep": {
      const token = findToken(state, action.tokenId);
      if (!token) return fail("Token not found.");
      if (token.owner !== current) return fail("That token belongs to the other player.");
      const zone = getTokenZone(token, config);
      if (zone === null) return fail("Place the token on the board before moving it.");
      const targets = getTokenStepTargets(state, token.id, config);
      if (targets.some((cell) => isSameCoord(cell, action.to))) return { ok: true };

      const destinationZone = getActionZone(action.to.row, action.to.col, size);
      if (destinationZone === null) return fail("A token must stay on its action row or column.");
      if (destinationZone !== zone) {
        return fail("A token can only move one cell along its own action row or column.");
      }
      if (getTokenAt(state, action.to.row, action.to.col)) {
        return fail("That action cell is occupied.");
      }
      return fail("A token can only move one empty cell along its action line.");
    }

    case "tokenFlip": {
      const token = findToken(state, action.tokenId);
      if (!token) return fail("Token not found.");
      if (token.owner !== current) return fail("That token belongs to the other player.");
      if (token.location !== "board") return fail("That token is still in your hand.");
      if (token.type === "empower") {
        return fail("Empower tokens are passive and have no consumed face.");
      }
      if (!token.consumed) return fail("That token is already active.");
      return { ok: true };
    }

    case "tokenSwap": {
      const first = findToken(state, action.tokenId);
      if (!first) return fail("Token not found.");
      if (first.owner !== current) return fail("That token belongs to the other player.");
      if (first.location !== "board") return fail("Place the token before inverting it.");
      if (action.withTokenId === action.tokenId) {
        return fail("Choose a different token to invert with.");
      }
      const second = findToken(state, action.withTokenId);
      if (!second) return fail("Token not found.");
      if (second.owner !== current) {
        return fail("You can only invert your own action tokens.");
      }
      if (second.location !== "board") return fail("Both tokens must already be on the board.");
      return { ok: true };
    }
  }

  return fail("Unknown manoeuvre.");
}

// ─────────────────────────────────────────────────────────────────────────────
//  Applying a manoeuvre
// ─────────────────────────────────────────────────────────────────────────────

function markChanged(state: GameState, pawnId: string): void {
  if (!state.changedPawnIds.includes(pawnId)) state.changedPawnIds.push(pawnId);
}

function removePawn(state: GameState, pawnId: string): void {
  state.pawns = state.pawns.filter((pawn) => pawn.id !== pawnId);
  state.changedPawnIds = state.changedPawnIds.filter((id) => id !== pawnId);
}

function computeWinner(state: GameState): Winner | null {
  const topAlive = state.pawns.some((pawn) => pawn.owner === "top");
  const bottomAlive = state.pawns.some((pawn) => pawn.owner === "bottom");
  if (!topAlive && !bottomAlive) return "draw";
  if (!topAlive) return "bottom";
  if (!bottomAlive) return "top";
  return null;
}

/** Raise a zone's persistent kill bonus by one, clamped to the configured cap. */
function addKillBonus(state: GameState, pawn: Pawn, config: GameConfig): void {
  const zoneIndex = getZoneIndexAt(pawn.row, pawn.col, config);
  if (zoneIndex < 0) return;
  const cap = Math.max(0, config.zones.killBonusCap);
  const current = state.zoneBonuses[zoneIndex] ?? 0;
  if (current < cap) state.zoneBonuses[zoneIndex] = current + 1;
}

function resolveCombat(
  state: GameState,
  attacker: Pawn,
  defender: Pawn,
  config: GameConfig,
): CombatReport {
  const attackerBefore = attacker.charges;
  const defenderBefore = defender.charges;
  const attackerBonus = getEmpowerBonus(state, attacker, config);
  const defenderBonus = getEmpowerBonus(state, defender, config);
  const attackerPower = attackerBefore + attackerBonus;
  const defenderPower = defenderBefore + defenderBonus;
  // Both sides strike simultaneously: each pawn's own power is subtracted
  // from the rival pawn's raw charges.
  const damageToAttacker = defenderPower;
  const damageToDefender = attackerPower;

  const attackerHurt = damageToAttacker > 0;
  const defenderHurt = damageToDefender > 0;

  if (attackerHurt) attacker.charges -= damageToAttacker;
  if (defenderHurt) defender.charges -= damageToDefender;

  const attackerDestroyed = attackerHurt && attacker.charges <= 0;
  const defenderDestroyed = defenderHurt && defender.charges <= 0;

  const report: CombatReport = {
    attacker: {
      id: attacker.id,
      owner: attacker.owner,
      chargesBefore: attackerBefore,
      empowerBonus: attackerBonus,
      power: attackerPower,
      chargesAfter: attackerDestroyed ? null : Math.max(0, attacker.charges),
      destroyed: attackerDestroyed,
    },
    defender: {
      id: defender.id,
      owner: defender.owner,
      chargesBefore: defenderBefore,
      empowerBonus: defenderBonus,
      power: defenderPower,
      chargesAfter: defenderDestroyed ? null : Math.max(0, defender.charges),
      destroyed: defenderDestroyed,
    },
    damageToAttacker,
    damageToDefender,
  };

  if (attackerHurt) {
    if (attackerDestroyed) {
      addKillBonus(state, attacker, config);
      removePawn(state, attacker.id);
    }
    else markChanged(state, attacker.id);
  }
  if (defenderHurt) {
    if (defenderDestroyed) {
      addKillBonus(state, defender, config);
      removePawn(state, defender.id);
    }
    else markChanged(state, defender.id);
  }

  return report;
}

function executeAction(
  next: GameState,
  action: Manoeuvre,
  config: GameConfig,
): { combat: CombatReport | null } {
  let combat: CombatReport | null = null;

  switch (action.kind) {
    case "pawnMove": {
      const pawn = findPawn(next, action.pawnId);
      if (!pawn) throw new Error("Validated pawn is missing.");
      pawn.row = action.to.row;
      pawn.col = action.to.col;
      break;
    }

    case "tokenActivate": {
      const pawn = findPawn(next, action.pawnId);
      const token = findToken(next, action.tokenId);
      if (!pawn || !token) throw new Error("Validated pieces are missing.");

      if (token.type === "charge") {
        const gain = getChargeGain(pawn, config);
        if (gain > 0) {
          pawn.charges += gain;
          markChanged(next, pawn.id);
        }
        token.consumed = true;
        break;
      }

      if (token.type === "split") {
        const to = action.to;
        if (!to) throw new Error("Split target missing.");
        const half = Math.floor(pawn.charges / 2);
        pawn.charges -= half;
        const newPawn: Pawn = {
          id: `pawn-${pawn.owner}-${next.nextPawnNumber}`,
          owner: pawn.owner,
          row: to.row,
          col: to.col,
          charges: half,
        };
        next.nextPawnNumber += 1;
        next.pawns.push(newPawn);
        markChanged(next, pawn.id);
        markChanged(next, newPawn.id);
        token.consumed = true;
        break;
      }

      if (token.type === "attack") {
        const target = action.targetPawnId ? findPawn(next, action.targetPawnId) : undefined;
        if (!target) throw new Error("Attack target missing.");
        combat = resolveCombat(next, pawn, target, config);
        token.consumed = true;
        break;
      }

      break;
    }

    case "tokenPlace": {
      const token = findToken(next, action.tokenId);
      if (!token) throw new Error("Validated token is missing.");
      token.location = "board";
      token.row = action.to.row;
      token.col = action.to.col;
      token.consumed = false;
      break;
    }

    case "tokenStep": {
      const token = findToken(next, action.tokenId);
      if (!token) throw new Error("Validated token is missing.");
      token.row = action.to.row;
      token.col = action.to.col;
      break;
    }

    case "tokenFlip": {
      const token = findToken(next, action.tokenId);
      if (!token) throw new Error("Validated token is missing.");
      token.consumed = false;
      break;
    }

    case "tokenSwap": {
      const first = findToken(next, action.tokenId);
      const second = findToken(next, action.withTokenId);
      if (!first || !second) throw new Error("Validated tokens are missing.");
      const firstRow = first.row;
      const firstCol = first.col;
      first.row = second.row;
      first.col = second.col;
      second.row = firstRow;
      second.col = firstCol;
      break;
    }
  }

  return { combat };
}

/**
 * Award every zone to the player with strictly more charges in it, then update
 * each zone's persistent value for next round: a zone that paid out points
 * loses 1 value, a zone with no pawns at all gains 1 value, and an occupied
 * tie is left unchanged. Returns one award per zone in row-major order.
 */
function scoreBoardZones(state: GameState, config: GameConfig): ZoneAward[] {
  const grid = getZoneGridSize(config);
  const awards: ZoneAward[] = [];
  for (let zoneRow = 0; zoneRow < grid; zoneRow += 1) {
    for (let zoneCol = 0; zoneCol < grid; zoneCol += 1) {
      const zoneIndex = zoneRow * grid + zoneCol;
      const totals = getZoneChargeTotals(state, zoneIndex, config);
      const pawnCount = getZonePawnCount(state, zoneIndex, config);
      const winner: PlayerId | null =
        totals.top === totals.bottom ? null : totals.top > totals.bottom ? "top" : "bottom";
      const points = getZoneValue(state, zoneIndex, config);
      if (winner !== null && points > 0) {
        state.scores[winner] += points;
        state.zoneValueOffsets[zoneIndex] = (state.zoneValueOffsets[zoneIndex] ?? 0) - 1;
      } else if (pawnCount === 0) {
        state.zoneValueOffsets[zoneIndex] = (state.zoneValueOffsets[zoneIndex] ?? 0) + 1;
      }
      awards.push({
        zoneIndex,
        zoneRow,
        zoneCol,
        winner,
        points,
        topCharges: totals.top,
        bottomCharges: totals.bottom,
      });
    }
  }
  return awards;
}

/** Win check after end-of-round scoring: threshold leaders win, ties draw. */
function computeScoreWinner(state: GameState, config: GameConfig): Winner | null {
  const threshold = config.zones.winScore;
  const topReached = state.scores.top >= threshold;
  const bottomReached = state.scores.bottom >= threshold;
  if (!topReached && !bottomReached) return null;
  if (topReached && bottomReached) {
    if (state.scores.top === state.scores.bottom) return "draw";
    return state.scores.top > state.scores.bottom ? "top" : "bottom";
  }
  return topReached ? "top" : "bottom";
}

function endTurn(
  state: GameState,
  config: GameConfig,
  events: GameEvent[],
  reason: "manoeuvresSpent" | "noManoeuvres",
): void {
  const finishedPlayer = state.currentPlayer;
  events.push({ type: "turnEnded", player: finishedPlayer, reason });

  // A round is one turn for each player; the starting player opens every
  // round, so scoring happens when the other player finishes their turn.
  if (finishedPlayer !== config.startingPlayer) {
    const scoresBefore = { top: state.scores.top, bottom: state.scores.bottom };
    const awards = scoreBoardZones(state, config);
    events.push({
      type: "roundScored",
      round: state.round,
      awards,
      scoresBefore,
      scoresAfter: { top: state.scores.top, bottom: state.scores.bottom },
    });
    state.round += 1;

    const scoreWinner = computeScoreWinner(state, config);
    if (scoreWinner !== null) {
      state.winner = scoreWinner;
      events.push(
        scoreWinner === "draw"
          ? { type: "draw" }
          : { type: "gameOver", winner: scoreWinner },
      );
      return;
    }
  }

  const nextPlayer = otherPlayer(finishedPlayer);
  if (!hasAnyLegalAction(state, nextPlayer, config)) {
    state.winner = "draw";
    events.push({ type: "draw" });
    return;
  }

  state.currentPlayer = nextPlayer;
  state.manoeuvresLeft = config.rules.manoeuvresPerTurn;
  events.push({ type: "turnStarted", player: nextPlayer });
}

export function applyAction(
  state: GameState,
  action: Manoeuvre,
  config: GameConfig,
): ApplyResult {
  const validation = validateAction(state, action, config);
  if (!validation.ok) return validation;

  const next = cloneGameState(state);
  next.changedPawnIds = [];

  const { combat } = executeAction(next, action, config);
  next.manoeuvresLeft = Math.max(0, next.manoeuvresLeft - 1);

  const events: GameEvent[] = [];
  const winner = computeWinner(next);
  if (winner !== null) {
    next.winner = winner;
    events.push(winner === "draw" ? { type: "draw" } : { type: "gameOver", winner });
    return { ok: true, state: next, events, combat };
  }

  if (next.manoeuvresLeft <= 0) {
    endTurn(next, config, events, "manoeuvresSpent");
  } else if (!hasAnyLegalAction(next, next.currentPlayer, config)) {
    events.push({ type: "autoPassed", player: next.currentPlayer });
    endTurn(next, config, events, "noManoeuvres");
  }

  return { ok: true, state: next, events, combat };
}
