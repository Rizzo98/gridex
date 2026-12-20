// Wire protocol and small pure helpers for online matches.
// The host is authoritative: it sends full game snapshots; the guest sends manoeuvres.

import type { CombatReport, GameEvent, Manoeuvre } from "./engine.ts";
import { TOKEN_TYPES } from "./types.ts";
import type {
  ActionToken,
  Coord,
  GameState,
  Pawn,
  PlayerId,
  TokenType,
  Winner,
} from "./types.ts";

export const PROTOCOL_VERSION = 4;
export const MATCH_PEER_PREFIX = "wargame-v4-";
export const MATCH_CODE_LENGTH = 6;
/** Ambiguous characters (0/O, 1/I/L) are left out so codes are easy to read aloud. */
export const MATCH_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateMatchCode(random: () => number = Math.random): string {
  let code = "";
  for (let index = 0; index < MATCH_CODE_LENGTH; index += 1) {
    const pick = Math.floor(random() * MATCH_CODE_ALPHABET.length);
    code += MATCH_CODE_ALPHABET.charAt(((pick % MATCH_CODE_ALPHABET.length) + MATCH_CODE_ALPHABET.length) % MATCH_CODE_ALPHABET.length);
  }
  return code;
}

/** Accepts lowercase, spaces and dashes when someone types a shared code by hand. */
export function normalizeMatchCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isValidMatchCode(value: string): boolean {
  const code = normalizeMatchCode(value);
  if (code.length !== MATCH_CODE_LENGTH) return false;
  for (const character of code) {
    if (!MATCH_CODE_ALPHABET.includes(character)) return false;
  }
  return true;
}

/** Returns a clean code, or null when the input cannot be a match code. */
export function matchCodeFromInput(value: string): string | null {
  const code = normalizeMatchCode(value);
  return isValidMatchCode(code) ? code : null;
}

export function matchPeerId(code: string): string {
  return `${MATCH_PEER_PREFIX}${normalizeMatchCode(code)}`;
}

export function buildInviteUrl(href: string, code: string): string {
  const url = new URL(href);
  url.searchParams.set("join", normalizeMatchCode(code));
  url.hash = "";
  return url.toString();
}

// ─────────────────────────────────────────────────────────────────────────────
//  Messages
// ─────────────────────────────────────────────────────────────────────────────

/** Liveness traffic handled inside the transport layer. */
export type HeartbeatMessage = { t: "ping" } | { t: "sleep" } | { t: "wake" };

export type ClientMessage =
  | { t: "join"; v: number; code: string }
  | { t: "action"; action: Manoeuvre }
  | { t: "undo" }
  | { t: "reset" }
  | { t: "leave" }
  | HeartbeatMessage;

/** Client messages that reach the game layer (handshake, leave and heartbeats are handled by the link). */
export type ClientGameMessage = Extract<ClientMessage, { t: "action" | "undo" | "reset" }>;

export type MatchEffect =
  | { kind: "action"; events: GameEvent[]; combat: CombatReport | null }
  | { kind: "undo" }
  | { kind: "reset" }
  | { kind: "sync" };

export interface WelcomeMessage {
  t: "welcome";
  v: number;
  code: string;
  state: GameState;
  canUndo: boolean;
}

export interface StateMessage {
  t: "state";
  state: GameState;
  canUndo: boolean;
  effect: MatchEffect;
}

export type HostMessage =
  | WelcomeMessage
  | StateMessage
  | { t: "reject"; error: string }
  | { t: "closed"; reason: "host-left" }
  | HeartbeatMessage;

/** Host messages that reach the game layer (welcome, closure and heartbeats are handled by the link). */
export type HostGameMessage = Extract<HostMessage, { t: "state" | "reject" }>;

export function isHeartbeatMessage(value: { t: string }): value is HeartbeatMessage {
  return value.t === "ping" || value.t === "sleep" || value.t === "wake";
}

// ─────────────────────────────────────────────────────────────────────────────
//  Shape checks
// ─────────────────────────────────────────────────────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isShortString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 64;
}

function isPlayerId(value: unknown): value is PlayerId {
  return value === "top" || value === "bottom";
}

function isWinner(value: unknown): value is Winner {
  return value === "top" || value === "bottom" || value === "draw";
}

function isScoreRecord(value: unknown): value is Record<PlayerId, number> {
  if (!isRecord(value)) return false;
  return (
    typeof value.top === "number" &&
    Number.isSafeInteger(value.top) &&
    value.top >= 0 &&
    typeof value.bottom === "number" &&
    Number.isSafeInteger(value.bottom) &&
    value.bottom >= 0
  );
}

function isTokenType(value: unknown): value is TokenType {
  return typeof value === "string" && (TOKEN_TYPES as readonly string[]).includes(value);
}

function parseCoord(value: unknown): Coord | null {
  if (!isRecord(value)) return null;
  const { row, col } = value;
  if (typeof row !== "number" || typeof col !== "number") return null;
  if (!Number.isSafeInteger(row) || !Number.isSafeInteger(col)) return null;
  // The default board is 6×6 (action cells sit at -1 and size); allow headroom for custom boards.
  if (row < -1 || row > 32 || col < -1 || col > 32) return null;
  return { row, col };
}

export function parseManoeuvre(value: unknown): Manoeuvre | null {
  if (!isRecord(value)) return null;

  switch (value.kind) {
    case "pawnMove": {
      if (!isShortString(value.pawnId)) return null;
      const to = parseCoord(value.to);
      if (!to) return null;
      return { kind: "pawnMove", pawnId: value.pawnId, to };
    }

    case "tokenActivate": {
      if (!isShortString(value.pawnId) || !isShortString(value.tokenId)) return null;
      const action: Extract<Manoeuvre, { kind: "tokenActivate" }> = {
        kind: "tokenActivate",
        pawnId: value.pawnId,
        tokenId: value.tokenId,
      };
      if (value.to !== undefined) {
        const to = parseCoord(value.to);
        if (!to) return null;
        action.to = to;
      }
      if (value.targetPawnId !== undefined) {
        if (!isShortString(value.targetPawnId)) return null;
        action.targetPawnId = value.targetPawnId;
      }
      return action;
    }

    case "tokenPlace":
    case "tokenStep": {
      if (!isShortString(value.tokenId)) return null;
      const to = parseCoord(value.to);
      if (!to) return null;
      return { kind: value.kind, tokenId: value.tokenId, to };
    }

    case "tokenFlip": {
      if (!isShortString(value.tokenId)) return null;
      return { kind: "tokenFlip", tokenId: value.tokenId };
    }

    case "tokenSwap": {
      if (!isShortString(value.tokenId) || !isShortString(value.withTokenId)) return null;
      return { kind: "tokenSwap", tokenId: value.tokenId, withTokenId: value.withTokenId };
    }

    default:
      return null;
  }
}

function isPawn(value: unknown): value is Pawn {
  if (!isRecord(value)) return false;
  return (
    isShortString(value.id) &&
    isPlayerId(value.owner) &&
    typeof value.row === "number" &&
    Number.isSafeInteger(value.row) &&
    value.row >= 0 &&
    value.row <= 32 &&
    typeof value.col === "number" &&
    Number.isSafeInteger(value.col) &&
    value.col >= 0 &&
    value.col <= 32 &&
    isFiniteNumber(value.charges)
  );
}

function isActionToken(value: unknown): value is ActionToken {
  if (!isRecord(value)) return false;
  if (
    !isShortString(value.id) ||
    !isTokenType(value.type) ||
    !isPlayerId(value.owner) ||
    typeof value.consumed !== "boolean"
  ) {
    return false;
  }
  if (value.location === "hand") return value.row === null && value.col === null;
  if (value.location !== "board") return false;
  return (
    typeof value.row === "number" &&
    Number.isSafeInteger(value.row) &&
    value.row >= -1 &&
    value.row <= 32 &&
    typeof value.col === "number" &&
    Number.isSafeInteger(value.col) &&
    value.col >= -1 &&
    value.col <= 32
  );
}

export function isGameState(value: unknown): value is GameState {
  if (!isRecord(value)) return false;
  if (!Array.isArray(value.pawns) || !value.pawns.every(isPawn)) return false;
  if (!Array.isArray(value.tokens) || !value.tokens.every(isActionToken)) return false;
  if (!Array.isArray(value.changedPawnIds) || !value.changedPawnIds.every(isShortString)) {
    return false;
  }
  if (!isPlayerId(value.currentPlayer)) return false;
  if (!Number.isSafeInteger(value.manoeuvresLeft) || (value.manoeuvresLeft as number) < 0) {
    return false;
  }
  if (value.winner !== null && !isWinner(value.winner)) return false;
  if (!isScoreRecord(value.scores)) return false;
  if (!Number.isSafeInteger(value.round) || (value.round as number) < 1) return false;
  if (
    !Array.isArray(value.zoneBonuses) ||
    !value.zoneBonuses.every(
      (bonus) => typeof bonus === "number" && Number.isSafeInteger(bonus) && bonus >= 0,
    )
  ) {
    return false;
  }
  if (
    !Array.isArray(value.zoneValueOffsets) ||
    !value.zoneValueOffsets.every(
      (offset) => typeof offset === "number" && Number.isSafeInteger(offset),
    )
  ) {
    return false;
  }
  if (!Number.isSafeInteger(value.nextPawnNumber) || (value.nextPawnNumber as number) < 1) {
    return false;
  }
  if (!Number.isSafeInteger(value.nextTokenNumber) || (value.nextTokenNumber as number) < 1) {
    return false;
  }
  return true;
}

function isGameEvent(value: unknown): value is GameEvent {
  if (!isRecord(value) || typeof value.type !== "string") return false;
  switch (value.type) {
    case "turnEnded":
      return (
        isPlayerId(value.player) &&
        (value.reason === "manoeuvresSpent" || value.reason === "noManoeuvres")
      );
    case "turnStarted":
    case "autoPassed":
      return isPlayerId(value.player);
    case "roundScored": {
      if (!Number.isSafeInteger(value.round) || (value.round as number) < 1) return false;
      if (!isScoreRecord(value.scoresBefore) || !isScoreRecord(value.scoresAfter)) return false;
      if (!Array.isArray(value.awards)) return false;
      return value.awards.every((award) => {
        if (!isRecord(award)) return false;
        return (
          Number.isSafeInteger(award.zoneIndex) &&
          (award.zoneIndex as number) >= 0 &&
          Number.isSafeInteger(award.zoneRow) &&
          (award.zoneRow as number) >= 0 &&
          Number.isSafeInteger(award.zoneCol) &&
          (award.zoneCol as number) >= 0 &&
          (award.winner === null || isPlayerId(award.winner)) &&
          isFiniteNumber(award.points) &&
          award.points >= 0 &&
          isFiniteNumber(award.topCharges) &&
          isFiniteNumber(award.bottomCharges)
        );
      });
    }
    case "gameOver":
      return isPlayerId(value.winner);
    case "draw":
      return true;
    default:
      return false;
  }
}

function isCombatant(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isShortString(value.id) &&
    isPlayerId(value.owner) &&
    isFiniteNumber(value.chargesBefore) &&
    isFiniteNumber(value.empowerBonus) &&
    isFiniteNumber(value.power) &&
    (value.chargesAfter === null || isFiniteNumber(value.chargesAfter)) &&
    typeof value.destroyed === "boolean"
  );
}

function isCombatReport(value: unknown): value is CombatReport {
  if (!isRecord(value)) return false;
  return (
    isCombatant(value.attacker) &&
    isCombatant(value.defender) &&
    isFiniteNumber(value.damageToAttacker) &&
    isFiniteNumber(value.damageToDefender)
  );
}

function parseMatchEffect(value: unknown): MatchEffect | null {
  if (!isRecord(value)) return null;
  switch (value.kind) {
    case "action": {
      if (!Array.isArray(value.events)) return null;
      const events: GameEvent[] = [];
      for (const event of value.events) {
        if (!isGameEvent(event)) return null;
        events.push(event);
      }
      if (value.combat !== null && !isCombatReport(value.combat)) return null;
      return { kind: "action", events, combat: value.combat };
    }
    case "undo":
      return { kind: "undo" };
    case "reset":
      return { kind: "reset" };
    case "sync":
      return { kind: "sync" };
    default:
      return null;
  }
}

export function parseClientMessage(value: unknown): ClientMessage | null {
  if (!isRecord(value) || typeof value.t !== "string") return null;
  switch (value.t) {
    case "join": {
      if (typeof value.v !== "number" || typeof value.code !== "string") return null;
      return { t: "join", v: value.v, code: normalizeMatchCode(value.code) };
    }
    case "action": {
      const action = parseManoeuvre(value.action);
      return action ? { t: "action", action } : null;
    }
    case "undo":
      return { t: "undo" };
    case "reset":
      return { t: "reset" };
    case "leave":
      return { t: "leave" };
    case "ping":
      return { t: "ping" };
    case "sleep":
      return { t: "sleep" };
    case "wake":
      return { t: "wake" };
    default:
      return null;
  }
}

export function parseHostMessage(value: unknown): HostMessage | null {
  if (!isRecord(value) || typeof value.t !== "string") return null;
  switch (value.t) {
    case "welcome": {
      if (typeof value.v !== "number" || typeof value.code !== "string") return null;
      if (typeof value.canUndo !== "boolean" || !isGameState(value.state)) return null;
      const code = normalizeMatchCode(value.code);
      if (!isValidMatchCode(code)) return null;
      return { t: "welcome", v: value.v, code, state: value.state, canUndo: value.canUndo };
    }
    case "state": {
      if (typeof value.canUndo !== "boolean" || !isGameState(value.state)) return null;
      const effect = parseMatchEffect(value.effect);
      if (!effect) return null;
      return { t: "state", state: value.state, canUndo: value.canUndo, effect };
    }
    case "reject": {
      if (typeof value.error !== "string" || value.error.length === 0 || value.error.length > 300) {
        return null;
      }
      return { t: "reject", error: value.error };
    }
    case "closed": {
      if (value.reason !== "host-left") return null;
      return { t: "closed", reason: "host-left" };
    }
    case "ping":
      return { t: "ping" };
    case "sleep":
      return { t: "sleep" };
    case "wake":
      return { t: "wake" };
    default:
      return null;
  }
}
