import test from "node:test";
import assert from "node:assert/strict";

import { CONFIG } from "../src/config.ts";
import { createInitialState } from "../src/engine.ts";
import {
  MATCH_CODE_ALPHABET,
  MATCH_CODE_LENGTH,
  PROTOCOL_VERSION,
  buildInviteUrl,
  generateMatchCode,
  isGameState,
  isHeartbeatMessage,
  isValidMatchCode,
  matchCodeFromInput,
  matchPeerId,
  normalizeMatchCode,
  parseClientMessage,
  parseHostMessage,
  parseMove,
} from "../src/protocol.ts";

// ── match codes and links ───────────────────────────────────────────────────

test("generated codes use the unambiguous alphabet and requested length", () => {
  assert.equal(generateMatchCode(() => 0), "A".repeat(MATCH_CODE_LENGTH));
  const last = generateMatchCode(() => 0.999999999);
  assert.equal(last, MATCH_CODE_ALPHABET.charAt(MATCH_CODE_ALPHABET.length - 1).repeat(MATCH_CODE_LENGTH));
  assert.equal(last.length, MATCH_CODE_LENGTH);

  for (let index = 0; index < 50; index += 1) {
    const code = generateMatchCode();
    assert.equal(code.length, MATCH_CODE_LENGTH);
    assert.ok(isValidMatchCode(code), `${code} should be valid`);
    for (const character of code) assert.ok(MATCH_CODE_ALPHABET.includes(character));
    assert.equal(code.match(/[01ILO]/), null);
  }
});

test("a random() value of 1 cannot produce an undefined character", () => {
  assert.equal(generateMatchCode(() => 1), "A".repeat(MATCH_CODE_LENGTH));
});

test("codes are normalised from lowercase, spaces and dashes", () => {
  assert.equal(normalizeMatchCode(" k7m-2qx "), "K7M2QX");
  assert.equal(matchCodeFromInput("k7m 2qx"), "K7M2QX");
  assert.ok(isValidMatchCode("K7M2QX"));
  assert.ok(isValidMatchCode("k7m2qx"));
});

test("invalid codes are rejected", () => {
  assert.equal(matchCodeFromInput("K7M2Q"), null);
  assert.equal(matchCodeFromInput("K7M2QXX"), null);
  assert.equal(matchCodeFromInput("K7M2QI"), null);
  assert.equal(matchCodeFromInput("K7M2QL"), null);
  assert.equal(matchCodeFromInput("K7M2QO"), null);
  assert.equal(matchCodeFromInput("K7M2Q0"), null);
  assert.equal(matchCodeFromInput("K7M2Q1"), null);
  assert.equal(matchCodeFromInput(""), null);
  assert.equal(isValidMatchCode("K7M2Q!"), false);
});

test("match peer IDs and invite URLs are built consistently", () => {
  assert.equal(matchPeerId("k7m-2qx"), "wargame-v7-K7M2QX");
  const invite = buildInviteUrl("https://example.github.io/WarGame/?foo=bar#rules", "k7m2qx");
  const url = new URL(invite);
  assert.equal(url.origin, "https://example.github.io");
  assert.equal(url.pathname, "/WarGame/");
  assert.equal(url.searchParams.get("foo"), "bar");
  assert.equal(url.searchParams.get("join"), "K7M2QX");
  assert.equal(url.hash, "");
});

// ── move parsing ────────────────────────────────────────────────────────────

test("parseMove accepts valid moves and strips unknown properties", () => {
  assert.deepEqual(
    parseMove({
      kind: "move",
      pawnId: "pawn-bottom-1",
      to: { row: 4, col: 2, extra: true },
      unexpected: "value",
    }),
    { kind: "move", pawnId: "pawn-bottom-1", to: { row: 4, col: 2 } },
  );

  assert.deepEqual(
    parseMove({
      kind: "shift",
      from: { row: 6, col: 5 },
      to: { row: 6, col: 4 },
    }),
    {
      kind: "shift",
      from: { row: 6, col: 5 },
      to: { row: 6, col: 4 },
    },
  );

  assert.deepEqual(
    parseMove({ kind: "charge", pawnId: "p", ap: { row: 1, col: 0 } }),
    { kind: "charge", pawnId: "p", ap: { row: 1, col: 0 } },
  );
  assert.deepEqual(
    parseMove({
      kind: "attack",
      pawnId: "p",
      targetPawnId: "enemy",
      ap: { row: 0, col: 2 },
      extra: true,
    }),
    { kind: "attack", pawnId: "p", targetPawnId: "enemy", ap: { row: 0, col: 2 } },
  );
  assert.deepEqual(
    parseMove({ kind: "split", pawnId: "p", to: { row: 3, col: 3 }, ap: { row: 1, col: 1 } }),
    { kind: "split", pawnId: "p", to: { row: 3, col: 3 }, ap: { row: 1, col: 1 } },
  );
  assert.deepEqual(parseMove({ kind: "endTurn" }), { kind: "endTurn" });
});

test("parseMove rejects malformed moves", () => {
  assert.equal(parseMove(null), null);
  assert.equal(parseMove("move"), null);
  assert.equal(parseMove({ kind: "unknown" }), null);
  assert.equal(parseMove({ kind: "move", pawnId: "p", to: { row: 1 } }), null);
  assert.equal(parseMove({ kind: "move", pawnId: "p", to: { row: 1.5, col: 2 } }), null);
  assert.equal(parseMove({ kind: "move", pawnId: "p", to: { row: 33, col: 2 } }), null);
  assert.equal(parseMove({ kind: "move", pawnId: "", to: { row: 1, col: 2 } }), null);
  assert.equal(parseMove({ kind: "shift", from: { row: 6, col: 5 }, to: null }), null);
  assert.equal(parseMove({ kind: "charge", pawnId: "p", ap: { row: -1, col: 0 } }), null);
  assert.equal(parseMove({ kind: "charge", pawnId: "p", ap: { row: 0.5, col: 0 } }), null);
  assert.equal(parseMove({ kind: "charge", pawnId: "p" }), null);
  assert.equal(
    parseMove({ kind: "attack", pawnId: "p", targetPawnId: 7, ap: { row: 1, col: 0 } }),
    null,
  );
  assert.equal(parseMove({ kind: "split", pawnId: "p", to: { row: 3, col: 3 } }), null);
});

// ── client messages ─────────────────────────────────────────────────────────

test("parseClientMessage validates joins and wraps actions", () => {
  assert.deepEqual(parseClientMessage({ t: "join", v: 1, code: "k7m-2qx", side: "top" }), {
    t: "join",
    v: 1,
    code: "K7M2QX",
    side: "top",
  });
  assert.deepEqual(
    parseClientMessage({
      t: "action",
      action: { kind: "charge", pawnId: "p", ap: { row: 1, col: 0 }, extra: true },
    }),
    { t: "action", action: { kind: "charge", pawnId: "p", ap: { row: 1, col: 0 } } },
  );
  assert.deepEqual(parseClientMessage({ t: "undo" }), { t: "undo" });
  assert.deepEqual(parseClientMessage({ t: "reset" }), { t: "reset" });
  assert.deepEqual(parseClientMessage({ t: "leave" }), { t: "leave" });
  assert.deepEqual(parseClientMessage({ t: "ping" }), { t: "ping" });
  assert.deepEqual(parseClientMessage({ t: "sleep" }), { t: "sleep" });
  assert.deepEqual(parseClientMessage({ t: "wake" }), { t: "wake" });
  assert.equal(isHeartbeatMessage({ t: "ping" }), true);
  assert.equal(isHeartbeatMessage({ t: "sleep" }), true);
  assert.equal(isHeartbeatMessage({ t: "wake" }), true);
  assert.equal(isHeartbeatMessage({ t: "undo" }), false);
});

test("parseClientMessage rejects malformed messages", () => {
  assert.equal(parseClientMessage(null), null);
  assert.equal(parseClientMessage([]), null);
  assert.equal(parseClientMessage({}), null);
  assert.equal(parseClientMessage({ t: "join", code: "K7M2QX" }), null);
  assert.equal(parseClientMessage({ t: "join", v: "1", code: "K7M2QX" }), null);
  assert.equal(parseClientMessage({ t: "join", v: 1, code: "K7M2QX" }), null);
  assert.equal(
    parseClientMessage({ t: "join", v: 1, code: "K7M2QX", side: "left" }),
    null,
  );
  assert.equal(parseClientMessage({ t: "action", action: { kind: "nope" } }), null);
  assert.equal(parseClientMessage({ t: "action" }), null);
  assert.equal(parseClientMessage({ t: "teleport" }), null);
});

// ── game state and host messages ────────────────────────────────────────────

test("isGameState accepts the engine's initial state and rejects broken snapshots", () => {
  const base = createInitialState(CONFIG);
  assert.equal(isGameState(base), true);
  assert.equal(isGameState({ ...base, currentPlayer: "left" }), false);
  assert.equal(isGameState({ ...base, winner: "nobody" }), false);
  assert.equal(isGameState({ ...base, winner: null }), true);
  assert.equal(isGameState({ ...base, movesLeft: -1 }), false);
  assert.equal(isGameState({ ...base, shiftsLeft: -1 }), false);
  assert.equal(isGameState({ ...base, actionsLeft: 0.5 }), false);
  assert.equal(isGameState({ ...base, movesLeft: 1, shiftsLeft: 1, actionsLeft: 1 }), true);
  assert.equal(isGameState({ ...base, nextPawnNumber: 0 }), false);
  assert.equal(isGameState({ ...base, changedPawnIds: [4] }), false);
  assert.equal(isGameState({ ...base, pawns: [{ ...base.pawns[0]!, charges: Number.NaN }] }), false);
  assert.equal(isGameState({ ...base, pawns: [{ ...base.pawns[0]!, owner: "nobody" }] }), false);
  assert.equal(isGameState({ ...base, scores: { top: 0, bottom: 0 } }), true);
  assert.equal(isGameState({ ...base, scores: { top: -1, bottom: 0 } }), false);
  assert.equal(isGameState({ ...base, scores: { top: 1.5, bottom: 0 } }), false);
  assert.equal(isGameState({ ...base, round: 0 }), false);
  assert.equal(isGameState({ ...base, round: 2 }), true);
  assert.equal(isGameState({ ...base, zoneBonuses: new Array(9).fill(0) }), true);
  assert.equal(isGameState({ ...base, zoneBonuses: [-1] }), false);
  assert.equal(isGameState({ ...base, zoneBonuses: "no" }), false);
  assert.equal(isGameState({ ...base, zoneValueOffsets: new Array(9).fill(0) }), true);
  assert.equal(isGameState({ ...base, zoneValueOffsets: [-1, 2] }), true);
  assert.equal(isGameState({ ...base, zoneValueOffsets: [1.5] }), false);
  assert.equal(isGameState({ ...base, zoneValueOffsets: "no" }), false);
  assert.equal(isGameState({ ...base, zoneScoredThisRound: new Array(9).fill(false) }), true);
  assert.equal(
    isGameState({ ...base, zoneScoredThisRound: [false, true, false] }),
    true,
  );
  assert.equal(isGameState({ ...base, zoneScoredThisRound: [0, 1] }), false);
  assert.equal(isGameState({ ...base, zoneScoredThisRound: "no" }), false);

  const validStack = structuredClone(base.apStacks[0]!);
  assert.equal(isGameState({ ...base, apStacks: [validStack] }), true);
  assert.equal(isGameState({ ...base, apStacks: [{ ...validStack, count: 0 }] }), false);
  assert.equal(isGameState({ ...base, apStacks: [{ ...validStack, count: 1.5 }] }), false);
  assert.equal(isGameState({ ...base, apStacks: [{ ...validStack, count: 1000 }] }), false);
  assert.equal(isGameState({ ...base, apStacks: [{ ...validStack, owner: "nobody" }] }), false);
  assert.equal(isGameState({ ...base, apStacks: [{ ...validStack, col: null }] }), false);
  assert.equal(isGameState({ ...base, apStacks: [{ ...validStack, row: 33 }] }), false);
  assert.equal(isGameState({ ...base, apStacks: "no" }), false);
});

test("parseHostMessage validates welcome snapshots", () => {
  const state = createInitialState(CONFIG);
  const parsed = parseHostMessage({
    t: "welcome",
    v: PROTOCOL_VERSION,
    code: "k7m2qx",
    state,
    canUndo: false,
    extra: "ignored",
  });
  assert.deepEqual(parsed, {
    t: "welcome",
    v: PROTOCOL_VERSION,
    code: "K7M2QX",
    state,
    canUndo: false,
  });
  assert.equal(
    parseHostMessage({ t: "welcome", v: 1, code: "not-a-code", state, canUndo: false }),
    null,
  );
  assert.equal(
    parseHostMessage({ t: "welcome", v: 1, code: "K7M2QX", state: { ...state, pawns: "no" }, canUndo: false }),
    null,
  );
  assert.equal(
    parseHostMessage({ t: "welcome", v: 1, code: "K7M2QX", state, canUndo: "no" }),
    null,
  );
});

test("parseHostMessage validates state effects", () => {
  const state = createInitialState(CONFIG);
  const action = parseHostMessage({
    t: "state",
    state,
    canUndo: true,
    effect: {
      kind: "action",
      events: [
        { type: "turnEnded", player: "bottom", reason: "allUsed" },
        { type: "turnStarted", player: "top" },
      ],
      combat: null,
    },
  });
  assert.deepEqual(action, {
    t: "state",
    state,
    canUndo: true,
    effect: {
      kind: "action",
      events: [
        { type: "turnEnded", player: "bottom", reason: "allUsed" },
        { type: "turnStarted", player: "top" },
      ],
      combat: null,
    },
  });

  assert.deepEqual(
    parseHostMessage({ t: "state", state, canUndo: false, effect: { kind: "reset" } }),
    { t: "state", state, canUndo: false, effect: { kind: "reset" } },
  );
  assert.equal(
    parseHostMessage({
      t: "state",
      state,
      canUndo: false,
      effect: { kind: "action", events: [{ type: "turnStarted", player: "somebody" }], combat: null },
    }),
    null,
  );
  assert.equal(
    parseHostMessage({
      t: "state",
      state,
      canUndo: false,
      effect: { kind: "action", events: [], combat: null },
    })?.t,
    "state",
  );
  assert.equal(
    parseHostMessage({ t: "state", state, canUndo: false, effect: { kind: "teleport" } }),
    null,
  );

  const scoringEvent = {
    type: "turnScored",
    player: "bottom",
    round: 2,
    awards: [
      {
        zoneIndex: 4,
        zoneRow: 1,
        zoneCol: 1,
        winner: "bottom",
        points: 3,
        topCharges: 1,
        bottomCharges: 4,
      },
    ],
    scoresBefore: { top: 0, bottom: 0 },
    scoresAfter: { top: 0, bottom: 3 },
  };
  assert.equal(
    parseHostMessage({
      t: "state",
      state,
      canUndo: false,
      effect: { kind: "action", events: [scoringEvent], combat: null },
    })?.t,
    "state",
  );
  assert.equal(
    parseHostMessage({
      t: "state",
      state,
      canUndo: false,
      effect: { kind: "action", events: [{ type: "roundEnded", round: 1 }], combat: null },
    })?.t,
    "state",
  );
  assert.equal(
    parseHostMessage({
      t: "state",
      state,
      canUndo: false,
      effect: {
        kind: "action",
        events: [{ ...scoringEvent, player: "nobody" }],
        combat: null,
      },
    }),
    null,
  );
  assert.equal(
    parseHostMessage({
      t: "state",
      state,
      canUndo: false,
      effect: { kind: "action", events: [{ type: "roundEnded", round: 0 }], combat: null },
    }),
    null,
  );
  assert.equal(
    parseHostMessage({
      t: "state",
      state,
      canUndo: false,
      effect: {
        kind: "action",
        events: [{ ...scoringEvent, scoresAfter: { top: -1, bottom: 3 } }],
        combat: null,
      },
    }),
    null,
  );
  assert.equal(
    parseHostMessage({
      t: "state",
      state,
      canUndo: false,
      effect: {
        kind: "action",
        events: [{ ...scoringEvent, awards: [{ ...scoringEvent.awards[0], winner: "nobody" }] }],
        combat: null,
      },
    }),
    null,
  );

  const combat = {
    attacker: {
      id: "a",
      owner: "bottom",
      chargesBefore: 2,
      powerBonus: 0,
      power: 2,
      chargesAfter: null,
      destroyed: true,
    },
    defender: {
      id: "d",
      owner: "top",
      chargesBefore: 2,
      powerBonus: 0,
      power: 4,
      chargesAfter: 0,
      destroyed: true,
    },
    damageToAttacker: 4,
    damageToDefender: 2,
  };
  assert.equal(
    parseHostMessage({
      t: "state",
      state,
      canUndo: false,
      effect: { kind: "action", events: [{ type: "draw" }], combat },
    })?.t,
    "state",
  );
  assert.equal(
    parseHostMessage({
      t: "state",
      state,
      canUndo: false,
      effect: {
        kind: "action",
        events: [],
        combat: { ...combat, damageToAttacker: "lots" },
      },
    }),
    null,
  );
});

test("parseHostMessage handles rejections, closures, and unknowns", () => {
  assert.deepEqual(parseHostMessage({ t: "reject", error: "Match is full." }), {
    t: "reject",
    error: "Match is full.",
  });
  assert.equal(parseHostMessage({ t: "reject", error: "" }), null);
  assert.equal(parseHostMessage({ t: "reject", error: "x".repeat(301) }), null);
  assert.deepEqual(parseHostMessage({ t: "closed", reason: "host-left" }), {
    t: "closed",
    reason: "host-left",
  });
  assert.equal(parseHostMessage({ t: "closed", reason: "unknown" }), null);
  assert.deepEqual(parseHostMessage({ t: "ping" }), { t: "ping" });
  assert.deepEqual(parseHostMessage({ t: "sleep" }), { t: "sleep" });
  assert.deepEqual(parseHostMessage({ t: "wake" }), { t: "wake" });
  assert.equal(parseHostMessage({ t: "hello" }), null);
  assert.equal(parseHostMessage("welcome"), null);
});
