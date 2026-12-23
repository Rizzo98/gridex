import test from "node:test";
import assert from "node:assert/strict";

import { CONFIG } from "../src/config.ts";
import type {
  ApStack,
  GameConfig,
  GameState,
  Pawn,
  PlayerId,
} from "../src/types.ts";
import {
  applyMove,
  cloneGameState,
  coordKey,
  createInitialState,
  findPawn,
  getAdjacentEnemies,
  getApCellForPawn,
  getApCountAt,
  getApGenerator,
  getApTrackCells,
  getAttackBonus,
  getAttackTargets,
  getChargeGainForAp,
  getDefaultApSpend,
  getLegalMoves,
  getPawnApAccess,
  getRegularMoveTargets,
  getShiftTargets,
  getSplitTargets,
  getTrackPosition,
  getZoneChargeTotals,
  getZoneCount,
  getZoneIndexAt,
  getZoneValue,
  previewAttack,
  type ApplyResult,
  type GameEvent,
  type GameMove,
} from "../src/engine.ts";

// ── helpers ──────────────────────────────────────────────────────────────────

function cloneConfig(edit?: (config: GameConfig) => void): GameConfig {
  const config = structuredClone(CONFIG);
  edit?.(config);
  return config;
}

function pawn(id: string, owner: PlayerId, row: number, col: number, charges: number): Pawn {
  return { id, owner, row, col, charges };
}

function stack(owner: PlayerId, row: number, col: number, count: number): ApStack {
  return { owner, row, col, count };
}

interface ScenarioParts {
  editConfig?: (config: GameConfig) => void;
  pawns?: Pawn[];
  apStacks?: ApStack[];
  current?: PlayerId;
  moves?: number;
  shifts?: number;
  actions?: number;
}

function scenario(parts: ScenarioParts = {}): { config: GameConfig; state: GameState } {
  const config = cloneConfig(parts.editConfig);
  const state = createInitialState(config);
  state.pawns = parts.pawns ?? [];
  state.apStacks = parts.apStacks ?? [];
  state.currentPlayer = parts.current ?? config.startingPlayer;
  state.movesLeft = parts.moves ?? config.rules.movesPerTurn;
  state.shiftsLeft = parts.shifts ?? config.rules.shiftsPerTurn;
  state.actionsLeft = parts.actions ?? config.rules.actionsPerTurn;
  state.changedPawnIds = [];
  state.winner = null;
  return { config, state };
}

function must(result: ApplyResult): Extract<ApplyResult, { ok: true }> {
  if (!result.ok) throw new Error(`Expected the move to succeed: ${result.error}`);
  return result;
}

function expectFail(result: ApplyResult, pattern?: RegExp): void {
  assert.equal(result.ok, false, "Expected the move to be rejected");
  if (!result.ok && pattern) assert.match(result.error, pattern);
}

function act(state: GameState, move: GameMove, config: GameConfig) {
  return must(applyMove(state, move, config));
}

// ── initial setup, tracks and configuration ─────────────────────────────────

test("initial setup matches the AP brief", () => {
  const config = cloneConfig();
  const state = createInitialState(config);

  assert.equal(state.currentPlayer, "bottom");
  assert.equal(state.movesLeft, 1);
  assert.equal(state.shiftsLeft, 1);
  assert.equal(state.actionsLeft, 1);
  assert.equal(state.winner, null);
  assert.equal(state.pawns.length, 8);
  assert.deepEqual(state.changedPawnIds, []);
  assert.equal("tokens" in state, false);

  const topPawns = state.pawns
    .filter((item) => item.owner === "top")
    .map((item) => [item.row, item.col, item.charges])
    .sort((a, b) => a[1]! - b[1]!);
  assert.deepEqual(topPawns, [
    [0, 1, 2],
    [0, 2, 2],
    [0, 3, 2],
    [0, 4, 2],
  ]);

  const bottomPawns = state.pawns
    .filter((item) => item.owner === "bottom")
    .map((item) => [item.row, item.col, item.charges])
    .sort((a, b) => a[1]! - b[1]!);
  assert.deepEqual(bottomPawns, [
    [5, 1, 2],
    [5, 2, 2],
    [5, 3, 2],
    [5, 4, 2],
  ]);

  // The starting player's turn spawns one AP in each first track cell.
  assert.deepEqual(state.apStacks, [
    stack("bottom", 6, 5, 1),
    stack("bottom", 5, 6, 1),
  ]);

  const rules = config.rules;
  assert.equal(rules.apSpawnPerTurn, 2);
  assert.equal(rules.apStackCap, 3);
  assert.equal(rules.shiftsPerTurn, 1);
  assert.deepEqual(rules.actionCosts, { charge: 1, attack: 1, split: 2 });
  assert.equal(rules.chargeGainPerAp, 1);
  assert.equal(rules.attackBonusPerAp, 1);
  assert.equal(rules.maxPawnCharges, 6);
});

test("AP generators, track directions and ownership", () => {
  const config = cloneConfig();
  assert.deepEqual(getApGenerator("top", config), { row: -1, col: -1 });
  assert.deepEqual(getApGenerator("bottom", config), { row: 6, col: 6 });

  assert.deepEqual(getApTrackCells("bottom", "row", config), [
    { row: 6, col: 5 },
    { row: 6, col: 4 },
    { row: 6, col: 3 },
    { row: 6, col: 2 },
    { row: 6, col: 1 },
    { row: 6, col: 0 },
  ]);
  assert.deepEqual(getApTrackCells("bottom", "col", config), [
    { row: 5, col: 6 },
    { row: 4, col: 6 },
    { row: 3, col: 6 },
    { row: 2, col: 6 },
    { row: 1, col: 6 },
    { row: 0, col: 6 },
  ]);
  assert.deepEqual(getApTrackCells("top", "row", config), [
    { row: -1, col: 0 },
    { row: -1, col: 1 },
    { row: -1, col: 2 },
    { row: -1, col: 3 },
    { row: -1, col: 4 },
    { row: -1, col: 5 },
  ]);
  assert.deepEqual(getApTrackCells("top", "col", config), [
    { row: 0, col: -1 },
    { row: 1, col: -1 },
    { row: 2, col: -1 },
    { row: 3, col: -1 },
    { row: 4, col: -1 },
    { row: 5, col: -1 },
  ]);

  assert.deepEqual(getTrackPosition({ row: -1, col: 0 }, config), {
    owner: "top",
    axis: "row",
    index: 0,
  });
  assert.deepEqual(getTrackPosition({ row: -1, col: 5 }, config), {
    owner: "top",
    axis: "row",
    index: 5,
  });
  assert.deepEqual(getTrackPosition({ row: 5, col: -1 }, config), {
    owner: "top",
    axis: "col",
    index: 5,
  });
  assert.deepEqual(getTrackPosition({ row: 6, col: 5 }, config), {
    owner: "bottom",
    axis: "row",
    index: 0,
  });
  assert.deepEqual(getTrackPosition({ row: 6, col: 0 }, config), {
    owner: "bottom",
    axis: "row",
    index: 5,
  });
  assert.deepEqual(getTrackPosition({ row: 5, col: 6 }, config), {
    owner: "bottom",
    axis: "col",
    index: 0,
  });
  assert.deepEqual(getTrackPosition({ row: 0, col: 6 }, config), {
    owner: "bottom",
    axis: "col",
    index: 5,
  });
  // Generators, the other corners and board cells are not track cells.
  for (const coord of [
    { row: -1, col: -1 },
    { row: 6, col: 6 },
    { row: -1, col: 6 },
    { row: 6, col: -1 },
    { row: 2, col: 2 },
  ]) {
    assert.equal(getTrackPosition(coord, config), null);
  }
});

test("a pawn's AP cells are its column on the row track and its row on the column track", () => {
  const config = cloneConfig();
  const bottomPawn = pawn("b", "bottom", 3, 2, 2);
  const topPawn = pawn("t", "top", 1, 4, 2);
  assert.deepEqual(getApCellForPawn(bottomPawn, "row", config), { row: 6, col: 2 });
  assert.deepEqual(getApCellForPawn(bottomPawn, "col", config), { row: 3, col: 6 });
  assert.deepEqual(getApCellForPawn(topPawn, "row", config), { row: -1, col: 4 });
  assert.deepEqual(getApCellForPawn(topPawn, "col", config), { row: 1, col: -1 });
});

// ── turn-start AP advance and spawn ─────────────────────────────────────────

test("turn start advances stacks, discards the last cell, then spawns new AP at each first cell", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 2, 2, 1), pawn("t", "top", 4, 4, 1)],
    current: "bottom",
    moves: 0,
    shifts: 0,
    actions: 0,
    apStacks: [
      stack("top", -1, 0, 1),
      stack("top", -1, 4, 2),
      stack("top", -1, 5, 1),
      stack("top", 0, -1, 3),
      stack("bottom", 2, 6, 2),
    ],
  });
  assert.equal(getApCountAt(state, { row: -1, col: 0 }), 1);

  const result = act(state, { kind: "endTurn" }, config);
  assert.equal(result.state.currentPlayer, "top");
  const next = result.state;

  // Top row track: 0 -> 1, 4 -> 5 (2 AP), 5 -> off the track (discarded),
  // then 1 AP spawns at cell 0.
  assert.equal(getApCountAt(next, { row: -1, col: 0 }), 1);
  assert.equal(getApCountAt(next, { row: -1, col: 1 }), 1);
  assert.equal(getApCountAt(next, { row: -1, col: 5 }), 2);
  assert.equal(getApCountAt(next, { row: -1, col: 4 }), 0);
  // Top column track: 3 AP at index 0 -> index 1, plus 1 new AP at index 0.
  assert.equal(getApCountAt(next, { row: 0, col: -1 }), 1);
  assert.equal(getApCountAt(next, { row: 1, col: -1 }), 3);
  assert.equal(getApCountAt(next, { row: 2, col: -1 }), 0);
  // Bottom stacks do not move on Top's turn.
  assert.equal(getApCountAt(next, { row: 2, col: 6 }), 2);
  assert.equal(getApCountAt(next, { row: 3, col: 6 }), 0);
});

test("custom spawn/cap config changes turn-start AP generation", () => {
  const { config, state } = scenario({
    editConfig: (cfg) => {
      cfg.rules.apSpawnPerTurn = 3;
      cfg.rules.apStackCap = 4;
    },
    pawns: [pawn("t", "top", 4, 4, 1)],
    current: "bottom",
    moves: 0,
    shifts: 0,
    actions: 0,
    apStacks: [],
  });
  const next = act(state, { kind: "endTurn" }, config).state;
  // Row gets the odd extra: two AP at (-1,0), one AP at (0,-1).
  assert.equal(getApCountAt(next, { row: -1, col: 0 }), 2);
  assert.equal(getApCountAt(next, { row: 0, col: -1 }), 1);
});

// ── AP shifting ─────────────────────────────────────────────────────────────

test("a stack shifts one cell along its track and merges without exceeding the cap", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 2, 2, 1)],
    apStacks: [stack("bottom", 6, 5, 2), stack("bottom", 6, 4, 1)],
  });
  const merged = act(state, { kind: "shift", from: { row: 6, col: 5 }, to: { row: 6, col: 4 } }, config);
  assert.equal(merged.state.shiftsLeft, 0);
  assert.equal(getApCountAt(merged.state, { row: 6, col: 5 }), 0);
  assert.equal(getApCountAt(merged.state, { row: 6, col: 4 }), 3);

  // Moving backwards to an empty first cell works too.
  const back = act(
    { ...state, apStacks: [stack("bottom", 6, 4, 2)] },
    { kind: "shift", from: { row: 6, col: 4 }, to: { row: 6, col: 5 } },
    config,
  );
  assert.equal(getApCountAt(back.state, { row: 6, col: 5 }), 2);
  assert.equal(getApCountAt(back.state, { row: 6, col: 4 }), 0);

  // A merge that would exceed 3 is rejected (no partial merge).
  const blocked = scenario({
    pawns: [pawn("b", "bottom", 2, 2, 1)],
    apStacks: [stack("bottom", 6, 5, 2), stack("bottom", 6, 4, 2)],
  });
  expectFail(
    applyMove(
      blocked.state,
      { kind: "shift", from: { row: 6, col: 5 }, to: { row: 6, col: 4 } },
      blocked.config,
    ),
    /at most 3 AP/,
  );
  assert.deepEqual(
    getShiftTargets(blocked.state, { row: 6, col: 5 }, blocked.config),
    { legal: [], blocked: [{ row: 6, col: 4 }] },
  );
  assert.deepEqual(
    getShiftTargets(state, { row: 6, col: 5 }, config),
    { legal: [{ row: 6, col: 4 }], blocked: [] },
  );
});

test("stacks cannot shift off their track, onto another track, or for the other player", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 2, 2, 1), pawn("t", "top", 4, 4, 1)],
    apStacks: [
      stack("bottom", 6, 5, 1),
      stack("bottom", 0, 6, 1),
      stack("top", -1, 0, 1),
    ],
  });
  expectFail(
    applyMove(state, { kind: "shift", from: { row: 6, col: 5 }, to: { row: 6, col: 6 } }, config),
    /track|off/,
  );
  expectFail(
    applyMove(state, { kind: "shift", from: { row: 6, col: 5 }, to: { row: 5, col: 6 } }, config),
    /track/,
  );
  expectFail(
    applyMove(state, { kind: "shift", from: { row: 0, col: 6 }, to: { row: 0, col: 5 } }, config),
    /track/,
  );
  expectFail(
    applyMove(state, { kind: "shift", from: { row: -1, col: 0 }, to: { row: -1, col: 1 } }, config),
    /other player/,
  );
  const endOfTrack = getShiftTargets(
    { ...state, apStacks: [stack("bottom", 0, 6, 1)] },
    { row: 0, col: 6 },
    config,
  );
  assert.deepEqual(endOfTrack, { legal: [{ row: 1, col: 6 }], blocked: [] });
});

test("only one shift is allowed per turn", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 2, 2, 1), pawn("t", "top", 0, 0, 1)],
    apStacks: [stack("bottom", 6, 5, 1), stack("bottom", 5, 6, 1)],
  });
  const shifted = act(state, { kind: "shift", from: { row: 6, col: 5 }, to: { row: 6, col: 4 } }, config);
  expectFail(
    applyMove(shifted.state, { kind: "shift", from: { row: 5, col: 6 }, to: { row: 4, col: 6 } }, config),
    /already shifted/i,
  );
});

// ── spending AP ─────────────────────────────────────────────────────────────

test("a pawn spends only from its column's row-track cell and its row's column-track cell", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 5, 2, 2)],
    apStacks: [
      stack("bottom", 6, 2, 2),
      stack("bottom", 5, 6, 1),
      stack("bottom", 6, 1, 3),
    ],
  });
  const access = getPawnApAccess(state, state.pawns[0]!, config);
  assert.equal(access.rowCount, 2);
  assert.equal(access.colCount, 1);

  // Combine AP from both tracks: 2 from the row cell and 1 from the column cell.
  const charged = act(
    state,
    { kind: "charge", pawnId: "b", ap: { row: 2, col: 1 } },
    config,
  );
  assert.equal(findPawn(charged.state, "b")?.charges, 5);
  assert.equal(getApCountAt(charged.state, { row: 6, col: 2 }), 0);
  assert.equal(getApCountAt(charged.state, { row: 5, col: 6 }), 0);
  // The unrelated stack at (6,1) belongs to column 1, not this pawn's column.
  assert.equal(getApCountAt(charged.state, { row: 6, col: 1 }), 3);

  // Trying to take from the unrelated cell is impossible because the spend
  // only references the pawn's two cells; overdrawing them is rejected.
  expectFail(
    applyMove(state, { kind: "charge", pawnId: "b", ap: { row: 3, col: 0 } }, config),
    /Not enough AP/,
  );
  expectFail(
    applyMove(state, { kind: "charge", pawnId: "b", ap: { row: 0, col: 2 } }, config),
    /Not enough AP/,
  );
  expectFail(
    applyMove(state, { kind: "charge", pawnId: "b", ap: { row: -1, col: 1 } }, config),
    /whole numbers/,
  );

  // A pawn in another column cannot spend the (6,2) stack.
  const otherColumn = scenario({
    pawns: [pawn("b", "bottom", 5, 3, 2)],
    apStacks: [stack("bottom", 6, 2, 3)],
  });
  expectFail(
    applyMove(otherColumn.state, { kind: "charge", pawnId: "b", ap: { row: 1, col: 0 } }, otherColumn.config),
    /Not enough AP/,
  );
});

test("default AP spend takes the stack closest to expiring first", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 5, 2, 2)],
    apStacks: [stack("bottom", 6, 2, 2), stack("bottom", 5, 6, 2)],
  });
  // Bottom row (6,2) is index 3; column (5,6) is index 0. Row expires first.
  assert.deepEqual(getDefaultApSpend(state, state.pawns[0]!, 1, config), { row: 1, col: 0 });
  assert.deepEqual(getDefaultApSpend(state, state.pawns[0]!, 3, config), { row: 2, col: 1 });
  assert.equal(getDefaultApSpend(state, state.pawns[0]!, 5, config), null);

  // A column-track cell in its last row (row 0) is closer than a row cell.
  const colCloser = scenario({
    pawns: [pawn("b", "bottom", 0, 2, 2)],
    apStacks: [stack("bottom", 6, 2, 1), stack("bottom", 0, 6, 1)],
  });
  assert.deepEqual(getDefaultApSpend(colCloser.state, colCloser.state.pawns[0]!, 1, colCloser.config), {
    row: 0,
    col: 1,
  });
});

// ── Charge ──────────────────────────────────────────────────────────────────

test("Charge gains N charges for N AP, clamped at the six-charge cap", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 5, 2, 1)],
    apStacks: [stack("bottom", 6, 2, 3), stack("bottom", 5, 6, 2)],
  });
  const spent = act(state, { kind: "charge", pawnId: "b", ap: { row: 2, col: 1 } }, config);
  assert.equal(findPawn(spent.state, "b")?.charges, 4);
  assert.equal(spent.state.actionsLeft, 0);
  assert.deepEqual(spent.state.changedPawnIds, ["b"]);
  assert.equal(getApCountAt(spent.state, { row: 6, col: 2 }), 1);
  assert.equal(getApCountAt(spent.state, { row: 5, col: 6 }), 1);
  assert.equal(getChargeGainForAp(pawn("b", "bottom", 5, 2, 5), 3, config), 1);

  const nearCap = scenario({
    pawns: [pawn("b", "bottom", 5, 2, 5)],
    apStacks: [stack("bottom", 6, 2, 2)],
  });
  const capped = act(nearCap.state, { kind: "charge", pawnId: "b", ap: { row: 2, col: 0 } }, nearCap.config);
  assert.equal(findPawn(capped.state, "b")?.charges, 6);

  const maxed = scenario({
    pawns: [pawn("b", "bottom", 5, 2, 6)],
    apStacks: [stack("bottom", 6, 2, 2)],
  });
  expectFail(
    applyMove(maxed.state, { kind: "charge", pawnId: "b", ap: { row: 1, col: 0 } }, maxed.config),
    /maximum 6 charges/,
  );
});

test("Charge needs at least one AP and respects configured gain per AP", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 5, 2, 2)],
    apStacks: [stack("bottom", 6, 2, 1)],
  });
  expectFail(
    applyMove(state, { kind: "charge", pawnId: "b", ap: { row: 0, col: 0 } }, config),
    /at least 1 AP/,
  );

  const custom = scenario({
    editConfig: (cfg) => {
      cfg.rules.chargeGainPerAp = 2;
      cfg.rules.actionCosts.charge = 2;
    },
    pawns: [pawn("b", "bottom", 5, 2, 1)],
    apStacks: [stack("bottom", 6, 2, 2)],
  });
  expectFail(
    applyMove(custom.state, { kind: "charge", pawnId: "b", ap: { row: 1, col: 0 } }, custom.config),
    /at least 2 AP/,
  );
  const result = act(
    custom.state,
    { kind: "charge", pawnId: "b", ap: { row: 2, col: 0 } },
    custom.config,
  );
  assert.equal(findPawn(result.state, "b")?.charges, 5);
});

// ── Attack ──────────────────────────────────────────────────────────────────

test("Attack targets adjacent enemies (diagonals included) and gives +(N-1) power for N AP", () => {
  const { config, state } = scenario({
    pawns: [
      pawn("b", "bottom", 3, 3, 3),
      pawn("t", "top", 2, 4, 2),
      pawn("far", "top", 0, 0, 2),
    ],
    apStacks: [stack("bottom", 6, 3, 2), stack("bottom", 3, 6, 2)],
  });
  assert.deepEqual(getAttackTargets(state, "b"), ["t"]);
  assert.deepEqual(getAdjacentEnemies(state, "b").map((item) => item.id), ["t"]);
  assert.equal(getAttackBonus(1, config), 0);
  assert.equal(getAttackBonus(3, config), 2);
  expectFail(
    applyMove(
      state,
      { kind: "attack", pawnId: "b", targetPawnId: "far", ap: { row: 1, col: 0 } },
      config,
    ),
    /adjacent/,
  );

  const preview = previewAttack(state, "b", "t", 3, config);
  assert.ok(preview);
  assert.equal(preview.powerBonus, 2);
  assert.equal(preview.attackerPower, 5);
  assert.equal(preview.defenderPower, 2);
  assert.equal(preview.attackerDestroyed, false);
  assert.equal(preview.defenderDestroyed, true);
  assert.equal(preview.attackerChargesAfter, 1);
  assert.equal(preview.defenderChargesAfter, null);

  // Spend 3 AP: +2 bonus this combat only. Defender deals 2, attacker deals 5.
  const result = act(
    state,
    { kind: "attack", pawnId: "b", targetPawnId: "t", ap: { row: 2, col: 1 } },
    config,
  );
  assert.ok(result.combat);
  assert.equal(result.combat.attacker.powerBonus, 2);
  assert.equal(result.combat.attacker.power, 5);
  assert.equal(result.combat.defender.powerBonus, 0);
  assert.equal(result.combat.defender.power, 2);
  assert.equal(result.combat.damageToAttacker, 2);
  assert.equal(result.combat.damageToDefender, 5);
  assert.equal(result.combat.attacker.destroyed, false);
  assert.equal(result.combat.defender.destroyed, true);
  assert.equal(result.combat.attacker.chargesAfter, 1);
  const attacker = findPawn(result.state, "b");
  assert.equal(attacker?.charges, 1, "the AP bonus is temporary and never stored");
  assert.equal(findPawn(result.state, "t"), undefined);
  assert.equal(getApCountAt(result.state, { row: 6, col: 3 }), 0);
  assert.equal(getApCountAt(result.state, { row: 3, col: 6 }), 1);
});

test("combat is otherwise unchanged: simultaneous damage, both can die, kill bonus persists", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 2), pawn("t", "top", 2, 1, 2)],
    apStacks: [stack("bottom", 6, 2, 1)],
  });
  const result = act(
    state,
    { kind: "attack", pawnId: "b", targetPawnId: "t", ap: { row: 1, col: 0 } },
    config,
  );
  assert.equal(result.combat?.attacker.powerBonus, 0);
  assert.equal(result.combat?.attacker.destroyed, true);
  assert.equal(result.combat?.defender.destroyed, true);
  assert.equal(result.state.winner, "draw");
  assert.deepEqual(result.events, [{ type: "draw" }]);
  // The two pawns die in different zones; each zone's kill bonus goes up by 1.
  assert.equal(getZoneValue(result.state, getZoneIndexAt(2, 1, config), config), 2);
  assert.equal(getZoneValue(result.state, getZoneIndexAt(3, 2, config), config), 3);
});

test("Attack needs an action, an adjacent enemy and at least one AP", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 3, 3, 2), pawn("t", "top", 2, 2, 2)],
    apStacks: [stack("bottom", 6, 3, 1)],
    actions: 0,
  });
  expectFail(
    applyMove(
      state,
      { kind: "attack", pawnId: "b", targetPawnId: "t", ap: { row: 1, col: 0 } },
      config,
    ),
    /already used your action/,
  );
  const noAp = scenario({
    pawns: [pawn("b", "bottom", 3, 3, 2), pawn("t", "top", 2, 2, 2)],
    apStacks: [],
  });
  expectFail(
    applyMove(
      noAp.state,
      { kind: "attack", pawnId: "b", targetPawnId: "t", ap: { row: 1, col: 0 } },
      noAp.config,
    ),
    /Not enough AP/,
  );
});

// ── Split ───────────────────────────────────────────────────────────────────

test("Split costs exactly 2 AP, divides charges, and chooses any free adjacent cell", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 3, 3, 5)],
    apStacks: [stack("bottom", 6, 3, 2)],
  });
  assert.equal(getSplitTargets(state, "b", config).length, 8);
  const result = act(
    state,
    { kind: "split", pawnId: "b", to: { row: 4, col: 4 }, ap: { row: 2, col: 0 } },
    config,
  );
  const original = findPawn(result.state, "b");
  assert.equal(original?.charges, 3);
  const created = result.state.pawns.find((item) => item.id !== "b");
  assert.ok(created);
  assert.equal(created.owner, "bottom");
  assert.deepEqual([created.row, created.col], [4, 4]);
  assert.equal(created.charges, 2);
  assert.deepEqual([...result.state.changedPawnIds].sort(), [created.id, "b"].sort());
  assert.equal(getApCountAt(result.state, { row: 6, col: 3 }), 0);
  assert.equal(result.state.actionsLeft, 0);
});

test("Split requires 2 charges, exactly 2 AP and a free adjacent cell", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 3, 3, 1)],
    apStacks: [stack("bottom", 6, 3, 2)],
  });
  expectFail(
    applyMove(state, { kind: "split", pawnId: "b", to: { row: 4, col: 4 }, ap: { row: 2, col: 0 } }, config),
    /at least 2 charges/,
  );

  const oneCharge = scenario({
    pawns: [pawn("b", "bottom", 3, 3, 3)],
    apStacks: [stack("bottom", 6, 3, 1)],
  });
  expectFail(
    applyMove(
      oneCharge.state,
      { kind: "split", pawnId: "b", to: { row: 4, col: 4 }, ap: { row: 1, col: 0 } },
      oneCharge.config,
    ),
    /exactly 2 AP/,
  );

  const corners = scenario({
    pawns: [
      pawn("b", "bottom", 0, 0, 4),
      pawn("t1", "top", 0, 1, 1),
      pawn("t2", "top", 1, 0, 1),
      pawn("t3", "top", 1, 1, 1),
    ],
    apStacks: [stack("bottom", 6, 0, 2)],
  });
  expectFail(
    applyMove(corners.state, { kind: "split", pawnId: "b", to: { row: 1, col: 1 }, ap: { row: 2, col: 0 } }, corners.config),
    /free adjacent/,
  );
  assert.deepEqual(getSplitTargets(corners.state, "b", corners.config), []);
});

test("configured attack bonus per AP and split cost are honoured", () => {
  const { config, state } = scenario({
    editConfig: (cfg) => {
      cfg.rules.attackBonusPerAp = 2;
      cfg.rules.actionCosts.split = 3;
    },
    pawns: [pawn("b", "bottom", 3, 3, 4), pawn("t", "top", 2, 2, 1)],
    apStacks: [stack("bottom", 6, 3, 3)],
  });
  assert.equal(getAttackBonus(3, config), 4);
  const preview = previewAttack(state, "b", "t", 3, config);
  assert.equal(preview?.attackerPower, 8);
  expectFail(
    applyMove(state, { kind: "split", pawnId: "b", to: { row: 4, col: 4 }, ap: { row: 2, col: 0 } }, config),
    /exactly 3 AP/,
  );
  const split = act(
    state,
    { kind: "split", pawnId: "b", to: { row: 4, col: 4 }, ap: { row: 3, col: 0 } },
    config,
  );
  assert.equal(split.state.pawns.length, 3);
});

// ── Turn structure ──────────────────────────────────────────────────────────

test("move, shift and action can each be used once in any order, and all three end the turn", () => {
  const { config, state } = scenario({
    pawns: [
      pawn("b", "bottom", 5, 2, 1),
      pawn("t", "top", 0, 2, 1),
    ],
    apStacks: [
      stack("bottom", 6, 2, 1),
      stack("bottom", 5, 6, 1),
      stack("bottom", 6, 5, 1),
    ],
  });
  // Move first.
  const moved = act(state, { kind: "move", pawnId: "b", to: { row: 4, col: 2 } }, config);
  assert.equal(moved.state.movesLeft, 0);
  assert.equal(moved.state.currentPlayer, "bottom");
  expectFail(
    applyMove(moved.state, { kind: "move", pawnId: "b", to: { row: 2, col: 2 } }, config),
    /already moved/,
  );

  // Shift second.
  const shifted = act(
    moved.state,
    { kind: "shift", from: { row: 6, col: 5 }, to: { row: 6, col: 4 } },
    config,
  );
  assert.equal(shifted.state.shiftsLeft, 0);
  assert.equal(shifted.state.currentPlayer, "bottom");

  // Action third ends the turn automatically.
  const acted = act(
    shifted.state,
    { kind: "charge", pawnId: "b", ap: { row: 1, col: 0 } },
    config,
  );
  assert.equal(acted.state.currentPlayer, "top");
  assert.equal(acted.state.actionsLeft, 1);
  assert.equal(acted.state.movesLeft, 1);
  assert.equal(acted.state.shiftsLeft, 1);
  assert.deepEqual(
    acted.events.filter((event) => event.type === "turnEnded" || event.type === "turnStarted"),
    [
      { type: "turnEnded", player: "bottom", reason: "allUsed" },
      { type: "turnStarted", player: "top" },
    ],
  );
  // Top's turn start spawned its first-cell AP.
  assert.equal(getApCountAt(acted.state, { row: -1, col: 0 }), 1);
  assert.equal(getApCountAt(acted.state, { row: 0, col: -1 }), 1);
  assert.equal(getApCountAt(acted.state, { row: 6, col: 4 }), 1);
  assert.equal(getApCountAt(acted.state, { row: 6, col: 2 }), 0);
  assert.equal(getApCountAt(acted.state, { row: 0, col: 2 }), 0);
});

test("a pawn may act and then move, or move and then act, in the same turn", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 5, 2, 1), pawn("t", "top", 0, 0, 1)],
    apStacks: [stack("bottom", 6, 2, 1)],
  });
  // Act first, then move.
  const acted = act(state, { kind: "charge", pawnId: "b", ap: { row: 1, col: 0 } }, config);
  assert.equal(acted.state.currentPlayer, "bottom");
  assert.equal(findPawn(acted.state, "b")?.charges, 2);
  const moved = act(acted.state, { kind: "move", pawnId: "b", to: { row: 4, col: 2 } }, config);
  assert.equal(findPawn(moved.state, "b")?.row, 4);
  assert.equal(moved.state.currentPlayer, "bottom");
  assert.equal(moved.state.shiftsLeft, 1, "shift is still available");
  const ended = act(moved.state, { kind: "endTurn" }, config);
  assert.equal(ended.state.currentPlayer, "top");
});

test("End Turn passes anytime; explicit endTurn advances the next player's AP and resets budgets", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 5, 2, 1), pawn("t", "top", 0, 0, 1)],
    apStacks: [
      stack("bottom", 6, 5, 1),
      stack("bottom", 5, 6, 1),
      stack("top", -1, 1, 2),
    ],
  });
  const result = act(state, { kind: "endTurn" }, config);
  assert.equal(result.state.currentPlayer, "top");
  assert.deepEqual(
    result.events.filter((event) => event.type === "turnEnded" || event.type === "turnStarted"),
    [
      { type: "turnEnded", player: "bottom", reason: "ended" },
      { type: "turnStarted", player: "top" },
    ],
  );
  assert.equal(result.state.movesLeft, 1);
  assert.equal(result.state.shiftsLeft, 1);
  assert.equal(result.state.actionsLeft, 1);
  // Top's old stack advanced, and new AP spawned in both first cells.
  assert.equal(getApCountAt(result.state, { row: -1, col: 1 }), 0);
  assert.equal(getApCountAt(result.state, { row: -1, col: 2 }), 2);
  assert.equal(getApCountAt(result.state, { row: -1, col: 0 }), 1);
  assert.equal(getApCountAt(result.state, { row: 0, col: -1 }), 1);
  // Bottom's stacks did not advance during Top's turn start.
  assert.equal(getApCountAt(result.state, { row: 6, col: 5 }), 1);
  assert.equal(getApCountAt(result.state, { row: 5, col: 6 }), 1);
});

test("pawn movement stays queen-like, free, blocked by the first obstacle and unmarked", () => {
  const { config, state } = scenario({
    pawns: [
      pawn("b", "bottom", 4, 2, 2),
      pawn("blocker", "top", 2, 2, 2),
    ],
  });
  const targets = getRegularMoveTargets(state, "b", config).map(coordKey);
  // Vertical upward is blocked at and beyond row 2.
  assert.ok(!targets.includes("2,2"));
  assert.ok(!targets.includes("1,2"));
  assert.ok(targets.includes("3,2"));
  assert.ok(targets.includes("4,5"));
  assert.ok(targets.includes("1,5"));

  const moved = act(state, { kind: "move", pawnId: "b", to: { row: 3, col: 3 } }, config);
  assert.equal(findPawn(moved.state, "b")?.charges, 2);
  assert.deepEqual(moved.state.changedPawnIds, []);
  expectFail(
    applyMove(state, { kind: "move", pawnId: "b", to: { row: 2, col: 2 } }, config),
    /occupied/,
  );
  expectFail(
    applyMove(state, { kind: "move", pawnId: "b", to: { row: 1, col: 2 } }, config),
    /blocks/,
  );
  expectFail(
    applyMove(state, { kind: "move", pawnId: "b", to: { row: 5, col: 5 } }, config),
    /row, column or diagonal/,
  );
});

// ── Move generation and purity ──────────────────────────────────────────────

test("getLegalMoves lists distinct legal moves, including endTurn, and every one applies", () => {
  const state = createInitialState(CONFIG);
  const moves = getLegalMoves(state, CONFIG);
  assert.ok(moves.length > 0);
  assert.ok(moves.some((move) => move.kind === "move"));
  assert.ok(moves.some((move) => move.kind === "shift"));
  assert.ok(moves.some((move) => move.kind === "charge"));
  assert.ok(moves.some((move) => move.kind === "endTurn"));
  assert.equal(new Set(moves.map((move) => JSON.stringify(move))).size, moves.length);
  for (const move of moves) {
    const result = applyMove(state, move, CONFIG);
    assert.equal(result.ok, true, `Rejected generated move ${JSON.stringify(move)}: ${result.ok ? "" : result.error}`);
  }
});

test("generated moves stay legal through random playouts and evaluation stays zero-sum", async () => {
  // Imported lazily to keep this engine test focused on the rules.
  const { evaluateState } = await import("../src/ai.ts");
  let seed = 4242;
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let state = createInitialState(CONFIG);
  for (let ply = 0; ply < 120 && state.winner === null; ply += 1) {
    const moves = getLegalMoves(state, CONFIG);
    assert.ok(moves.length > 0);
    assert.equal(new Set(moves.map((move) => JSON.stringify(move))).size, moves.length);
    for (const move of moves) {
      assert.equal(applyMove(state, move, CONFIG).ok, true, JSON.stringify(move));
    }
    const chosen = moves[Math.floor(rng() * moves.length)];
    assert.ok(chosen);
    state = must(applyMove(state, chosen, CONFIG)).state;
    assert.equal(evaluateState(state, CONFIG, "top") + evaluateState(state, CONFIG, "bottom"), 0);
  }
});

test("applyMove never mutates the input state and cloneGameState is independent", () => {
  const state = createInitialState(CONFIG);
  const snapshot = structuredClone(state);
  const move = getLegalMoves(state, CONFIG).find((item) => item.kind === "move");
  assert.ok(move);
  must(applyMove(state, move, CONFIG));
  assert.deepEqual(state, snapshot);

  const clone = cloneGameState(state);
  assert.deepEqual(clone, state);
  clone.pawns[0]!.charges = 99;
  clone.apStacks[0]!.count = 3;
  clone.zoneBonuses[0] = 4;
  clone.zoneScoredThisRound[0] = true;
  assert.notDeepEqual(clone, state);
});

// ── Zones, rounds, scoring and wins stay intact ─────────────────────────────

test("each player scores their zones at the start of their turn from round 2", () => {
  const { config, state } = scenario({
    editConfig: (cfg) => {
      cfg.zones.values = [
        [1, 0, 0],
        [0, 2, 0],
        [0, 0, 0],
      ];
    },
    pawns: [
      pawn("b", "bottom", 2, 2, 3),
      pawn("t", "top", 0, 0, 1),
    ],
    current: "bottom",
  });

  // Round 1: no turn-start scoring yet.
  const afterBottom = act(state, { kind: "endTurn" }, config);
  assert.equal(afterBottom.state.round, 1);
  assert.equal(afterBottom.state.currentPlayer, "top");
  assert.equal(afterBottom.state.scores.bottom, 0);
  assert.equal(afterBottom.state.scores.top, 0);
  assert.equal(afterBottom.events.some((event) => event.type === "turnScored"), false);

  // Top ends round 1. The round value changes first, then Bottom opens round 2
  // by scoring the center zone (value 2). The zone keeps its value until the
  // end of the round.
  const afterTop = act(afterBottom.state, { kind: "endTurn" }, config);
  assert.equal(afterTop.state.round, 2);
  assert.equal(afterTop.state.currentPlayer, "bottom");
  assert.equal(afterTop.state.scores.bottom, 2);
  assert.equal(afterTop.state.scores.top, 0);
  assert.equal(getZoneValue(afterTop.state, 4, config), 2);
  assert.equal(getZoneValue(afterTop.state, 1, config), 1);
  assert.deepEqual(
    afterTop.events.map((event) => event.type),
    ["turnEnded", "roundEnded", "turnScored", "turnStarted"],
  );
  const bottomScore = afterTop.events.find(
    (event): event is Extract<GameEvent, { type: "turnScored" }> =>
      event.type === "turnScored",
  );
  assert.ok(bottomScore);
  assert.equal(bottomScore.player, "bottom");
  assert.equal(bottomScore.round, 2);
  assert.deepEqual(bottomScore.scoresBefore, { top: 0, bottom: 0 });
  assert.deepEqual(bottomScore.scoresAfter, { top: 0, bottom: 2 });
  assert.deepEqual(
    bottomScore.awards.map((award) => [award.zoneIndex, award.winner, award.points]),
    [[4, "bottom", 2]],
  );
  assert.equal(afterTop.state.zoneScoredThisRound[4], true);

  // Bottom ends their turn; Top opens their own round-2 turn and scores the
  // top-left zone separately.
  const afterBottomAgain = act(afterTop.state, { kind: "endTurn" }, config);
  assert.equal(afterBottomAgain.state.round, 2);
  assert.equal(afterBottomAgain.state.currentPlayer, "top");
  assert.equal(afterBottomAgain.state.scores.top, 1);
  assert.equal(afterBottomAgain.state.scores.bottom, 2);
  assert.deepEqual(
    afterBottomAgain.events.map((event) => event.type),
    ["turnEnded", "turnScored", "turnStarted"],
  );
  const topScore = afterBottomAgain.events.find(
    (event): event is Extract<GameEvent, { type: "turnScored" }> =>
      event.type === "turnScored",
  );
  assert.ok(topScore);
  assert.equal(topScore.player, "top");
  assert.deepEqual(
    topScore.awards.map((award) => [award.zoneIndex, award.winner, award.points]),
    [[0, "top", 1]],
  );

  // End of round 2: both scored zones lose 1, an empty zone gains another 1,
  // and Bottom starts round 3 by scoring the now value-1 center zone.
  const afterRoundTwo = act(afterBottomAgain.state, { kind: "endTurn" }, config);
  assert.equal(afterRoundTwo.state.round, 3);
  assert.equal(afterRoundTwo.state.currentPlayer, "bottom");
  assert.equal(afterRoundTwo.state.scores.bottom, 3);
  assert.equal(afterRoundTwo.state.scores.top, 1);
  assert.equal(getZoneValue(afterRoundTwo.state, 4, config), 1);
  assert.equal(getZoneValue(afterRoundTwo.state, 0, config), 0);
  assert.equal(getZoneValue(afterRoundTwo.state, 1, config), 2);
  assert.equal(afterRoundTwo.state.zoneScoredThisRound[0], false);
  assert.equal(afterRoundTwo.state.zoneScoredThisRound[4], true);
});

test("a zone scored by both players in one round loses only 1 value at round end", () => {
  const { config, state } = scenario({
    editConfig: (cfg) => {
      cfg.zones.values = [
        [0, 0, 0],
        [0, 3, 0],
        [0, 0, 0],
      ];
    },
    pawns: [
      pawn("b", "bottom", 2, 2, 3),
      pawn("t", "top", 2, 3, 2),
    ],
    current: "bottom",
  });
  // Round 1 passes with no turn-start scoring.
  const afterBottom = act(state, { kind: "endTurn" }, config);
  const afterTop = act(afterBottom.state, { kind: "endTurn" }, config);
  assert.equal(afterTop.state.round, 2);
  assert.equal(afterTop.state.scores.bottom, 3);
  assert.equal(afterTop.state.scores.top, 0);

  // Bottom scores the center zone, then leaves it. Top takes control and scores
  // the same zone during the same round.
  const movedOut = act(
    afterTop.state,
    { kind: "move", pawnId: "b", to: { row: 4, col: 4 } },
    config,
  );
  const topTurn = act(movedOut.state, { kind: "endTurn" }, config);
  assert.equal(topTurn.state.currentPlayer, "top");
  assert.equal(topTurn.state.scores.bottom, 3);
  assert.equal(topTurn.state.scores.top, 3);
  assert.equal(getZoneValue(topTurn.state, 4, config), 3);

  // Ending round 2 drops the twice-scored zone by only 1. The round-3 opening
  // player does not control it; Top scores its new value 2 at their turn start.
  const afterRoundTwo = act(topTurn.state, { kind: "endTurn" }, config);
  assert.equal(afterRoundTwo.state.round, 3);
  assert.equal(getZoneValue(afterRoundTwo.state, 4, config), 2);
  assert.equal(afterRoundTwo.state.scores.top, 3);
  const toTopTurn = act(afterRoundTwo.state, { kind: "endTurn" }, config);
  assert.equal(toTopTurn.state.currentPlayer, "top");
  assert.equal(toTopTurn.state.scores.top, 5);
});

test("a custom Top starter scores first at the start of round 2", () => {
  const { config, state } = scenario({
    editConfig: (cfg) => {
      cfg.startingPlayer = "top";
      cfg.zones.values = [
        [1, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ];
    },
    pawns: [
      pawn("t", "top", 0, 0, 1),
      pawn("b", "bottom", 2, 2, 1),
    ],
    current: "top",
  });
  assert.equal(state.currentPlayer, "top");
  assert.equal(state.round, 1);
  const afterTop = act(state, { kind: "endTurn" }, config);
  assert.equal(afterTop.state.currentPlayer, "bottom");
  assert.equal(afterTop.state.scores.top, 0);
  const afterBottom = act(afterTop.state, { kind: "endTurn" }, config);
  assert.equal(afterBottom.state.round, 2);
  assert.equal(afterBottom.state.currentPlayer, "top");
  assert.equal(afterBottom.state.scores.top, 1);
  assert.equal(afterBottom.state.scores.bottom, 0);
  assert.ok(
    afterBottom.events.some(
      (event) => event.type === "turnScored" && event.player === "top" && event.round === 2,
    ),
  );
});

test("destroying the last enemy pawn wins immediately and raising a kill bonus", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 2, 2, 4), pawn("t", "top", 1, 1, 1)],
    apStacks: [stack("bottom", 6, 2, 1)],
  });
  const result = act(
    state,
    { kind: "attack", pawnId: "b", targetPawnId: "t", ap: { row: 1, col: 0 } },
    config,
  );
  assert.equal(result.state.winner, "bottom");
  assert.deepEqual(result.events, [{ type: "gameOver", winner: "bottom" }]);
  assert.equal(getZoneValue(result.state, getZoneIndexAt(1, 1, config), config), 1);
  assert.equal(getZoneChargeTotals(result.state, getZoneIndexAt(1, 1, config), config).top, 0);
});

test("reaching the win score at the start of a turn ends the game", () => {
  const { config, state } = scenario({
    editConfig: (cfg) => {
      cfg.zones.winScore = 2;
      cfg.zones.values = [
        [0, 0, 0],
        [2, 0, 0],
        [0, 0, 0],
      ];
    },
    pawns: [pawn("b", "bottom", 2, 0, 3), pawn("t", "top", 0, 0, 1)],
    current: "bottom",
  });
  const afterBottom = act(state, { kind: "endTurn" }, config);
  const afterTop = act(afterBottom.state, { kind: "endTurn" }, config);
  assert.equal(afterTop.state.winner, "bottom");
  assert.equal(afterTop.state.scores.bottom, 2);
  assert.ok(afterTop.events.some((event) => event.type === "gameOver" && event.winner === "bottom"));
  assert.ok(
    afterTop.events.some(
      (event) => event.type === "turnScored" && event.player === "bottom" && event.round === 2,
    ),
  );
  assert.equal(afterTop.events.some((event) => event.type === "turnStarted"), false);
});

test("the second player can win from their own start-of-turn scoring", () => {
  const { config, state } = scenario({
    editConfig: (cfg) => {
      cfg.zones.winScore = 2;
      cfg.zones.values = [
        [2, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ];
    },
    pawns: [pawn("b", "bottom", 2, 2, 1), pawn("t", "top", 0, 0, 1)],
    current: "bottom",
  });
  // Round 1: Bottom ends, Top plays without scoring yet, then Bottom opens
  // round 2 without scoring. Top then opens their round-2 turn and wins.
  const afterBottom = act(state, { kind: "endTurn" }, config);
  assert.equal(afterBottom.state.currentPlayer, "top");
  assert.equal(afterBottom.state.scores.top, 0);
  const afterTop = act(afterBottom.state, { kind: "endTurn" }, config);
  assert.equal(afterTop.state.round, 2);
  assert.equal(afterTop.state.currentPlayer, "bottom");
  assert.equal(afterTop.state.winner, null);
  const topTurn = act(afterTop.state, { kind: "endTurn" }, config);
  assert.equal(topTurn.state.currentPlayer, "top");
  assert.equal(topTurn.state.winner, "top");
  assert.equal(topTurn.state.scores.top, 2);
  assert.ok(topTurn.events.some((event) => event.type === "gameOver" && event.winner === "top"));
});

// ── AP stacks in initial state if Top starts ────────────────────────────────

test("a custom Top starting player opens with AP in Top's first track cells", () => {
  const config = cloneConfig((cfg) => {
    cfg.startingPlayer = "top";
  });
  const state = createInitialState(config);
  assert.equal(state.currentPlayer, "top");
  assert.deepEqual(
    state.apStacks.map((item) => [item.row, item.col, item.count]),
    [
      [-1, 0, 1],
      [0, -1, 1],
    ],
  );
  assert.equal(getZoneCount(config), 9);
});
