import type { EvalWeights } from "../../src/ai.ts";
import type { InitialPawn, PlayerId, RulesConfig, ZonesConfig } from "../../src/types.ts";
import { ARENA_LIMITS } from "./defaults.ts";
import { WEIGHT_KEYS } from "./schema.ts";
import type {
  AdjudicationMode,
  ArenaAiSettings,
  ArenaRunSettings,
  ParticipantId,
  TunableGameConfig,
} from "./types.ts";

export class ArenaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ArenaValidationError";
  }
}

function fail(path: string, expectation: string): never {
  throw new ArenaValidationError(`${path} ${expectation}`);
}

function asRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(path, "must be an object.");
  }
  return value as Record<string, unknown>;
}

function asInteger(value: unknown, path: string, min: number, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    const range = max === Number.MAX_SAFE_INTEGER ? `at least ${min}` : `between ${min} and ${max}`;
    fail(path, `must be an integer ${range}.`);
  }
  return value;
}

function asNumber(value: unknown, path: string, min: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min) {
    fail(path, `must be a finite number of at least ${min}.`);
  }
  return value;
}

function asFiniteNumber(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail(path, "must be a finite number.");
  }
  return value;
}

function asBoolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") fail(path, "must be true or false.");
  return value;
}

function asEnum<T extends string>(value: unknown, path: string, options: readonly T[]): T {
  if (typeof value !== "string" || !options.includes(value as T)) {
    fail(path, `must be one of: ${options.join(", ")}.`);
  }
  return value as T;
}

function asName(value: unknown, path: string, maxLength: number): string {
  if (typeof value !== "string") fail(path, "must be a string.");
  const name = value.trim();
  if (name === "") fail(path, "must not be empty.");
  if (name.length > maxLength) fail(path, `must be at most ${maxLength} characters.`);
  return name;
}

function asOptionalIdentifier(value: unknown, path: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") fail(path, "must be a string or null.");
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (trimmed.length > 200) fail(path, "must be at most 200 characters.");
  return trimmed;
}

function asNullableNumber(value: unknown, path: string, min: number): number | null {
  if (value === null) return null;
  return asNumber(value, path, min);
}

function parseWeights(value: unknown, path: string): EvalWeights {
  const record = asRecord(value, path);
  const weights = {} as Record<keyof EvalWeights, number>;
  for (const key of WEIGHT_KEYS) {
    weights[key] = asFiniteNumber(record[key], `${path}.${String(key)}`);
  }
  return weights;
}

function parseParticipant(value: unknown, path: string): ArenaAiSettings {
  const record = asRecord(value, path);
  return {
    name: asName(record.name, `${path}.name`, 120),
    preset: asOptionalIdentifier(record.preset, `${path}.preset`),
    maxDepth: asInteger(record.maxDepth, `${path}.maxDepth`, 1, ARENA_LIMITS.maxDepth),
    timeBudgetMs: asNullableNumber(record.timeBudgetMs, `${path}.timeBudgetMs`, 0),
    temperature: asNullableNumber(record.temperature, `${path}.temperature`, 0),
    weights: parseWeights(record.weights, `${path}.weights`),
  };
}

function parsePawns(
  value: unknown,
  path: string,
  boardSize: number,
  occupied: Set<string>,
): InitialPawn[] {
  if (!Array.isArray(value)) fail(path, "must be an array.");
  if (value.length < 1) fail(path, "must contain at least one pawn.");
  if (value.length > ARENA_LIMITS.maxPawnsPerSide) {
    fail(path, `must contain at most ${ARENA_LIMITS.maxPawnsPerSide} pawns.`);
  }
  return value.map((entry, index) => {
    const pawnPath = `${path}[${index}]`;
    const record = asRecord(entry, pawnPath);
    const row = asInteger(record.row, `${pawnPath}.row`, 0, boardSize - 1);
    const col = asInteger(record.col, `${pawnPath}.col`, 0, boardSize - 1);
    const charges = asInteger(record.charges, `${pawnPath}.charges`, 0);
    const cell = `${row},${col}`;
    if (occupied.has(cell)) {
      fail(pawnPath, `must not share the starting cell (${row}, ${col}) with another pawn.`);
    }
    occupied.add(cell);
    return { row, col, charges };
  });
}

function parseRules(value: unknown, path: string): RulesConfig {
  const record = asRecord(value, path);
  const actionCosts = asRecord(record.actionCosts, `${path}.actionCosts`);
  return {
    movesPerTurn: asInteger(record.movesPerTurn, `${path}.movesPerTurn`, 0),
    shiftsPerTurn: asInteger(record.shiftsPerTurn, `${path}.shiftsPerTurn`, 0),
    actionsPerTurn: asInteger(record.actionsPerTurn, `${path}.actionsPerTurn`, 0),
    apSpawnPerTurn: asInteger(record.apSpawnPerTurn, `${path}.apSpawnPerTurn`, 0),
    apStackCap: asInteger(record.apStackCap, `${path}.apStackCap`, 1),
    actionCosts: {
      charge: asInteger(actionCosts.charge, `${path}.actionCosts.charge`, 0),
      attack: asInteger(actionCosts.attack, `${path}.actionCosts.attack`, 0),
      split: asInteger(actionCosts.split, `${path}.actionCosts.split`, 0),
    },
    chargeGainPerAp: asInteger(record.chargeGainPerAp, `${path}.chargeGainPerAp`, 0),
    attackBonusPerAp: asInteger(record.attackBonusPerAp, `${path}.attackBonusPerAp`, 0),
    maxPawnCharges: asInteger(record.maxPawnCharges, `${path}.maxPawnCharges`, 1),
    splitMinCharges: asInteger(record.splitMinCharges, `${path}.splitMinCharges`, 0),
  };
}

function parseZones(value: unknown, path: string, boardSize: number): ZonesConfig {
  const record = asRecord(value, path);
  const size = asInteger(record.size, `${path}.size`, 1, boardSize);
  const gridSize = Math.ceil(boardSize / size);
  if (!Array.isArray(record.values)) fail(`${path}.values`, "must be an array.");
  if (record.values.length !== gridSize) {
    fail(
      `${path}.values`,
      `must have ${gridSize} rows for board size ${boardSize} and zone size ${size}.`,
    );
  }
  const values = record.values.map((row, rowIndex) => {
    if (!Array.isArray(row)) fail(`${path}.values[${rowIndex}]`, "must be an array.");
    if (row.length !== gridSize) {
      fail(
        `${path}.values[${rowIndex}]`,
        `must have ${gridSize} entries for board size ${boardSize} and zone size ${size}.`,
      );
    }
    return row.map((entry, colIndex) =>
      asInteger(entry, `${path}.values[${rowIndex}][${colIndex}]`, 0),
    );
  });
  return {
    size,
    values,
    killBonusCap: asInteger(record.killBonusCap, `${path}.killBonusCap`, 0),
    winScore: asInteger(record.winScore, `${path}.winScore`, 1),
  };
}

function parseGame(value: unknown, path: string): TunableGameConfig {
  const record = asRecord(value, path);
  const startingPlayer = asEnum<PlayerId>(record.startingPlayer, `${path}.startingPlayer`, [
    "bottom",
    "top",
  ]);
  const boardSize = asInteger(
    record.boardSize,
    `${path}.boardSize`,
    ARENA_LIMITS.minBoardSize,
    ARENA_LIMITS.maxBoardSize,
  );
  const playersRecord = asRecord(record.players, `${path}.players`);
  const occupied = new Set<string>();
  const top = asRecord(playersRecord.top, `${path}.players.top`);
  const bottom = asRecord(playersRecord.bottom, `${path}.players.bottom`);
  return {
    startingPlayer,
    boardSize,
    players: {
      top: { pawns: parsePawns(top.pawns, `${path}.players.top.pawns`, boardSize, occupied) },
      bottom: {
        pawns: parsePawns(bottom.pawns, `${path}.players.bottom.pawns`, boardSize, occupied),
      },
    },
    rules: parseRules(record.rules, `${path}.rules`),
    zones: parseZones(record.zones, `${path}.zones`, boardSize),
  };
}

/** Validate and normalize a browser run request. */
export function parseRunSettings(value: unknown): ArenaRunSettings {
  const record = asRecord(value, "settings");
  const participantsRecord = asRecord(record.participants, "settings.participants");
  const participantIds: readonly ParticipantId[] = ["A", "B"];
  const participants = {} as Record<ParticipantId, ArenaAiSettings>;
  for (const participant of participantIds) {
    participants[participant] = parseParticipant(
      participantsRecord[participant],
      `settings.participants.${participant}`,
    );
  }
  return {
    matches: asInteger(record.matches, "settings.matches", 1, ARENA_LIMITS.maxMatches),
    workers: asInteger(record.workers, "settings.workers", 1, ARENA_LIMITS.maxWorkers),
    maxMoves: asInteger(record.maxMoves, "settings.maxMoves", 1, ARENA_LIMITS.maxMoves),
    adjudicate: asEnum<AdjudicationMode>(record.adjudicate, "settings.adjudicate", [
      "material",
      "draw",
    ]),
    swapSides: asBoolean(record.swapSides, "settings.swapSides"),
    seed: asOptionalIdentifier(record.seed, "settings.seed"),
    participants,
    game: parseGame(record.game, "settings.game"),
  };
}
