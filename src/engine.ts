import { otherPlayer } from "./config.ts";
import { PLAYER_IDS } from "./types.ts";
import type {
  ActionZone,
  ApSpend,
  ApStack,
  Axis,
  Coord,
  GameConfig,
  GameState,
  Pawn,
  PlayerId,
  ZoneAward,
  Winner,
} from "./types.ts";

// ─────────────────────────────────────────────────────────────────────────────
//  Public move / result types
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A single move in the AP ruleset. Move, shift and the three paid actions are
 * separate moves, and `endTurn` passes the turn without using anything.
 */
export type GameMove =
  | { kind: "move"; pawnId: string; to: Coord }
  | { kind: "shift"; from: Coord; to: Coord }
  | { kind: "charge"; pawnId: string; ap: ApSpend }
  | { kind: "attack"; pawnId: string; targetPawnId: string; ap: ApSpend }
  | { kind: "split"; pawnId: string; to: Coord; ap: ApSpend }
  | { kind: "endTurn" };

export type TurnEndReason = "allUsed" | "ended";

export type GameEvent =
  | { type: "turnEnded"; player: PlayerId; reason: TurnEndReason }
  | { type: "turnStarted"; player: PlayerId }
  | {
      type: "turnScored";
      /** Player whose start-of-turn scoring just ran. */
      player: PlayerId;
      /** Round in which the turn-start scoring happened (starts at 2). */
      round: number;
      /** Zones that paid points to this player, in row-major order. */
      awards: ZoneAward[];
      scoresBefore: Record<PlayerId, number>;
      scoresAfter: Record<PlayerId, number>;
    }
  | {
      type: "roundEnded";
      /** Round number that just ended (starts at 1). */
      round: number;
    }
  | { type: "gameOver"; winner: PlayerId }
  | { type: "draw" };

export interface CombatantReport {
  id: string;
  owner: PlayerId;
  chargesBefore: number;
  /** Temporary power bonus from the Attack action (0 for the defender). */
  powerBonus: number;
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

/** Pure preview of an Attack result, used by the AP spending panel. */
export interface AttackPreview {
  powerBonus: number;
  attackerPower: number;
  defenderPower: number;
  damageToAttacker: number;
  damageToDefender: number;
  attackerChargesAfter: number | null;
  defenderChargesAfter: number | null;
  attackerDestroyed: boolean;
  defenderDestroyed: boolean;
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

// ─────────────────────────────────────────────────────────────────────────────
//  AP tracks and generators
// ─────────────────────────────────────────────────────────────────────────────

export interface TrackPosition {
  owner: PlayerId;
  axis: Axis;
  /** 0 = first cell next to the generator, size - 1 = last cell (expires next). */
  index: number;
}

/** Corner cell where a player's two AP tracks meet (not part of either track). */
export function getApGenerator(player: PlayerId, config: GameConfig): Coord {
  const size = config.boardSize;
  return player === "top" ? { row: -1, col: -1 } : { row: size, col: size };
}

/**
 * Cells of one AP track, ordered away from the generator. Index 0 is the
 * first cell (where new AP spawn) and the last index is the cell whose
 * stacks are discarded after the next advance.
 */
export function getApTrackCells(player: PlayerId, axis: Axis, config: GameConfig): Coord[] {
  const size = config.boardSize;
  const cells: Coord[] = [];
  if (player === "top") {
    if (axis === "row") {
      for (let col = 0; col < size; col += 1) cells.push({ row: -1, col });
    } else {
      for (let row = 0; row < size; row += 1) cells.push({ row, col: -1 });
    }
  } else if (axis === "row") {
    for (let col = size - 1; col >= 0; col -= 1) cells.push({ row: size, col });
  } else {
    for (let row = size - 1; row >= 0; row -= 1) cells.push({ row, col: size });
  }
  return cells;
}

export function getApTracks(player: PlayerId, config: GameConfig): Record<Axis, Coord[]> {
  return {
    row: getApTrackCells(player, "row", config),
    col: getApTrackCells(player, "col", config),
  };
}

/** Track cell info for any action-ring coordinate, or null off the tracks. */
export function getTrackPosition(coord: Coord, config: GameConfig): TrackPosition | null {
  const size = config.boardSize;
  const inRange = (value: number): boolean =>
    Number.isInteger(value) && value >= 0 && value < size;
  if (coord.row === -1 && inRange(coord.col)) {
    return { owner: "top", axis: "row", index: coord.col };
  }
  if (coord.col === -1 && inRange(coord.row)) {
    return { owner: "top", axis: "col", index: coord.row };
  }
  if (coord.row === size && inRange(coord.col)) {
    return { owner: "bottom", axis: "row", index: size - 1 - coord.col };
  }
  if (coord.col === size && inRange(coord.row)) {
    return { owner: "bottom", axis: "col", index: size - 1 - coord.row };
  }
  return null;
}

/** Track cell of a pawn's row track (by its column) or column track (by its row). */
export function getApCellForPawn(pawn: Pawn, axis: Axis, config: GameConfig): Coord {
  const size = config.boardSize;
  if (axis === "row") {
    return { row: pawn.owner === "top" ? -1 : size, col: pawn.col };
  }
  return { row: pawn.row, col: pawn.owner === "top" ? -1 : size };
}

export function getApStackAt(state: GameState, coord: Coord): ApStack | undefined {
  return state.apStacks.find((stack) => stack.row === coord.row && stack.col === coord.col);
}

export function getApCountAt(state: GameState, coord: Coord): number {
  return getApStackAt(state, coord)?.count ?? 0;
}

export interface PawnApAccess {
  rowCell: Coord;
  colCell: Coord;
  rowCount: number;
  colCount: number;
  /** Track index of each cell (closer to expiry = larger). */
  rowIndex: number;
  colIndex: number;
}

/** The two AP cells a pawn may spend from, with their current counts. */
export function getPawnApAccess(state: GameState, pawn: Pawn, config: GameConfig): PawnApAccess {
  const rowCell = getApCellForPawn(pawn, "row", config);
  const colCell = getApCellForPawn(pawn, "col", config);
  const rowPosition = getTrackPosition(rowCell, config);
  const colPosition = getTrackPosition(colCell, config);
  return {
    rowCell,
    colCell,
    rowCount: getApCountAt(state, rowCell),
    colCount: getApCountAt(state, colCell),
    rowIndex: rowPosition?.index ?? 0,
    colIndex: colPosition?.index ?? 0,
  };
}

/**
 * The AP taken from each track when spending `total` AP, closest to expiring
 * first. Returns null when the pawn's two cells do not hold enough AP.
 */
export function distributeAp(
  closestCount: number,
  otherCount: number,
  total: number,
): { closest: number; other: number } | null {
  if (!Number.isInteger(total) || total < 0) return null;
  if (closestCount + otherCount < total) return null;
  const fromClosest = Math.min(closestCount, total);
  return { closest: fromClosest, other: total - fromClosest };
}

/**
 * Default spend of `total` AP for a pawn, taking from the stack closest to
 * the track's last cell first. Returns null if not enough AP is available.
 */
export function getDefaultApSpend(
  state: GameState,
  pawn: Pawn,
  total: number,
  config: GameConfig,
): ApSpend | null {
  const access = getPawnApAccess(state, pawn, config);
  if (access.rowCount + access.colCount < total) return null;
  const rowFirst = access.rowIndex >= access.colIndex;
  const closestCount = rowFirst ? access.rowCount : access.colCount;
  const otherCount = rowFirst ? access.colCount : access.rowCount;
  const split = distributeAp(closestCount, otherCount, total);
  if (!split) return null;
  return rowFirst
    ? { row: split.closest, col: split.other }
    : { row: split.other, col: split.closest };
}

/**
 * Advance all of the player's AP stacks one cell away from the generator
 * (discarding stacks pushed off the last cell), then spawn new AP in the
 * first cell of each track. Runs at the start of the owner's turn.
 */
function advanceAndSpawnAp(state: GameState, player: PlayerId, config: GameConfig): void {
  const cap = Math.max(1, Math.floor(config.rules.apStackCap));
  const spawnTotal = Math.max(0, Math.floor(config.rules.apSpawnPerTurn));
  const spawnByAxis: Record<Axis, number> = {
    row: Math.ceil(spawnTotal / 2),
    col: Math.floor(spawnTotal / 2),
  };
  const tracks = getApTracks(player, config);
  const kept = state.apStacks.filter((stack) => stack.owner !== player).map((stack) => ({ ...stack }));

  for (const axis of ["row", "col"] as const) {
    const cells = tracks[axis];
    const length = cells.length;
    const counts = new Array<number>(length).fill(0);
    for (const stack of state.apStacks) {
      if (stack.owner !== player) continue;
      const position = getTrackPosition(stack, config);
      if (!position || position.axis !== axis) continue;
      const nextIndex = position.index + 1;
      if (nextIndex >= length) continue; // discarded off the far end
      counts[nextIndex] = Math.min(cap, (counts[nextIndex] ?? 0) + stack.count);
    }
    const first = cells[0];
    if (first && spawnByAxis[axis] > 0) {
      counts[0] = Math.min(cap, (counts[0] ?? 0) + spawnByAxis[axis]);
    }
    for (let index = 0; index < length; index += 1) {
      const count = counts[index] ?? 0;
      const cell = cells[index];
      if (count > 0 && cell) kept.push({ owner: player, row: cell.row, col: cell.col, count });
    }
  }

  // Keep stack order stable: owners, then row track, then column track.
  const order = (stack: ApStack): number => {
    const position = getTrackPosition(stack, config);
    const ownerOrder = stack.owner === "top" ? 0 : 1;
    const axisOrder = position?.axis === "row" ? 0 : 1;
    return ownerOrder * 100 + axisOrder * 10 + (position?.index ?? 0);
  };
  kept.sort((a, b) => order(a) - order(b));
  state.apStacks = kept;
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

export function getPawnAt(state: GameState, row: number, col: number): Pawn | undefined {
  return state.pawns.find((pawn) => pawn.row === row && pawn.col === col);
}

function isFreeBoardCell(state: GameState, coord: Coord, size: number): boolean {
  return isInsideBoard(coord, size) && getPawnAt(state, coord.row, coord.col) === undefined;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Candidate generators (shared by validation, move generation and the UI)
// ─────────────────────────────────────────────────────────────────────────────

export function getRegularMoveTargets(
  state: GameState,
  pawnId: string,
  config: GameConfig,
): Coord[] {
  const pawn = findPawn(state, pawnId);
  if (!pawn) return [];
  // Pawns move like chess queens: any distance along a row, column or
  // diagonal. Pawns are obstacles, so the first pawn in a direction blocks
  // that cell and everything beyond it.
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

export function getAdjacentCells(coord: Coord, size: number): Coord[] {
  const cells: Coord[] = [];
  for (let dRow = -1; dRow <= 1; dRow += 1) {
    for (let dCol = -1; dCol <= 1; dCol += 1) {
      if (dRow === 0 && dCol === 0) continue;
      const cell = { row: coord.row + dRow, col: coord.col + dCol };
      if (isInsideBoard(cell, size)) cells.push(cell);
    }
  }
  return cells;
}

export function getAdjacentEnemies(state: GameState, pawnId: string): Pawn[] {
  const pawn = findPawn(state, pawnId);
  if (!pawn) return [];
  return state.pawns.filter(
    (other) => other.owner !== pawn.owner && isAdjacent(pawn, other),
  );
}

export function getAttackTargets(state: GameState, pawnId: string): string[] {
  return getAdjacentEnemies(state, pawnId).map((enemy) => enemy.id);
}

/** Free adjacent cells a pawn may split into (empty if it cannot split). */
export function getSplitTargets(state: GameState, pawnId: string, config: GameConfig): Coord[] {
  const pawn = findPawn(state, pawnId);
  if (!pawn || pawn.charges < config.rules.splitMinCharges) return [];
  return getAdjacentCells(pawn, config.boardSize).filter((cell) =>
    isFreeBoardCell(state, cell, config.boardSize),
  );
}

/** Charges a Charge action of `totalAp` AP would add after the hard cap. */
export function getChargeGainForAp(pawn: Pawn, totalAp: number, config: GameConfig): number {
  const ap = Number.isFinite(totalAp) ? Math.max(0, Math.floor(totalAp)) : 0;
  const gain = ap * Math.max(0, config.rules.chargeGainPerAp);
  const ceiling = Math.max(config.rules.maxPawnCharges, pawn.charges);
  const after = Math.min(pawn.charges + gain, ceiling);
  return Math.max(0, after - pawn.charges);
}

/** Temporary combat power an attacker gets for spending `totalAp` AP. */
export function getAttackBonus(totalAp: number, config: GameConfig): number {
  if (!Number.isFinite(totalAp)) return 0;
  const extraAp = Math.max(0, Math.floor(totalAp) - 1);
  return extraAp * Math.max(0, config.rules.attackBonusPerAp);
}

/** Combat power of a pawn without any temporary Attack bonus. */
export function getCombatPower(pawn: Pawn): number {
  return pawn.charges;
}

/**
 * Pure preview of an attack. Returns null when the target is not an adjacent
 * enemy of the attacker. Does not change any state.
 */
export function previewAttack(
  state: GameState,
  pawnId: string,
  targetPawnId: string,
  totalAp: number,
  config: GameConfig,
): AttackPreview | null {
  const attacker = findPawn(state, pawnId);
  const defender = findPawn(state, targetPawnId);
  if (!attacker || !defender) return null;
  if (attacker.owner === defender.owner) return null;
  if (!isAdjacent(attacker, defender)) return null;

  const powerBonus = getAttackBonus(totalAp, config);
  const attackerPower = attacker.charges + powerBonus;
  const defenderPower = defender.charges;
  const damageToAttacker = defenderPower;
  const damageToDefender = attackerPower;
  const attackerHurt = damageToAttacker > 0;
  const defenderHurt = damageToDefender > 0;
  const attackerDestroyed = attackerHurt && attacker.charges - damageToAttacker <= 0;
  const defenderDestroyed = defenderHurt && defender.charges - damageToDefender <= 0;
  return {
    powerBonus,
    attackerPower,
    defenderPower,
    damageToAttacker,
    damageToDefender,
    attackerChargesAfter: attackerDestroyed
      ? null
      : Math.max(0, attacker.charges - damageToAttacker),
    defenderChargesAfter: defenderDestroyed
      ? null
      : Math.max(0, defender.charges - damageToDefender),
    attackerDestroyed,
    defenderDestroyed,
  };
}

/** Cells a shift could move a stack to (adjacent on its track, cap respected). */
export function getShiftTargets(
  state: GameState,
  from: Coord,
  config: GameConfig,
): { legal: Coord[]; blocked: Coord[] } {
  const position = getTrackPosition(from, config);
  const stack = getApStackAt(state, from);
  if (!position || !stack) return { legal: [], blocked: [] };
  const cells = getApTrackCells(position.owner, position.axis, config);
  const cap = Math.max(1, Math.floor(config.rules.apStackCap));
  const legal: Coord[] = [];
  const blocked: Coord[] = [];
  for (const delta of [-1, 1]) {
    const index = position.index + delta;
    const cell = cells[index];
    if (!cell) continue; // shifting off the track is not a destination
    const count = getApCountAt(state, cell);
    if (count + stack.count > cap) blocked.push(cell);
    else legal.push(cell);
  }
  return { legal, blocked };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Initial state and cloning
// ─────────────────────────────────────────────────────────────────────────────

function resetTurnBudget(state: GameState, config: GameConfig): void {
  state.movesLeft = Math.max(0, Math.floor(config.rules.movesPerTurn));
  state.shiftsLeft = Math.max(0, Math.floor(config.rules.shiftsPerTurn));
  state.actionsLeft = Math.max(0, Math.floor(config.rules.actionsPerTurn));
}

export function createInitialState(config: GameConfig): GameState {
  const state: GameState = {
    pawns: [],
    apStacks: [],
    currentPlayer: config.startingPlayer,
    movesLeft: 0,
    shiftsLeft: 0,
    actionsLeft: 0,
    winner: null,
    changedPawnIds: [],
    nextPawnNumber: 1,
    scores: { top: 0, bottom: 0 },
    round: 1,
    zoneBonuses: new Array<number>(getZoneCount(config)).fill(0),
    zoneValueOffsets: new Array<number>(getZoneCount(config)).fill(0),
    zoneScoredThisRound: new Array<boolean>(getZoneCount(config)).fill(false),
  };

  let pawnCounter = 0;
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
  }
  state.nextPawnNumber = pawnCounter + 1;

  // The first turn's start also advances (nothing yet) and spawns AP.
  resetTurnBudget(state, config);
  advanceAndSpawnAp(state, state.currentPlayer, config);
  return state;
}

/** Fast deep copy of a game state, used by applyMove and the AI search. */
export function cloneGameState(state: GameState): GameState {
  return {
    pawns: state.pawns.map((pawn) => ({ ...pawn })),
    apStacks: state.apStacks.map((stack) => ({ ...stack })),
    currentPlayer: state.currentPlayer,
    movesLeft: state.movesLeft,
    shiftsLeft: state.shiftsLeft,
    actionsLeft: state.actionsLeft,
    winner: state.winner,
    changedPawnIds: state.changedPawnIds.slice(),
    nextPawnNumber: state.nextPawnNumber,
    scores: { top: state.scores.top, bottom: state.scores.bottom },
    round: state.round,
    zoneBonuses: state.zoneBonuses.slice(),
    zoneValueOffsets: state.zoneValueOffsets.slice(),
    zoneScoredThisRound: state.zoneScoredThisRound.slice(),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Validation
// ─────────────────────────────────────────────────────────────────────────────

function fail(error: string): ValidationFailure {
  return { ok: false, error };
}

function validateApSpend(
  state: GameState,
  pawn: Pawn,
  ap: ApSpend,
  config: GameConfig,
  options: { min?: number; exact?: number },
): string | null {
  if (!Number.isInteger(ap.row) || !Number.isInteger(ap.col) || ap.row < 0 || ap.col < 0) {
    return "AP amounts must be non-negative whole numbers.";
  }
  const access = getPawnApAccess(state, pawn, config);
  if (ap.row > access.rowCount) return "Not enough AP in that row track cell.";
  if (ap.col > access.colCount) return "Not enough AP in that column track cell.";
  const total = ap.row + ap.col;
  if (options.exact !== undefined) {
    if (total !== options.exact) {
      return `That action costs exactly ${options.exact} AP.`;
    }
  } else if (options.min !== undefined && total < options.min) {
    return `That action needs at least ${options.min} AP.`;
  }
  if (total <= 0) return "That action needs at least 1 AP.";
  return null;
}

function validateMove(state: GameState, move: GameMove, config: GameConfig): ValidationResult {
  if (state.winner !== null) return fail("The game is already over.");

  const current = state.currentPlayer;
  const size = config.boardSize;

  switch (move.kind) {
    case "move": {
      if (state.movesLeft <= 0) return fail("You already moved a pawn this turn.");
      const pawn = findPawn(state, move.pawnId);
      if (!pawn) return fail("Pawn not found.");
      if (pawn.owner !== current) return fail("That pawn belongs to the other player.");
      if (!isInsideBoard(move.to, size)) return fail("Choose a board cell.");
      if (getPawnAt(state, move.to.row, move.to.col)) return fail("That cell is occupied.");
      if (!getRegularMoveTargets(state, pawn.id, config).some((cell) => isSameCoord(cell, move.to))) {
        const rowDistance = Math.abs(pawn.row - move.to.row);
        const colDistance = Math.abs(pawn.col - move.to.col);
        if (rowDistance !== 0 && colDistance !== 0 && rowDistance !== colDistance) {
          return fail("A pawn can only move along a row, column or diagonal.");
        }
        return fail("Another pawn blocks that path.");
      }
      return { ok: true };
    }

    case "shift": {
      if (state.shiftsLeft <= 0) return fail("You already shifted an AP stack this turn.");
      const fromPosition = getTrackPosition(move.from, config);
      if (!fromPosition) return fail("Choose a stack on an AP track.");
      if (fromPosition.owner !== current) return fail("That AP stack belongs to the other player.");
      const stack = getApStackAt(state, move.from);
      if (!stack) return fail("There is no AP stack there.");
      const toPosition = getTrackPosition(move.to, config);
      if (!toPosition) return fail("A stack must stay on its AP track.");
      if (toPosition.owner !== fromPosition.owner || toPosition.axis !== fromPosition.axis) {
        return fail("A stack can only move along its own AP track.");
      }
      if (Math.abs(toPosition.index - fromPosition.index) !== 1) {
        return fail("Shift a stack one cell along its track.");
      }
      const cap = Math.max(1, Math.floor(config.rules.apStackCap));
      const destinationCount = getApCountAt(state, move.to);
      if (destinationCount + stack.count > cap) {
        return fail(`A cell can hold at most ${cap} AP.`);
      }
      return { ok: true };
    }

    case "charge": {
      if (state.actionsLeft <= 0) return fail("You already used your action this turn.");
      const pawn = findPawn(state, move.pawnId);
      if (!pawn) return fail("Pawn not found.");
      if (pawn.owner !== current) return fail("That pawn belongs to the other player.");
      if (pawn.charges >= config.rules.maxPawnCharges) {
        return fail(`This pawn already has the maximum ${config.rules.maxPawnCharges} charges.`);
      }
      const spendError = validateApSpend(state, pawn, move.ap, config, {
        min: config.rules.actionCosts.charge,
      });
      if (spendError) return fail(spendError);
      if (getChargeGainForAp(pawn, move.ap.row + move.ap.col, config) <= 0) {
        return fail("That Charge would not add any charges.");
      }
      return { ok: true };
    }

    case "attack": {
      if (state.actionsLeft <= 0) return fail("You already used your action this turn.");
      const pawn = findPawn(state, move.pawnId);
      if (!pawn) return fail("Pawn not found.");
      if (pawn.owner !== current) return fail("That pawn belongs to the other player.");
      const target = findPawn(state, move.targetPawnId);
      if (!target) return fail("Target pawn not found.");
      if (target.owner === current) return fail("You can only attack an enemy pawn.");
      if (!isAdjacent(pawn, target)) return fail("Choose an adjacent enemy pawn to attack.");
      const spendError = validateApSpend(state, pawn, move.ap, config, {
        min: config.rules.actionCosts.attack,
      });
      if (spendError) return fail(spendError);
      return { ok: true };
    }

    case "split": {
      if (state.actionsLeft <= 0) return fail("You already used your action this turn.");
      const pawn = findPawn(state, move.pawnId);
      if (!pawn) return fail("Pawn not found.");
      if (pawn.owner !== current) return fail("That pawn belongs to the other player.");
      if (pawn.charges < config.rules.splitMinCharges) {
        return fail(`A pawn needs at least ${config.rules.splitMinCharges} charges to split.`);
      }
      const spendError = validateApSpend(state, pawn, move.ap, config, {
        exact: config.rules.actionCosts.split,
      });
      if (spendError) return fail(spendError);
      if (!isInsideBoard(move.to, size)) return fail("Choose a free adjacent board cell.");
      if (!isAdjacent(pawn, move.to)) return fail("Choose a free adjacent board cell.");
      if (getPawnAt(state, move.to.row, move.to.col)) {
        return fail("Choose a free adjacent board cell.");
      }
      return { ok: true };
    }

    case "endTurn":
      return { ok: true };
  }

  return fail("Unknown move.");
}

// ─────────────────────────────────────────────────────────────────────────────
//  Applying a move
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
  attackerBonus: number,
  config: GameConfig,
): CombatReport {
  const attackerBefore = attacker.charges;
  const defenderBefore = defender.charges;
  const attackerPower = attackerBefore + attackerBonus;
  const defenderPower = defenderBefore;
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
      powerBonus: attackerBonus,
      power: attackerPower,
      chargesAfter: attackerDestroyed ? null : Math.max(0, attacker.charges),
      destroyed: attackerDestroyed,
    },
    defender: {
      id: defender.id,
      owner: defender.owner,
      chargesBefore: defenderBefore,
      powerBonus: 0,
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
    } else markChanged(state, attacker.id);
  }
  if (defenderHurt) {
    if (defenderDestroyed) {
      addKillBonus(state, defender, config);
      removePawn(state, defender.id);
    } else markChanged(state, defender.id);
  }

  return report;
}

function spendAp(state: GameState, pawn: Pawn, ap: ApSpend, config: GameConfig): void {
  const access = getPawnApAccess(state, pawn, config);
  const spendFrom = (cell: Coord, amount: number): void => {
    if (amount <= 0) return;
    const stack = getApStackAt(state, cell);
    if (!stack) return;
    stack.count -= amount;
    if (stack.count <= 0) {
      state.apStacks = state.apStacks.filter((item) => item !== stack);
    }
  };
  spendFrom(access.rowCell, ap.row);
  spendFrom(access.colCell, ap.col);
}

function executeMove(
  next: GameState,
  move: GameMove,
  config: GameConfig,
): { combat: CombatReport | null } {
  let combat: CombatReport | null = null;

  switch (move.kind) {
    case "move": {
      const pawn = findPawn(next, move.pawnId);
      if (!pawn) throw new Error("Validated pawn is missing.");
      pawn.row = move.to.row;
      pawn.col = move.to.col;
      break;
    }

    case "shift": {
      const source = getApStackAt(next, move.from);
      if (!source) throw new Error("Validated AP stack is missing.");
      const destination = getApStackAt(next, move.to);
      if (destination) {
        destination.count += source.count;
        next.apStacks = next.apStacks.filter((stack) => stack !== source);
      } else {
        source.row = move.to.row;
        source.col = move.to.col;
      }
      break;
    }

    case "charge": {
      const pawn = findPawn(next, move.pawnId);
      if (!pawn) throw new Error("Validated pawn is missing.");
      spendAp(next, pawn, move.ap, config);
      const gain = getChargeGainForAp(pawn, move.ap.row + move.ap.col, config);
      if (gain > 0) {
        pawn.charges += gain;
        markChanged(next, pawn.id);
      }
      break;
    }

    case "attack": {
      const pawn = findPawn(next, move.pawnId);
      const target = findPawn(next, move.targetPawnId);
      if (!pawn || !target) throw new Error("Validated combatants are missing.");
      spendAp(next, pawn, move.ap, config);
      const bonus = getAttackBonus(move.ap.row + move.ap.col, config);
      combat = resolveCombat(next, pawn, target, bonus, config);
      break;
    }

    case "split": {
      const pawn = findPawn(next, move.pawnId);
      if (!pawn) throw new Error("Validated pawn is missing.");
      spendAp(next, pawn, move.ap, config);
      const half = Math.floor(pawn.charges / 2);
      pawn.charges -= half;
      const newPawn: Pawn = {
        id: `pawn-${pawn.owner}-${next.nextPawnNumber}`,
        owner: pawn.owner,
        row: move.to.row,
        col: move.to.col,
        charges: half,
      };
      next.nextPawnNumber += 1;
      next.pawns.push(newPawn);
      markChanged(next, pawn.id);
      markChanged(next, newPawn.id);
      break;
    }

    case "endTurn":
      break;
  }

  return { combat };
}

/**
 * Award the scoring player every zone they control (strictly more charges than
 * the opponent). Zones that are worth 0 award nothing and are not marked for the
 * end-of-round value decrement. Returns the zones that paid out, in row-major
 * order.
 */
function scorePlayerZones(state: GameState, config: GameConfig): ZoneAward[] {
  const player = state.currentPlayer;
  const grid = getZoneGridSize(config);
  const awards: ZoneAward[] = [];
  for (let zoneRow = 0; zoneRow < grid; zoneRow += 1) {
    for (let zoneCol = 0; zoneCol < grid; zoneCol += 1) {
      const zoneIndex = zoneRow * grid + zoneCol;
      const totals = getZoneChargeTotals(state, zoneIndex, config);
      const winner: PlayerId | null =
        totals.top === totals.bottom ? null : totals.top > totals.bottom ? "top" : "bottom";
      const points = getZoneValue(state, zoneIndex, config);
      if (winner !== player || points <= 0) continue;
      state.scores[player] += points;
      state.zoneScoredThisRound[zoneIndex] = true;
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

/**
 * Apply the end-of-round zone value rules after every player has had a turn:
 * a zone that paid out this round loses 1 value, a zone that paid nothing and
 * has no pawns gains 1 value, and anything else keeps its value. The per-round
 * scoring flags are then cleared for the next round. A zone that paid out and
 * was later emptied only takes the decrement.
 */
function applyEndOfRoundZoneAdjustments(state: GameState, config: GameConfig): void {
  const grid = getZoneGridSize(config);
  for (let zoneRow = 0; zoneRow < grid; zoneRow += 1) {
    for (let zoneCol = 0; zoneCol < grid; zoneCol += 1) {
      const zoneIndex = zoneRow * grid + zoneCol;
      if (state.zoneScoredThisRound[zoneIndex] === true) {
        state.zoneValueOffsets[zoneIndex] = (state.zoneValueOffsets[zoneIndex] ?? 0) - 1;
      } else if (getZonePawnCount(state, zoneIndex, config) === 0) {
        state.zoneValueOffsets[zoneIndex] = (state.zoneValueOffsets[zoneIndex] ?? 0) + 1;
      }
      state.zoneScoredThisRound[zoneIndex] = false;
    }
  }
}

/** Win check after a player's start-of-turn scoring: threshold leaders win, ties draw. */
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

/**
 * Begin the active player's turn. From round 2 onward the player first scores
 * every zone they control; scoring can end the game immediately. If play
 * continues, the usual turn-start AP advance and spawn run.
 */
function startTurn(state: GameState, config: GameConfig, events: GameEvent[]): void {
  const player = state.currentPlayer;

  if (state.round >= 2) {
    const scoresBefore = { top: state.scores.top, bottom: state.scores.bottom };
    const awards = scorePlayerZones(state, config);
    events.push({
      type: "turnScored",
      player,
      round: state.round,
      awards,
      scoresBefore,
      scoresAfter: { top: state.scores.top, bottom: state.scores.bottom },
    });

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

  advanceAndSpawnAp(state, player, config);
  events.push({ type: "turnStarted", player });
}

function endTurn(
  state: GameState,
  config: GameConfig,
  events: GameEvent[],
  reason: TurnEndReason,
): void {
  const finishedPlayer = state.currentPlayer;
  events.push({ type: "turnEnded", player: finishedPlayer, reason });

  // A round is one turn for each player. The starting player opens every round,
  // so the non-starting player finishing their turn ends the round and applies
  // its zone value adjustments before the next round's first turn begins.
  if (finishedPlayer !== config.startingPlayer) {
    applyEndOfRoundZoneAdjustments(state, config);
    events.push({ type: "roundEnded", round: state.round });
    state.round += 1;
  }

  const nextPlayer = otherPlayer(finishedPlayer);
  state.currentPlayer = nextPlayer;
  resetTurnBudget(state, config);
  startTurn(state, config, events);
}

/**
 * Every legal move for the side to move, including endTurn. Built from the
 * same helpers as validation and the UI; each generated move is accepted by
 * applyMove when the state is valid for the side to move.
 */
export function getLegalMoves(state: GameState, config: GameConfig): GameMove[] {
  if (state.winner !== null) return [];
  const player = state.currentPlayer;
  const ownPawns = state.pawns.filter((pawn) => pawn.owner === player);
  const moves: GameMove[] = [];

  if (state.movesLeft > 0) {
    for (const pawn of ownPawns) {
      for (const to of getRegularMoveTargets(state, pawn.id, config)) {
        moves.push({ kind: "move", pawnId: pawn.id, to });
      }
    }
  }

  if (state.shiftsLeft > 0) {
    for (const stack of state.apStacks) {
      if (stack.owner !== player) continue;
      const from = { row: stack.row, col: stack.col };
      const targets = getShiftTargets(state, from, config);
      for (const to of targets.legal) {
        moves.push({ kind: "shift", from, to });
      }
    }
  }

  if (state.actionsLeft > 0) {
    const cap = Math.max(1, Math.floor(config.rules.apStackCap));
    for (const pawn of ownPawns) {
      const access = getPawnApAccess(state, pawn, config);
      const rowMax = Math.min(access.rowCount, cap);
      const colMax = Math.min(access.colCount, cap);
      if (rowMax + colMax <= 0) continue;

      if (pawn.charges < config.rules.maxPawnCharges) {
        for (let row = 0; row <= rowMax; row += 1) {
          for (let col = 0; col <= colMax; col += 1) {
            const total = row + col;
            if (total < config.rules.actionCosts.charge) continue;
            if (getChargeGainForAp(pawn, total, config) <= 0) continue;
            moves.push({ kind: "charge", pawnId: pawn.id, ap: { row, col } });
          }
        }
      }

      const enemies = getAdjacentEnemies(state, pawn.id);
      if (enemies.length > 0) {
        for (let row = 0; row <= rowMax; row += 1) {
          for (let col = 0; col <= colMax; col += 1) {
            const total = row + col;
            if (total < config.rules.actionCosts.attack) continue;
            for (const enemy of enemies) {
              moves.push({
                kind: "attack",
                pawnId: pawn.id,
                targetPawnId: enemy.id,
                ap: { row, col },
              });
            }
          }
        }
      }

      if (pawn.charges >= config.rules.splitMinCharges) {
        const splitCells = getSplitTargets(state, pawn.id, config);
        if (splitCells.length > 0) {
          const cost = config.rules.actionCosts.split;
          for (let row = 0; row <= rowMax; row += 1) {
            const col = cost - row;
            if (col < 0 || col > colMax) continue;
            for (const to of splitCells) {
              moves.push({ kind: "split", pawnId: pawn.id, to, ap: { row, col } });
            }
          }
        }
      }
    }
  }

  moves.push({ kind: "endTurn" });
  return moves;
}

export function applyMove(
  state: GameState,
  move: GameMove,
  config: GameConfig,
): ApplyResult {
  const validation = validateMove(state, move, config);
  if (!validation.ok) return validation;

  const next = cloneGameState(state);
  next.changedPawnIds = [];
  const events: GameEvent[] = [];

  if (move.kind === "endTurn") {
    endTurn(next, config, events, "ended");
    return { ok: true, state: next, events, combat: null };
  }

  const { combat } = executeMove(next, move, config);
  if (move.kind === "move") next.movesLeft = Math.max(0, next.movesLeft - 1);
  else if (move.kind === "shift") next.shiftsLeft = Math.max(0, next.shiftsLeft - 1);
  else next.actionsLeft = Math.max(0, next.actionsLeft - 1);

  const winner = computeWinner(next);
  if (winner !== null) {
    next.winner = winner;
    events.push(winner === "draw" ? { type: "draw" } : { type: "gameOver", winner });
    return { ok: true, state: next, events, combat };
  }

  if (next.movesLeft <= 0 && next.shiftsLeft <= 0 && next.actionsLeft <= 0) {
    endTurn(next, config, events, "allUsed");
  }

  return { ok: true, state: next, events, combat };
}
