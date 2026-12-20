import test from "node:test";
import assert from "node:assert/strict";

import { CONFIG } from "../src/config.ts";
import type {
  ActionToken,
  GameConfig,
  GameState,
  Pawn,
  PlayerId,
  TokenType,
} from "../src/types.ts";
import {
  applyAction,
  coordKey,
  createInitialState,
  findPawn,
  findToken,
  getActivationTargets,
  getActionCellsFor,
  getActionZone,
  getAlignedTokensForPawn,
  getBoardZone,
  getChargeGain,
  getCombatPower,
  getEmpowerBonus,
  getPlacementCells,
  getRegularMoveTargets,
  getSwapTargets,
  getTokenStepTargets,
  getZoneBaseValue,
  getZoneChargeTotals,
  getZoneController,
  getZoneCount,
  getZoneIndexAt,
  getZonePawnCount,
  getZoneValue,
  getZoneOwner,
  hasAnyLegalAction,
  isOwnedActionCell,
  type ApplyResult,
  type Manoeuvre,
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

function token(
  id: string,
  type: TokenType,
  owner: PlayerId,
  row: number | null,
  col: number | null,
  consumed = false,
): ActionToken {
  return {
    id,
    type,
    owner,
    location: row === null ? "hand" : "board",
    row,
    col,
    consumed,
  };
}

interface ScenarioParts {
  editConfig?: (config: GameConfig) => void;
  pawns?: Pawn[];
  tokens?: ActionToken[];
  current?: PlayerId;
  moves?: number;
}

function scenario(parts: ScenarioParts = {}): { config: GameConfig; state: GameState } {
  const config = cloneConfig(parts.editConfig);
  const state = createInitialState(config);
  state.pawns = parts.pawns ?? [];
  state.tokens = parts.tokens ?? [];
  state.currentPlayer = parts.current ?? config.startingPlayer;
  state.manoeuvresLeft = parts.moves ?? config.rules.manoeuvresPerTurn;
  return { config, state };
}

function must(result: ApplyResult): Extract<ApplyResult, { ok: true }> {
  if (!result.ok) throw new Error(`Expected the manoeuvre to succeed: ${result.error}`);
  return result;
}

function expectFail(result: ApplyResult, pattern?: RegExp): void {
  assert.equal(result.ok, false, "Expected the manoeuvre to be rejected");
  if (!result.ok && pattern) assert.match(result.error, pattern);
}

function act(state: GameState, action: Manoeuvre, config: GameConfig) {
  return must(applyAction(state, action, config));
}

// ── initial setup & geometry ─────────────────────────────────────────────────

test("initial setup matches the brief", () => {
  const config = cloneConfig();
  const state = createInitialState(config);

  assert.equal(state.currentPlayer, "bottom");
  assert.equal(state.manoeuvresLeft, 2);
  assert.equal(state.winner, null);
  assert.equal(state.pawns.length, 8);
  assert.equal(state.tokens.length, 8);
  assert.deepEqual(state.changedPawnIds, []);

  const topPawns = state.pawns
    .filter((p) => p.owner === "top")
    .map((p) => [p.row, p.col, p.charges])
    .sort((a, b) => a[1]! - b[1]!);
  assert.deepEqual(topPawns, [
    [0, 1, 2],
    [0, 2, 2],
    [0, 3, 2],
    [0, 4, 2],
  ]);

  const bottomPawns = state.pawns
    .filter((p) => p.owner === "bottom")
    .map((p) => [p.row, p.col, p.charges])
    .sort((a, b) => a[1]! - b[1]!);
  assert.deepEqual(bottomPawns, [
    [5, 1, 2],
    [5, 2, 2],
    [5, 3, 2],
    [5, 4, 2],
  ]);

  for (const owner of ["top", "bottom"] as const) {
    const hand = state.tokens
      .filter((t) => t.owner === owner && t.location === "hand")
      .map((t) => t.type)
      .sort();
    assert.deepEqual(hand, ["attack", "charge", "empower", "split"]);
  }

  assert.deepEqual(Object.keys(config.tokens).sort(), ["attack", "charge", "empower", "split"]);

  assert.ok(state.tokens.every((t) => t.location === "hand" && !t.consumed));
  assert.equal(new Set(state.tokens.map((t) => t.id)).size, 8);
  assert.equal(new Set(state.pawns.map((p) => p.id)).size, 8);
});

test("action-cell coordinates, ownership and zones", () => {
  const config = cloneConfig();
  const size = config.boardSize;

  assert.equal(getActionZone(-1, 0, size), "up");
  assert.equal(getActionZone(-1, 5, size), "up");
  assert.equal(getActionZone(6, 0, size), "bottom");
  assert.equal(getActionZone(0, -1, size), "left");
  assert.equal(getActionZone(5, 6, size), "right");
  assert.equal(getActionZone(-1, -1, size), null);
  assert.equal(getActionZone(-1, 6, size), null);
  assert.equal(getActionZone(6, -1, size), null);
  assert.equal(getActionZone(6, 6, size), null);
  assert.equal(getActionZone(2, 2, size), null);
  assert.equal(getActionZone(6, 7, size), null);

  for (const cell of [-1, 0, 5, 6]) {
    for (const col of [-1, 0, 5, 6]) {
      const zone = getActionZone(cell, col, size);
      if (zone) assert.ok(["top", "bottom"].includes(getZoneOwner(zone)));
    }
  }

  assert.equal(getZoneOwner("up"), "top");
  assert.equal(getZoneOwner("left"), "top");
  assert.equal(getZoneOwner("bottom"), "bottom");
  assert.equal(getZoneOwner("right"), "bottom");

  const expectedTop = [
    ...Array.from({ length: 6 }, (_, col) => ({ row: -1, col })),
    ...Array.from({ length: 6 }, (_, row) => ({ row, col: -1 })),
  ];
  const expectedBottom = [
    ...Array.from({ length: 6 }, (_, col) => ({ row: 6, col })),
    ...Array.from({ length: 6 }, (_, row) => ({ row, col: 6 })),
  ];
  assert.deepEqual(getActionCellsFor("top", config), expectedTop);
  assert.deepEqual(getActionCellsFor("bottom", config), expectedBottom);

  assert.equal(isOwnedActionCell({ row: 6, col: 0 }, "bottom", config), true);
  assert.equal(isOwnedActionCell({ row: 5, col: 6 }, "bottom", config), true);
  assert.equal(isOwnedActionCell({ row: 6, col: 0 }, "top", config), false);
  assert.equal(isOwnedActionCell({ row: -1, col: 0 }, "top", config), true);
  assert.equal(isOwnedActionCell({ row: 0, col: -1 }, "top", config), true);
  assert.equal(isOwnedActionCell({ row: 1, col: 1 }, "top", config), false);
  assert.equal(isOwnedActionCell({ row: -1, col: -1 }, "top", config), false);
});

// ── placing tokens / manoeuvre economy ───────────────────────────────────────

test("tokens can only be placed on empty action cells of the current player", () => {
  const { config, state } = scenario({
    pawns: [pawn("b-p", "bottom", 5, 0, 2), pawn("t-p", "top", 0, 0, 2)],
    tokens: [
      token("b-move", "charge", "bottom", null, null),
      token("b-charge", "charge", "bottom", null, null),
      token("b-block", "attack", "bottom", 6, 5),
    ],
  });

  const cells = getPlacementCells(state, "b-move", config).map(coordKey);
  assert.equal(cells.length, 11);
  assert.ok(cells.includes("6,0"));
  assert.ok(!cells.includes("6,5"), "Occupied action cell must be excluded");
  assert.ok(!cells.includes("-1,0"), "Top's action row must be excluded");
  assert.ok(!cells.includes("0,-1"), "Top's action column must be excluded");
  assert.ok(!cells.includes("-1,-1"), "Corners are not action cells");

  expectFail(
    applyAction(state, { kind: "tokenPlace", tokenId: "b-move", to: { row: -1, col: 0 } }, config),
    /own action/i,
  );
  expectFail(
    applyAction(state, { kind: "tokenPlace", tokenId: "b-move", to: { row: -1, col: -1 } }, config),
    /own action/i,
  );
  expectFail(
    applyAction(state, { kind: "tokenPlace", tokenId: "b-move", to: { row: 2, col: 2 } }, config),
    /own action/i,
  );
  expectFail(
    applyAction(state, { kind: "tokenPlace", tokenId: "b-move", to: { row: 6, col: 5 } }, config),
    /occupied/i,
  );

  const placed = act(
    state,
    { kind: "tokenPlace", tokenId: "b-move", to: { row: 6, col: 2 } },
    config,
  );
  assert.equal(placed.state.currentPlayer, "bottom");
  assert.equal(placed.state.manoeuvresLeft, 1);
  assert.deepEqual(placed.events, []);
  assert.equal(placed.combat, null);
  const tokenOnBoard = findToken(placed.state, "b-move");
  assert.equal(tokenOnBoard?.location, "board");
  assert.equal(tokenOnBoard?.row, 6);
  assert.equal(tokenOnBoard?.col, 2);
  assert.equal(tokenOnBoard?.consumed, false, "Placed tokens arrive active-face up");

  const remainingCells = getPlacementCells(placed.state, "b-charge", config).map(coordKey);
  assert.ok(!remainingCells.includes("6,2"));
  assert.ok(!remainingCells.includes("6,5"));
});

test("two manoeuvres end the turn and the next player begins with two fresh manoeuvres", () => {
  const { config, state } = scenario({
    pawns: [pawn("b-p", "bottom", 5, 0, 2), pawn("t-p", "top", 0, 0, 2)],
    tokens: [
      token("b-1", "charge", "bottom", null, null),
      token("b-2", "attack", "bottom", null, null),
      token("b-3", "split", "bottom", null, null),
      token("t-1", "charge", "top", null, null),
    ],
  });

  const first = act(
    state,
    { kind: "tokenPlace", tokenId: "b-1", to: { row: 6, col: 0 } },
    config,
  );
  assert.equal(first.state.currentPlayer, "bottom");
  assert.equal(first.state.manoeuvresLeft, 1);
  assert.deepEqual(first.events, []);

  const second = act(
    first.state,
    { kind: "tokenPlace", tokenId: "b-2", to: { row: 0, col: 6 } },
    config,
  );
  assert.equal(second.state.currentPlayer, "top");
  assert.equal(second.state.manoeuvresLeft, 2);
  assert.deepEqual(second.events, [
    { type: "turnEnded", player: "bottom", reason: "manoeuvresSpent" },
    { type: "turnStarted", player: "top" },
  ]);

  expectFail(
    applyAction(
      second.state,
      { kind: "tokenPlace", tokenId: "b-3", to: { row: 1, col: 6 } },
      config,
    ),
    /other player/i,
  );
  expectFail(
    applyAction(
      second.state,
      { kind: "pawnMove", pawnId: "b-p", to: { row: 4, col: 1 } },
      config,
    ),
    /other player/i,
  );
});

// ── pawn movement ────────────────────────────────────────────────────────────

test("a pawn moves like a queen along any distance in all eight directions, for one manoeuvre and no charges", () => {
  const { config, state } = scenario({
    pawns: [
      pawn("b", "bottom", 3, 3, 1),
      pawn("b2", "bottom", 5, 0, 2),
      pawn("b-own-blocker", "bottom", 1, 3, 2),
      pawn("t-blocker", "top", 3, 4, 2),
      pawn("t2", "top", 0, 5, 2),
    ],
    tokens: [],
  });

  const targets = getRegularMoveTargets(state, "b", config).map(coordKey).sort();
  assert.deepEqual(targets, [
    "0,0",
    "1,1",
    "1,5",
    "2,2",
    "2,3",
    "2,4",
    "3,0",
    "3,1",
    "3,2",
    "4,2",
    "4,3",
    "4,4",
    "5,1",
    "5,3",
    "5,5",
  ]);
  assert.ok(!targets.includes("1,3"), "An own pawn blocks a cell");
  assert.ok(!targets.includes("0,3"), "Nothing beyond the first blocker is reachable");
  assert.ok(!targets.includes("3,4"), "An enemy pawn blocks a cell");
  assert.ok(!targets.includes("3,5"), "Nothing beyond the first blocker is reachable");

  expectFail(
    applyAction(state, { kind: "pawnMove", pawnId: "b", to: { row: 1, col: 3 } }, config),
    /occupied/i,
  );
  expectFail(
    applyAction(state, { kind: "pawnMove", pawnId: "b", to: { row: 4, col: 5 } }, config),
    /row, column or diagonal/i,
  );
  expectFail(
    applyAction(state, { kind: "pawnMove", pawnId: "b", to: { row: 3, col: 5 } }, config),
    /blocks that path/i,
  );
  expectFail(
    applyAction(state, { kind: "pawnMove", pawnId: "b", to: { row: 6, col: 2 } }, config),
    /board cell/i,
  );
  expectFail(
    applyAction(state, { kind: "pawnMove", pawnId: "t-blocker", to: { row: 3, col: 2 } }, config),
    /other player/i,
  );

  const moved = act(state, { kind: "pawnMove", pawnId: "b", to: { row: 0, col: 0 } }, config);
  const b = findPawn(moved.state, "b");
  assert.ok(b);
  assert.equal(b.row, 0);
  assert.equal(b.col, 0);
  assert.equal(b.charges, 1, "Moving does not spend charges");
  assert.deepEqual(moved.state.changedPawnIds, []);
  assert.equal(moved.state.currentPlayer, "bottom");
  assert.equal(moved.state.manoeuvresLeft, 1);
  assert.deepEqual(moved.events, []);
  assert.equal(moved.combat, null);
});

test("every pawn can move long distances regardless of its stored charges and stays on the board", () => {
  const { config, state } = scenario({
    pawns: [
      pawn("b", "bottom", 5, 2, 1),
      pawn("b0", "bottom", 5, 4, 0),
      pawn("t", "top", 0, 0, 2),
    ],
    tokens: [],
  });

  const targets = getRegularMoveTargets(state, "b", config).map(coordKey);
  assert.ok(targets.includes("0,2"), "A one-charge pawn can cross the board");
  assert.ok(targets.includes("3,0"), "A one-charge pawn can move several cells diagonally");
  const emptyTargets = getRegularMoveTargets(state, "b0", config).map(coordKey);
  assert.ok(emptyTargets.includes("0,4"), "A zero-charge pawn can also cross the board");

  const weakMove = act(state, { kind: "pawnMove", pawnId: "b", to: { row: 0, col: 2 } }, config);
  assert.equal(findPawn(weakMove.state, "b")?.charges, 1);
  assert.ok(findPawn(weakMove.state, "b"), "A one-charge pawn is not removed after moving");

  const emptyMove = act(state, { kind: "pawnMove", pawnId: "b0", to: { row: 0, col: 4 } }, config);
  assert.ok(findPawn(emptyMove.state, "b0"), "Even a zero-charge pawn can move");
  assert.equal(findPawn(emptyMove.state, "b0")?.charges, 0);
});

// ── activation alignment & split tokens ──────────────────────────────────────

test("a token can only be activated by an own pawn in line with it, and only while active", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 2), pawn("t", "top", 0, 0, 2)],
    tokens: [
      token("off-line", "split", "bottom", 6, 3),
      token("right-line", "split", "bottom", 3, 6),
      token("bottom-line", "split", "bottom", 6, 2, true),
      token("top-token", "split", "top", -1, 2),
      token("hand-token", "split", "bottom", null, null),
    ],
  });

  assert.equal(getActivationTargets(state, "b", "off-line", config), null);
  assert.equal(getActivationTargets(state, "b", "hand-token", config), null);
  assert.equal(getActivationTargets(state, "b", "top-token", config), null);
  assert.equal(getActivationTargets(state, "b", "bottom-line", config), null);

  const aligned = getAlignedTokensForPawn(state, "b", config)
    .map((t) => t.id)
    .sort();
  assert.deepEqual(aligned, ["bottom-line", "right-line"]);

  expectFail(
    applyAction(
      state,
      { kind: "tokenActivate", pawnId: "b", tokenId: "off-line", to: { row: 3, col: 4 } },
      config,
    ),
    /line with it/i,
  );
  expectFail(
    applyAction(
      state,
      { kind: "tokenActivate", pawnId: "b", tokenId: "hand-token" },
      config,
    ),
    /still in your hand/i,
  );
  expectFail(
    applyAction(
      state,
      { kind: "tokenActivate", pawnId: "b", tokenId: "top-token" },
      config,
    ),
    /other player/i,
  );
  expectFail(
    applyAction(
      state,
      { kind: "tokenActivate", pawnId: "b", tokenId: "bottom-line" },
      config,
    ),
    /consumed/i,
  );
});

test("default split axis: action-column tokens spawn along rows and action-row tokens along columns", () => {
  const config = cloneConfig();
  assert.equal(config.rules.splitTokenAxis, "aligned");

  const { state, config: activeConfig } = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 4), pawn("t", "top", 0, 0, 2)],
    tokens: [
      token("col-token", "split", "bottom", 3, 6),
      token("row-token", "split", "bottom", 6, 2),
    ],
  });

  const colTokenPreview = getActivationTargets(state, "b", "col-token", activeConfig);
  assert.ok(colTokenPreview);
  assert.equal(colTokenPreview.effect, "split");
  assert.equal(colTokenPreview.axis, "row");
  assert.deepEqual(colTokenPreview.cells.map(coordKey).sort(), ["3,1", "3,3"]);

  const rowTokenPreview = getActivationTargets(state, "b", "row-token", activeConfig);
  assert.ok(rowTokenPreview);
  assert.equal(rowTokenPreview.effect, "split");
  assert.equal(rowTokenPreview.axis, "col");
  assert.deepEqual(rowTokenPreview.cells.map(coordKey).sort(), ["2,2", "4,2"]);
});
// ── charge token & flipping ──────────────────────────────────────────────────

test("charge token adds two charges, is consumed, and can be flipped back to active", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 2), pawn("t", "top", 0, 0, 2)],
    tokens: [token("ch", "charge", "bottom", 6, 2)],
  });

  const preview = getActivationTargets(state, "b", "ch", config);
  assert.ok(preview);
  assert.equal(preview.effect, "charge");
  assert.deepEqual(preview.cells, []);
  assert.deepEqual(preview.targetPawnIds, []);

  const charged = act(
    state,
    { kind: "tokenActivate", pawnId: "b", tokenId: "ch" },
    config,
  );
  assert.equal(findPawn(charged.state, "b")?.charges, 4);
  assert.deepEqual(charged.state.changedPawnIds, ["b"]);
  assert.equal(findToken(charged.state, "ch")?.consumed, true);
  assert.equal(charged.state.currentPlayer, "bottom");
  assert.equal(charged.state.manoeuvresLeft, 1);
  assert.equal(charged.combat, null);
  assert.equal(getActivationTargets(charged.state, "b", "ch", config), null);

  expectFail(
    applyAction(
      charged.state,
      { kind: "tokenActivate", pawnId: "b", tokenId: "ch" },
      config,
    ),
    /consumed/i,
  );

  const flipped = act(charged.state, { kind: "tokenFlip", tokenId: "ch" }, config);
  assert.equal(findToken(flipped.state, "ch")?.consumed, false);
  assert.equal(findToken(flipped.state, "ch")?.location, "board");
  // Flipping was the second manoeuvre, so the turn passes.
  assert.equal(flipped.state.currentPlayer, "top");
  assert.equal(flipped.state.manoeuvresLeft, 2);
  assert.deepEqual(flipped.events, [
    { type: "turnEnded", player: "bottom", reason: "manoeuvresSpent" },
    { type: "turnStarted", player: "top" },
  ]);
});

test("charge token gains clamp at the six-charge pawn cap", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 5), pawn("t", "top", 0, 0, 2)],
    tokens: [token("ch", "charge", "bottom", 6, 2)],
  });

  const before = findPawn(state, "b");
  assert.ok(before);
  assert.equal(getChargeGain(before, config), 1, "5 charges only gain 1 more");

  const charged = act(state, { kind: "tokenActivate", pawnId: "b", tokenId: "ch" }, config);
  assert.equal(findPawn(charged.state, "b")?.charges, 6);
  assert.deepEqual(charged.state.changedPawnIds, ["b"]);
  assert.equal(findToken(charged.state, "ch")?.consumed, true);

  const maxed = findPawn(charged.state, "b");
  assert.ok(maxed);
  assert.equal(getChargeGain(maxed, config), 0);
  assert.equal(config.rules.maxPawnCharges, 6);
});

test("a pawn already at six charges cannot activate a Charge token", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 6), pawn("t", "top", 0, 0, 2)],
    tokens: [token("ch", "charge", "bottom", 6, 2)],
  });
  const before = structuredClone(state);

  expectFail(
    applyAction(state, { kind: "tokenActivate", pawnId: "b", tokenId: "ch" }, config),
    /maximum 6 charges/i,
  );
  assert.deepEqual(state, before, "a rejected activation leaves the state untouched");
  assert.equal(findPawn(state, "b")?.charges, 6);
  assert.equal(findToken(state, "ch")?.consumed, false, "the token stays active");
});

test("a maxed pawn's blocked Charge activation does not count as a legal action", () => {
  const { config, state } = scenario({
    editConfig: (c) => {
      c.boardSize = 2;
    },
    pawns: [
      pawn("b-max", "bottom", 1, 1, 6),
      pawn("t-1", "top", 0, 0, 2),
      pawn("t-2", "top", 0, 1, 2),
      pawn("t-3", "top", 1, 0, 2),
    ],
    tokens: [
      token("b-charge", "charge", "bottom", 2, 1),
      token("t-block", "attack", "top", 2, 0),
    ],
    current: "bottom",
  });

  const preview = getActivationTargets(state, "b-max", "b-charge", config);
  assert.equal(preview?.effect, "charge");
  assert.equal(getChargeGain(findPawn(state, "b-max")!, config), 0);
  assert.equal(hasAnyLegalAction(state, "bottom", config), false);
});

test("a fully charged empowered pawn fights with power 8", () => {
  const { config, state } = scenario({
    pawns: [pawn("atk", "bottom", 3, 2, 6), pawn("def", "top", 2, 2, 5)],
    tokens: [
      token("atk-token", "attack", "bottom", 3, 6),
      token("emp", "empower", "bottom", 6, 2),
    ],
  });

  const attacker = findPawn(state, "atk");
  assert.ok(attacker);
  assert.equal(getCombatPower(state, attacker, config), 8);

  const res = act(
    state,
    { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token", targetPawnId: "def" },
    config,
  );
  assert.equal(res.combat?.attacker.chargesBefore, 6);
  assert.equal(res.combat?.attacker.empowerBonus, 2);
  assert.equal(res.combat?.attacker.power, 8);
  assert.equal(res.combat?.attacker.chargesAfter, 1);
  assert.equal(res.combat?.attacker.destroyed, false);
  assert.equal(res.combat?.defender.power, 5);
  assert.equal(res.combat?.damageToAttacker, 5);
  assert.equal(res.combat?.damageToDefender, 8);
  assert.equal(res.combat?.defender.destroyed, true);
  assert.equal(findPawn(res.state, "atk")?.charges, 1);
  assert.equal(res.state.winner, "bottom");
});

test("starting pawn charges are capped at the six-charge maximum", () => {
  const config = cloneConfig((edited) => {
    edited.players.bottom.pawns = [{ row: 5, col: 1, charges: 9 }];
  });
  const state = createInitialState(config);
  const bottomPawns = state.pawns.filter((item) => item.owner === "bottom");
  assert.equal(bottomPawns.length, 1);
  assert.equal(bottomPawns[0]?.charges, 6);
});

test("flip costs a manoeuvre, only works on consumed non-passive tokens, and re-enables use", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 2), pawn("t", "top", 0, 0, 2)],
    tokens: [token("ch", "charge", "bottom", 6, 2, true)],
    moves: 3,
  });

  const flipped = act(state, { kind: "tokenFlip", tokenId: "ch" }, config);
  assert.equal(findToken(flipped.state, "ch")?.consumed, false);
  assert.equal(flipped.state.currentPlayer, "bottom");
  assert.equal(flipped.state.manoeuvresLeft, 2);

  expectFail(
    applyAction(flipped.state, { kind: "tokenFlip", tokenId: "ch" }, config),
    /already active/i,
  );

  const charged = act(
    flipped.state,
    { kind: "tokenActivate", pawnId: "b", tokenId: "ch" },
    config,
  );
  assert.equal(findPawn(charged.state, "b")?.charges, 4);
  assert.equal(findToken(charged.state, "ch")?.consumed, true);
  assert.equal(charged.state.currentPlayer, "bottom");
  assert.equal(charged.state.manoeuvresLeft, 1);

  // A consumed token is a legal flip target again.
  const flippedAgain = act(charged.state, { kind: "tokenFlip", tokenId: "ch" }, config);
  assert.equal(findToken(flippedAgain.state, "ch")?.consumed, false);
  assert.equal(flippedAgain.state.currentPlayer, "top");
  assert.deepEqual(flippedAgain.events, [
    { type: "turnEnded", player: "bottom", reason: "manoeuvresSpent" },
    { type: "turnStarted", player: "top" },
  ]);
});

// ── attack token & combat ────────────────────────────────────────────────────

function combatScenario(attackerCharges: number, defenderCharges: number) {
  return scenario({
    pawns: [
      pawn("atk", "bottom", 3, 2, attackerCharges),
      pawn("def", "top", 2, 1, defenderCharges),
      pawn("other-top", "top", 0, 5, 2),
      pawn("other-bottom", "bottom", 5, 0, 2),
    ],
    tokens: [token("atk-token", "attack", "bottom", 6, 2)],
  });
}

test("combat: each pawn deals its own power as damage to the other", () => {
  const { config, state } = combatScenario(4, 2);

  const preview = getActivationTargets(state, "atk", "atk-token", config);
  assert.ok(preview);
  assert.equal(preview.effect, "attack");
  assert.deepEqual(preview.targetPawnIds, ["def"]);
  assert.deepEqual(preview.cells, []);

  const res = act(
    state,
    { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token", targetPawnId: "def" },
    config,
  );
  assert.deepEqual(res.combat, {
    attacker: {
      id: "atk",
      owner: "bottom",
      chargesBefore: 4,
      empowerBonus: 0,
      power: 4,
      chargesAfter: 2,
      destroyed: false,
    },
    defender: {
      id: "def",
      owner: "top",
      chargesBefore: 2,
      empowerBonus: 0,
      power: 2,
      chargesAfter: null,
      destroyed: true,
    },
    damageToAttacker: 2,
    damageToDefender: 4,
  });
  assert.equal(findPawn(res.state, "def"), undefined);
  assert.ok(findPawn(res.state, "atk"));
  assert.equal(findPawn(res.state, "atk")?.charges, 2);
  assert.equal(findToken(res.state, "atk-token")?.consumed, true);
  assert.deepEqual(res.state.changedPawnIds, ["atk"]);
  assert.equal(res.state.winner, null);
  assert.equal(res.state.currentPlayer, "bottom");
  assert.equal(res.state.manoeuvresLeft, 1);
  assert.deepEqual(res.events, []);
});

test("combat: equal power destroys both pawns and still consumes the attack token", () => {
  const { config, state } = combatScenario(2, 2);
  const res = act(
    state,
    { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token", targetPawnId: "def" },
    config,
  );
  assert.equal(res.combat?.damageToAttacker, 2);
  assert.equal(res.combat?.damageToDefender, 2);
  assert.equal(res.combat?.attacker.chargesAfter, null);
  assert.equal(res.combat?.attacker.destroyed, true);
  assert.equal(res.combat?.defender.chargesAfter, null);
  assert.equal(res.combat?.defender.destroyed, true);
  assert.equal(findPawn(res.state, "atk"), undefined);
  assert.equal(findPawn(res.state, "def"), undefined);
  assert.equal(findToken(res.state, "atk-token")?.consumed, true);
  assert.deepEqual(res.state.changedPawnIds, []);
  assert.equal(res.state.manoeuvresLeft, 1);
});

test("combat: both pawns take damage and survivors keep their reduced charge", () => {
  const weak = combatScenario(3, 5);
  const weakRes = act(
    weak.state,
    { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token", targetPawnId: "def" },
    weak.config,
  );
  assert.equal(weakRes.combat?.damageToAttacker, 5);
  assert.equal(weakRes.combat?.damageToDefender, 3);
  assert.equal(weakRes.combat?.attacker.chargesAfter, null);
  assert.equal(weakRes.combat?.attacker.destroyed, true);
  assert.equal(weakRes.combat?.defender.chargesAfter, 2);
  assert.equal(weakRes.combat?.defender.destroyed, false);
  assert.equal(findPawn(weakRes.state, "atk"), undefined);
  assert.equal(findPawn(weakRes.state, "def")?.charges, 2);
  assert.deepEqual(weakRes.state.changedPawnIds, ["def"]);

  const slightlyWeak = combatScenario(4, 3);
  const slightlyWeakRes = act(
    slightlyWeak.state,
    { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token", targetPawnId: "def" },
    slightlyWeak.config,
  );
  assert.equal(slightlyWeakRes.combat?.damageToAttacker, 3);
  assert.equal(slightlyWeakRes.combat?.damageToDefender, 4);
  assert.equal(slightlyWeakRes.combat?.attacker.chargesAfter, 1);
  assert.equal(slightlyWeakRes.combat?.attacker.destroyed, false);
  assert.equal(slightlyWeakRes.combat?.defender.chargesAfter, null);
  assert.equal(slightlyWeakRes.combat?.defender.destroyed, true);
  assert.equal(findPawn(slightlyWeakRes.state, "atk")?.charges, 1);
  assert.equal(findPawn(slightlyWeakRes.state, "def"), undefined);
  assert.deepEqual(slightlyWeakRes.state.changedPawnIds, ["atk"]);
});

test("combat: losing the attacker and the last pawn hands the win to the opponent", () => {
  const { config, state } = scenario({
    pawns: [pawn("atk", "bottom", 3, 2, 1), pawn("def", "top", 2, 1, 2)],
    tokens: [token("atk-token", "attack", "bottom", 6, 2)],
  });

  const res = act(
    state,
    { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token", targetPawnId: "def" },
    config,
  );
  assert.equal(res.combat?.damageToAttacker, 2);
  assert.equal(res.combat?.damageToDefender, 1);
  assert.equal(res.combat?.attacker.destroyed, true);
  assert.equal(res.combat?.attacker.chargesAfter, null);
  assert.equal(res.combat?.defender.destroyed, false);
  assert.equal(findPawn(res.state, "atk"), undefined);
  assert.equal(res.state.winner, "top");
  assert.equal(res.state.currentPlayer, "bottom");
  assert.deepEqual(res.events, [{ type: "gameOver", winner: "top" }]);

  expectFail(
    applyAction(
      res.state,
      { kind: "pawnMove", pawnId: "def", to: { row: 1, col: 1 } },
      config,
    ),
    /already over/i,
  );
});

test("combat: destroying the opponent's last pawn wins immediately", () => {
  const { config, state } = scenario({
    pawns: [pawn("atk", "bottom", 3, 2, 4), pawn("def", "top", 2, 1, 2)],
    tokens: [token("atk-token", "attack", "bottom", 6, 2)],
  });

  const res = act(
    state,
    { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token", targetPawnId: "def" },
    config,
  );
  assert.equal(res.combat?.defender.destroyed, true);
  assert.equal(res.state.winner, "bottom");
  assert.deepEqual(res.events, [{ type: "gameOver", winner: "bottom" }]);
  assert.equal(res.state.currentPlayer, "bottom");
  assert.equal(findPawn(res.state, "atk")?.charges, 2);
});

test("attack targets must be adjacent enemy pawns", () => {
  const { config, state } = scenario({
    pawns: [
      pawn("atk", "bottom", 3, 2, 4),
      pawn("far", "top", 0, 5, 2),
      pawn("other-bottom", "bottom", 5, 0, 2),
    ],
    tokens: [token("atk-token", "attack", "bottom", 6, 2)],
  });

  const preview = getActivationTargets(state, "atk", "atk-token", config);
  assert.ok(preview);
  assert.deepEqual(preview.targetPawnIds, []);

  expectFail(
    applyAction(
      state,
      { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token", targetPawnId: "far" },
      config,
    ),
    /no adjacent enemy/i,
  );
  expectFail(
    applyAction(
      state,
      { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token" },
      config,
    ),
    /no adjacent enemy/i,
  );

  const withNeighbour = structuredClone(state);
  withNeighbour.pawns.push(pawn("near", "top", 2, 3, 2));
  withNeighbour.pawns.push(pawn("own", "bottom", 2, 1, 2));
  const previewWithNeighbour = getActivationTargets(withNeighbour, "atk", "atk-token", config);
  assert.ok(previewWithNeighbour);
  assert.deepEqual(previewWithNeighbour.targetPawnIds, ["near"]);
  expectFail(
    applyAction(
      withNeighbour,
      { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token", targetPawnId: "own" },
      config,
    ),
    /adjacent enemy/i,
  );
});

// ── empower token ────────────────────────────────────────────────────────────

test("empower adds two power per aligned token, but only for the token owner", () => {
  const { config, state } = scenario({
    pawns: [
      pawn("atk", "bottom", 3, 2, 2),
      pawn("def", "top", 2, 2, 4),
      pawn("other-top", "top", 0, 5, 2),
      pawn("other-bottom", "bottom", 5, 0, 2),
    ],
    tokens: [
      token("atk-token", "attack", "bottom", 3, 6),
      token("emp", "empower", "bottom", 6, 2),
    ],
  });

  const atk = findPawn(state, "atk");
  const def = findPawn(state, "def");
  assert.ok(atk && def);
  assert.equal(getEmpowerBonus(state, atk, config), 2);
  // The top pawn is on the same column, but it does not own the bottom empower token.
  assert.equal(getEmpowerBonus(state, def, config), 0);
  assert.equal(getCombatPower(state, atk, config), 4);
  assert.equal(getCombatPower(state, def, config), 4);

  const res = act(
    state,
    { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token", targetPawnId: "def" },
    config,
  );
  assert.equal(res.combat?.attacker.empowerBonus, 2);
  assert.equal(res.combat?.attacker.power, 4);
  assert.equal(res.combat?.attacker.chargesBefore, 2);
  assert.equal(res.combat?.defender.empowerBonus, 0);
  assert.equal(res.combat?.defender.power, 4);
  // Effective powers are equal (4 vs 4), so each pawn takes 4 damage.
  assert.equal(res.combat?.damageToAttacker, 4);
  assert.equal(res.combat?.damageToDefender, 4);
  assert.equal(res.combat?.attacker.destroyed, true);
  assert.equal(res.combat?.defender.destroyed, true);
  assert.equal(findPawn(res.state, "atk"), undefined);
  assert.equal(findPawn(res.state, "def"), undefined);
  assert.equal(findToken(res.state, "atk-token")?.consumed, true);
  assert.equal(findToken(res.state, "emp")?.consumed, false, "Empower is never consumed");
  assert.deepEqual(res.state.changedPawnIds, []);
});

test("combat: empowered power 2 vs normal power 3 destroys both pawns", () => {
  const { config, state } = scenario({
    pawns: [
      pawn("atk", "bottom", 3, 2, 2),
      pawn("def", "top", 2, 1, 3),
    ],
    tokens: [
      token("atk-token", "attack", "bottom", 6, 2),
      token("emp", "empower", "bottom", 3, 6),
    ],
  });

  const res = act(
    state,
    { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token", targetPawnId: "def" },
    config,
  );
  assert.equal(res.combat?.attacker.chargesBefore, 2);
  assert.equal(res.combat?.attacker.empowerBonus, 2);
  assert.equal(res.combat?.attacker.power, 4);
  assert.equal(res.combat?.defender.chargesBefore, 3);
  assert.equal(res.combat?.defender.empowerBonus, 0);
  assert.equal(res.combat?.defender.power, 3);
  assert.equal(res.combat?.damageToAttacker, 3);
  assert.equal(res.combat?.damageToDefender, 4);
  assert.equal(res.combat?.attacker.destroyed, true);
  assert.equal(res.combat?.defender.destroyed, true);
  assert.equal(res.combat?.attacker.chargesAfter, null);
  assert.equal(res.combat?.defender.chargesAfter, null);
  assert.equal(findPawn(res.state, "atk"), undefined);
  assert.equal(findPawn(res.state, "def"), undefined);
  assert.equal(res.state.winner, "draw");
  assert.deepEqual(res.events, [{ type: "draw" }]);
  assert.equal(findToken(res.state, "atk-token")?.consumed, true);
  assert.equal(findToken(res.state, "emp")?.consumed, false);
});

test("empower on a defender's two lines stacks and both pawns can be destroyed", () => {
  const { config, state } = scenario({
    pawns: [
      pawn("atk", "bottom", 3, 2, 4),
      pawn("def", "top", 2, 2, 2),
      pawn("other-bottom", "bottom", 5, 0, 2),
    ],
    tokens: [
      token("atk-token", "attack", "bottom", 6, 2),
      token("emp-up", "empower", "top", -1, 2),
      token("emp-left", "empower", "top", 2, -1),
    ],
  });

  const res = act(
    state,
    { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token", targetPawnId: "def" },
    config,
  );
  assert.equal(res.combat?.attacker.power, 4);
  assert.equal(res.combat?.attacker.empowerBonus, 0);
  assert.equal(res.combat?.defender.power, 6);
  assert.equal(res.combat?.defender.empowerBonus, 4);
  assert.equal(res.combat?.damageToAttacker, 6);
  assert.equal(res.combat?.damageToDefender, 4);
  assert.equal(res.combat?.attacker.destroyed, true);
  assert.equal(res.combat?.defender.destroyed, true);
  assert.equal(findPawn(res.state, "atk"), undefined);
  assert.equal(findPawn(res.state, "def"), undefined);
  assert.deepEqual(res.state.changedPawnIds, []);
  assert.equal(res.state.winner, "bottom");
});

test("empower cannot be activated or flipped, but can be placed and moved", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 2), pawn("t", "top", 0, 0, 2)],
    tokens: [
      token("emp", "empower", "bottom", 6, 2),
      token("emp-hand", "empower", "bottom", null, null),
    ],
  });

  assert.equal(getActivationTargets(state, "b", "emp", config), null);
  expectFail(
    applyAction(state, { kind: "tokenActivate", pawnId: "b", tokenId: "emp" }, config),
    /passive/i,
  );
  expectFail(
    applyAction(state, { kind: "tokenFlip", tokenId: "emp" }, config),
    /passive/i,
  );

  const stepped = act(state, { kind: "tokenStep", tokenId: "emp", to: { row: 6, col: 3 } }, config);
  assert.equal(findToken(stepped.state, "emp")?.row, 6);
  assert.equal(findToken(stepped.state, "emp")?.col, 3);

  const other = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 2), pawn("t", "top", 0, 0, 2)],
    tokens: [token("emp-hand", "empower", "bottom", null, null)],
  });
  const placed = act(
    other.state,
    { kind: "tokenPlace", tokenId: "emp-hand", to: { row: 6, col: 2 } },
    other.config,
  );
  assert.equal(findToken(placed.state, "emp-hand")?.consumed, false);
  assert.equal(findToken(placed.state, "emp-hand")?.location, "board");
});

// ── split token ──────────────────────────────────────────────────────────────

const splitCases: Array<{ charges: number; original: number; spawned: number }> = [
  { charges: 5, original: 3, spawned: 2 },
  { charges: 4, original: 2, spawned: 2 },
  { charges: 3, original: 2, spawned: 1 },
  { charges: 2, original: 1, spawned: 1 },
];

for (const testCase of splitCases) {
  test(`split: a pawn with ${testCase.charges} charges becomes ${testCase.original} + ${testCase.spawned}`, () => {
    const { config, state } = scenario({
      pawns: [pawn("b", "bottom", 2, 2, testCase.charges), pawn("t", "top", 0, 5, 2)],
      tokens: [token("sp", "split", "bottom", 6, 2)],
    });

    const preview = getActivationTargets(state, "b", "sp", config);
    assert.ok(preview);
    assert.equal(preview.effect, "split");
    assert.equal(preview.axis, "col");
    assert.deepEqual(preview.cells.map(coordKey).sort(), ["1,2", "3,2"]);

    const res = act(
      state,
      { kind: "tokenActivate", pawnId: "b", tokenId: "sp", to: { row: 3, col: 2 } },
      config,
    );
    const original = findPawn(res.state, "b");
    assert.ok(original);
    assert.equal(original.row, 2);
    assert.equal(original.col, 2);
    assert.equal(original.charges, testCase.original);

    const bottomPawns = res.state.pawns.filter((p) => p.owner === "bottom");
    assert.equal(bottomPawns.length, 2);
    const spawned = bottomPawns.find((p) => p.id !== "b");
    assert.ok(spawned);
    assert.equal(spawned.row, 3);
    assert.equal(spawned.col, 2);
    assert.equal(spawned.charges, testCase.spawned);
    assert.equal(original.charges + spawned.charges, testCase.charges);
    assert.notEqual(spawned.id, "b");
    assert.equal(new Set(res.state.pawns.map((p) => p.id)).size, res.state.pawns.length);

    assert.deepEqual(res.state.changedPawnIds.slice().sort(), ["b", spawned.id].sort());
    assert.equal(findToken(res.state, "sp")?.consumed, true);
    assert.equal(res.state.currentPlayer, "bottom");
    assert.equal(res.state.manoeuvresLeft, 1);
    assert.deepEqual(res.events, []);
    assert.equal(res.state.winner, null);
  });
}

test("split requires two charges and a free adjacent cell on the split line", () => {
  // Default direction: the action-row token at (6,2) follows column 2.
  const noCharge = scenario({
    pawns: [pawn("b", "bottom", 2, 2, 1), pawn("t", "top", 0, 5, 2)],
    tokens: [token("sp", "split", "bottom", 6, 2)],
  });
  const lowPreview = getActivationTargets(noCharge.state, "b", "sp", noCharge.config);
  assert.ok(lowPreview);
  assert.equal(lowPreview.axis, "col");
  assert.deepEqual(lowPreview.cells, []);
  expectFail(
    applyAction(
      noCharge.state,
      { kind: "tokenActivate", pawnId: "b", tokenId: "sp", to: { row: 3, col: 2 } },
      noCharge.config,
    ),
    /charges/i,
  );

  const blocked = scenario({
    pawns: [
      pawn("b", "bottom", 2, 2, 4),
      pawn("upper-blocker", "bottom", 1, 2, 2),
      pawn("lower-blocker", "top", 3, 2, 2),
      pawn("t", "top", 0, 5, 2),
    ],
    tokens: [token("sp", "split", "bottom", 6, 2)],
  });
  const blockedPreview = getActivationTargets(blocked.state, "b", "sp", blocked.config);
  assert.ok(blockedPreview);
  assert.deepEqual(blockedPreview.cells, []);
  expectFail(
    applyAction(
      blocked.state,
      { kind: "tokenActivate", pawnId: "b", tokenId: "sp", to: { row: 3, col: 2 } },
      blocked.config,
    ),
    /free adjacent/i,
  );

  const oneSide = scenario({
    pawns: [
      pawn("b", "bottom", 2, 2, 4),
      pawn("upper-blocker", "bottom", 1, 2, 2),
      pawn("t", "top", 0, 5, 2),
    ],
    tokens: [token("sp", "split", "bottom", 6, 2)],
  });
  const oneSidePreview = getActivationTargets(oneSide.state, "b", "sp", oneSide.config);
  assert.ok(oneSidePreview);
  assert.deepEqual(oneSidePreview.cells, [{ row: 3, col: 2 }]);
  expectFail(
    applyAction(
      oneSide.state,
      { kind: "tokenActivate", pawnId: "b", tokenId: "sp", to: { row: 1, col: 2 } },
      oneSide.config,
    ),
    /free adjacent/i,
  );
  expectFail(
    applyAction(
      oneSide.state,
      { kind: "tokenActivate", pawnId: "b", tokenId: "sp", to: { row: 3, col: 3 } },
      oneSide.config,
    ),
    /free adjacent/i,
  );

  const edge = scenario({
    pawns: [pawn("b", "bottom", 0, 0, 4), pawn("t", "top", 5, 5, 2)],
    tokens: [token("sp", "split", "bottom", 6, 0)],
  });
  const edgePreview = getActivationTargets(edge.state, "b", "sp", edge.config);
  assert.ok(edgePreview);
  assert.deepEqual(edgePreview.cells, [{ row: 1, col: 0 }]);
});

const splitAxisCases: Array<{
  name: string;
  mode: "action-cell" | "aligned";
  at: [number, number];
  cells: string[];
}> = [
  {
    name: "alternate mode: action-column split spawns along the column",
    mode: "action-cell",
    at: [2, 6],
    cells: ["1,2", "3,2"],
  },
  {
    name: "default mode: action-row split spawns along the column",
    mode: "aligned",
    at: [6, 2],
    cells: ["1,2", "3,2"],
  },
  {
    name: "default mode: action-column split spawns along the row",
    mode: "aligned",
    at: [2, 6],
    cells: ["2,1", "2,3"],
  },
];

for (const testCase of splitAxisCases) {
  test(`split direction: ${testCase.name}`, () => {
    const { config, state } = scenario({
      editConfig: (c) => {
        c.rules.splitTokenAxis = testCase.mode;
      },
      pawns: [pawn("b", "bottom", 2, 2, 4), pawn("t", "top", 0, 5, 2)],
      tokens: [token("sp", "split", "bottom", testCase.at[0], testCase.at[1])],
    });
    const preview = getActivationTargets(state, "b", "sp", config);
    assert.ok(preview);
    assert.equal(preview.effect, "split");
    assert.deepEqual(preview.cells.map(coordKey).sort(), [...testCase.cells].sort());
  });
}

// ── moving, swapping and passive tokens ──────────────────────────────────────

test("a placed token can step one empty cell along its own action line", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 2), pawn("t", "top", 0, 0, 2)],
    tokens: [
      token("mv", "charge", "bottom", 6, 2),
      token("blocker", "charge", "bottom", 6, 1),
    ],
  });

  assert.deepEqual(
    getTokenStepTargets(state, "mv", config).map(coordKey).sort(),
    ["6,3"],
  );

  expectFail(
    applyAction(state, { kind: "tokenStep", tokenId: "mv", to: { row: 6, col: 1 } }, config),
    /occupied/i,
  );
  expectFail(
    applyAction(state, { kind: "tokenStep", tokenId: "mv", to: { row: 6, col: 4 } }, config),
    /one empty cell/i,
  );
  expectFail(
    applyAction(state, { kind: "tokenStep", tokenId: "mv", to: { row: 5, col: 2 } }, config),
    /action row or column/i,
  );
  expectFail(
    applyAction(state, { kind: "tokenStep", tokenId: "mv", to: { row: 5, col: 3 } }, config),
    /action row or column/i,
  );

  const blockerStepped = act(
    state,
    { kind: "tokenStep", tokenId: "blocker", to: { row: 6, col: 0 } },
    config,
  );
  // After freeing the left cell, it becomes a valid destination.
  const targets = getTokenStepTargets(blockerStepped.state, "mv", config).map(coordKey).sort();
  assert.deepEqual(targets, ["6,1", "6,3"]);

  const stepped = act(
    state,
    { kind: "tokenStep", tokenId: "blocker", to: { row: 6, col: 0 } },
    config,
  );
  assert.equal(findToken(stepped.state, "blocker")?.col, 0);
  assert.equal(findToken(stepped.state, "blocker")?.row, 6);
  assert.equal(findToken(stepped.state, "blocker")?.consumed, false);
  assert.equal(stepped.state.currentPlayer, "bottom");
  assert.equal(stepped.state.manoeuvresLeft, 1);
  assert.deepEqual(stepped.events, []);

  const edge = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 2), pawn("t", "top", 0, 0, 2)],
    tokens: [token("edge", "charge", "bottom", 6, 0)],
  });
  assert.deepEqual(getTokenStepTargets(edge.state, "edge", edge.config), [{ row: 6, col: 1 }]);

  const topEdge = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 2), pawn("t", "top", 0, 0, 2)],
    tokens: [token("up-edge", "charge", "top", -1, 5)],
  });
  assert.deepEqual(getTokenStepTargets(topEdge.state, "up-edge", topEdge.config), [
    { row: -1, col: 4 },
  ]);
});

test("moving or swapping a token does not change its consumed face", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 2), pawn("t", "top", 0, 0, 2)],
    tokens: [token("consumed", "charge", "bottom", 6, 2, true)],
  });

  const stepped = act(
    state,
    { kind: "tokenStep", tokenId: "consumed", to: { row: 6, col: 3 } },
    config,
  );
  assert.equal(findToken(stepped.state, "consumed")?.consumed, true);
  assert.equal(findToken(stepped.state, "consumed")?.col, 3);
});

test("invert swaps the positions of two of the current player's placed tokens", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 2), pawn("t", "top", 0, 0, 2)],
    tokens: [
      token("mv", "charge", "bottom", 6, 2, false),
      token("atk", "attack", "bottom", 3, 6, true),
      token("top-token", "charge", "top", -1, 2, false),
      token("hand-token", "split", "bottom", null, null, false),
    ],
  });

  assert.deepEqual(getSwapTargets(state, "mv"), ["atk"]);

  expectFail(
    applyAction(state, { kind: "tokenSwap", tokenId: "mv", withTokenId: "mv" }, config),
    /different token/i,
  );
  expectFail(
    applyAction(state, { kind: "tokenSwap", tokenId: "mv", withTokenId: "top-token" }, config),
    /own action tokens/i,
  );
  expectFail(
    applyAction(state, { kind: "tokenSwap", tokenId: "mv", withTokenId: "hand-token" }, config),
    /already be on the board/i,
  );
  expectFail(
    applyAction(state, { kind: "tokenSwap", tokenId: "hand-token", withTokenId: "mv" }, config),
    /before inverting/i,
  );

  const swapped = act(state, { kind: "tokenSwap", tokenId: "mv", withTokenId: "atk" }, config);
  const mv = findToken(swapped.state, "mv");
  const atk = findToken(swapped.state, "atk");
  assert.equal(mv?.row, 3);
  assert.equal(mv?.col, 6);
  assert.equal(mv?.consumed, false);
  assert.equal(atk?.row, 6);
  assert.equal(atk?.col, 2);
  assert.equal(atk?.consumed, true, "Consumed face travels with the token");
  assert.equal(swapped.state.currentPlayer, "bottom");
  assert.equal(swapped.state.manoeuvresLeft, 1);
  assert.deepEqual(swapped.state.changedPawnIds, []);
  assert.deepEqual(swapped.events, []);
});

// ── legal-action detection, changed markers and draws ────────────────────────

test("hasAnyLegalAction detects stuck, placement-able, flippable and swappable positions", () => {
  // A completely full 2x2 board leaves no pawn with a free adjacent cell.
  const stuck = scenario({
    editConfig: (c) => {
      c.boardSize = 2;
    },
    pawns: [
      pawn("b", "bottom", 1, 1, 1),
      pawn("t1", "top", 0, 0, 2),
      pawn("t2", "top", 0, 1, 2),
      pawn("t3", "top", 1, 0, 2),
    ],
    tokens: [],
  });
  assert.equal(hasAnyLegalAction(stuck.state, "bottom", stuck.config), false);
  assert.equal(hasAnyLegalAction(stuck.state, "top", stuck.config), false);

  const canPlace = structuredClone(stuck.state);
  canPlace.tokens = [token("hand", "attack", "bottom", null, null)];
  assert.equal(hasAnyLegalAction(canPlace, "bottom", stuck.config), true);

  const canFlip = structuredClone(stuck.state);
  canFlip.tokens = [token("used", "split", "bottom", 2, 0, true)];
  assert.equal(hasAnyLegalAction(canFlip, "bottom", stuck.config), true);

  const canSwap = structuredClone(stuck.state);
  canSwap.tokens = [
    token("a", "charge", "bottom", 2, 0, false),
    token("b", "split", "bottom", 2, 1, false),
  ];
  assert.equal(hasAnyLegalAction(canSwap, "bottom", stuck.config), true);
});

test("only the latest manoeuvre's charge changes are marked", () => {
  const { config, state } = scenario({
    pawns: [
      pawn("b1", "bottom", 4, 1, 2),
      pawn("b2", "bottom", 4, 2, 2),
      pawn("t", "top", 0, 0, 2),
    ],
    tokens: [
      token("ch1", "charge", "bottom", 6, 1),
      token("ch2", "charge", "bottom", 6, 2),
    ],
    moves: 3,
  });

  const first = act(
    state,
    { kind: "tokenActivate", pawnId: "b1", tokenId: "ch1" },
    config,
  );
  assert.deepEqual(first.state.changedPawnIds, ["b1"]);
  assert.equal(first.state.currentPlayer, "bottom");
  assert.equal(first.state.manoeuvresLeft, 2);

  const second = act(
    first.state,
    { kind: "tokenActivate", pawnId: "b2", tokenId: "ch2" },
    config,
  );
  assert.deepEqual(second.state.changedPawnIds, ["b2"]);
  assert.equal(second.state.currentPlayer, "bottom");
  assert.equal(second.state.manoeuvresLeft, 1);
});

test("a token placement clears any previous charge-change highlight", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 4, 1, 2), pawn("t", "top", 0, 0, 2)],
    tokens: [
      token("ch", "charge", "bottom", 6, 1),
      token("hand", "attack", "bottom", null, null),
    ],
  });
  const charged = act(
    state,
    { kind: "tokenActivate", pawnId: "b", tokenId: "ch" },
    config,
  );
  assert.deepEqual(charged.state.changedPawnIds, ["b"]);
  const placed = act(
    charged.state,
    { kind: "tokenPlace", tokenId: "hand", to: { row: 6, col: 2 } },
    config,
  );
  assert.deepEqual(placed.state.changedPawnIds, []);
});

test("moving a pawn leaves its charges untouched and does not mark it", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 4, 1, 2), pawn("t", "top", 0, 0, 2)],
    tokens: [],
  });
  const moved = act(state, { kind: "pawnMove", pawnId: "b", to: { row: 3, col: 2 } }, config);
  assert.equal(findPawn(moved.state, "b")?.charges, 2);
  assert.deepEqual(moved.state.changedPawnIds, []);
});

test("if the next player has no legal manoeuvre, the game ends in a draw", () => {
  const { config, state } = scenario({
    editConfig: (c) => {
      c.boardSize = 2;
    },
    pawns: [
      pawn("b", "bottom", 1, 1, 2),
      pawn("t1", "top", 0, 0, 2),
      pawn("t2", "top", 0, 1, 2),
      pawn("t3", "top", 1, 0, 2),
    ],
    tokens: [token("b-hand", "attack", "bottom", null, null)],
    current: "bottom",
    moves: 1,
  });

  const res = act(
    state,
    { kind: "tokenPlace", tokenId: "b-hand", to: { row: 2, col: 0 } },
    config,
  );
  assert.equal(res.state.winner, "draw");
  assert.equal(res.state.currentPlayer, "bottom");
  assert.deepEqual(res.events, [
    { type: "turnEnded", player: "bottom", reason: "manoeuvresSpent" },
    { type: "draw" },
  ]);
  expectFail(
    applyAction(res.state, { kind: "tokenStep", tokenId: "b-hand", to: { row: 2, col: 1 } }, config),
    /already over/i,
  );
  assert.equal(res.state.winner, "draw");
});

test("a player with no legal action left after acting passes automatically", () => {
  const { config, state } = scenario({
    editConfig: (c) => {
      c.boardSize = 2;
    },
    pawns: [
      pawn("b", "bottom", 1, 1, 1),
      pawn("t1", "top", 0, 0, 2),
      pawn("t2", "top", 0, 1, 2),
      pawn("t3", "top", 1, 0, 2),
    ],
    tokens: [
      token("b-split", "split", "bottom", 2, 0, true),
      token("t-block", "attack", "top", 2, 1, false),
      token("t-hand", "attack", "top", null, null),
    ],
    current: "bottom",
    moves: 2,
  });

  assert.equal(hasAnyLegalAction(state, "bottom", config), true, "The consumed token can be flipped");
  const res = act(state, { kind: "tokenFlip", tokenId: "b-split" }, config);
  assert.equal(res.state.currentPlayer, "top");
  assert.equal(res.state.manoeuvresLeft, 2);
  assert.deepEqual(res.events, [
    { type: "autoPassed", player: "bottom" },
    { type: "turnEnded", player: "bottom", reason: "noManoeuvres" },
    { type: "turnStarted", player: "top" },
  ]);
});

test("applyAction never mutates the state passed in", () => {
  const { config, state } = scenario({
    pawns: [pawn("b", "bottom", 3, 2, 3), pawn("t", "top", 0, 0, 2)],
    tokens: [token("ch", "charge", "bottom", 6, 2)],
  });
  const before = structuredClone(state);
  const res = act(state, { kind: "tokenActivate", pawnId: "b", tokenId: "ch" }, config);
  assert.deepEqual(state, before);
  assert.notEqual(res.state, state);
});

// ── zones, rounds, scoring and kill bonuses ──────────────────────────────────

test("zones are 2x2 subgrids with configured values and clear ownership", () => {
  const config = cloneConfig();
  const state = createInitialState(config);

  assert.deepEqual(state.scores, { top: 0, bottom: 0 });
  assert.equal(state.round, 1);
  assert.equal(getZoneCount(config), 9);
  assert.equal(state.zoneBonuses.length, 9);
  assert.deepEqual(state.zoneBonuses, new Array(9).fill(0));
  assert.equal(state.zoneValueOffsets.length, 9);
  assert.deepEqual(state.zoneValueOffsets, new Array(9).fill(0));

  // Top row 0, middle row 2/3/2, bottom row 0.
  const expected = [
    [0, 0, 0],
    [2, 3, 2],
    [0, 0, 0],
  ];
  for (let zoneRow = 0; zoneRow < 3; zoneRow += 1) {
    for (let zoneCol = 0; zoneCol < 3; zoneCol += 1) {
      const zoneIndex = zoneRow * 3 + zoneCol;
      assert.equal(getZoneBaseValue(config, zoneRow, zoneCol), expected[zoneRow]![zoneCol]);
      assert.equal(getZoneValue(state, zoneIndex, config), expected[zoneRow]![zoneCol]);
    }
  }

  assert.deepEqual(getBoardZone(0, 0, config), { row: 0, col: 0 });
  assert.deepEqual(getBoardZone(1, 1, config), { row: 0, col: 0 });
  assert.deepEqual(getBoardZone(2, 2, config), { row: 1, col: 1 });
  assert.deepEqual(getBoardZone(3, 2, config), { row: 1, col: 1 });
  assert.deepEqual(getBoardZone(5, 5, config), { row: 2, col: 2 });
  assert.equal(getBoardZone(6, 0, config), null);
  assert.equal(getZoneIndexAt(2, 2, config), 4);
  assert.equal(getZoneIndexAt(5, 5, config), 8);
  assert.equal(getZoneIndexAt(-1, 0, config), -1);

  assert.deepEqual(getZoneChargeTotals(state, 4, config), { top: 0, bottom: 0 });
  assert.equal(getZoneController(state, 4, config), null, "Empty zones have no controller");
});

test("zone control uses summed pawn charges and is null on ties", () => {
  const { config, state } = scenario({
    pawns: [
      pawn("b1", "bottom", 2, 2, 3),
      pawn("b2", "bottom", 3, 3, 1),
      pawn("t1", "top", 3, 2, 2),
      pawn("t2", "top", 2, 3, 1),
      pawn("t-left", "top", 2, 0, 2),
      pawn("b-left", "bottom", 3, 1, 2),
    ],
  });

  // Center zone: bottom 4 charges vs top 3 charges.
  assert.deepEqual(getZoneChargeTotals(state, 4, config), { top: 3, bottom: 4 });
  assert.equal(getZoneController(state, 4, config), "bottom");
  // Middle-left zone: 2 vs 2 is a tie.
  assert.deepEqual(getZoneChargeTotals(state, 3, config), { top: 2, bottom: 2 });
  assert.equal(getZoneController(state, 3, config), null);
});

test("a full round scores dominant zones after both players have played", () => {
  const { config, state } = scenario({
    editConfig: (c) => {
      c.rules.manoeuvresPerTurn = 1;
    },
    moves: 1,
    pawns: [
      // Center zone: bottom dominates 3 vs 1 (worth 3).
      pawn("b-center", "bottom", 2, 2, 3),
      pawn("t-center", "top", 3, 3, 1),
      // Middle-left zone: 1 vs 1 tie (worth 2, nobody scores).
      pawn("b-left", "bottom", 2, 0, 1),
      pawn("t-left", "top", 3, 1, 1),
      // Middle-right zone: top dominates 2 vs 0 (worth 2).
      pawn("t-right", "top", 3, 4, 2),
      // Spare pawns to make a neutral move in the 0-value outer rows.
      pawn("b-spare", "bottom", 5, 5, 1),
      pawn("t-spare", "top", 0, 5, 1),
    ],
    tokens: [],
  });

  const first = act(
    state,
    { kind: "pawnMove", pawnId: "b-spare", to: { row: 5, col: 4 } },
    config,
  );
  // Bottom has played its turn; the round is not scored yet.
  assert.equal(first.state.currentPlayer, "top");
  assert.equal(first.state.round, 1);
  assert.deepEqual(first.state.scores, { top: 0, bottom: 0 });
  assert.deepEqual(first.state.zoneBonuses, new Array(9).fill(0));
  assert.deepEqual(first.state.zoneValueOffsets, new Array(9).fill(0));
  assert.equal(
    first.events.some((event) => event.type === "roundScored"),
    false,
  );

  const second = act(
    first.state,
    { kind: "pawnMove", pawnId: "t-spare", to: { row: 0, col: 4 } },
    config,
  );
  assert.deepEqual(second.state.scores, { top: 2, bottom: 3 });
  assert.equal(second.state.round, 2);
  assert.equal(second.state.currentPlayer, "bottom");
  assert.equal(second.state.manoeuvresLeft, 1);

  const roundEvent = second.events.find(
    (event): event is Extract<typeof event, { type: "roundScored" }> =>
      event.type === "roundScored",
  );
  assert.ok(roundEvent);
  assert.equal(roundEvent.round, 1);
  assert.deepEqual(roundEvent.scoresBefore, { top: 0, bottom: 0 });
  assert.deepEqual(roundEvent.scoresAfter, { top: 2, bottom: 3 });
  assert.equal(roundEvent.awards.length, 9);

  const byIndex = new Map(roundEvent.awards.map((award) => [award.zoneIndex, award]));
  assert.deepEqual(byIndex.get(4), {
    zoneIndex: 4,
    zoneRow: 1,
    zoneCol: 1,
    winner: "bottom",
    points: 3,
    topCharges: 1,
    bottomCharges: 3,
  });
  assert.deepEqual(byIndex.get(3), {
    zoneIndex: 3,
    zoneRow: 1,
    zoneCol: 0,
    winner: null,
    points: 2,
    topCharges: 1,
    bottomCharges: 1,
  });
  assert.deepEqual(byIndex.get(5), {
    zoneIndex: 5,
    zoneRow: 1,
    zoneCol: 2,
    winner: "top",
    points: 2,
    topCharges: 2,
    bottomCharges: 0,
  });
  assert.equal(byIndex.get(0)?.points, 0);

  // Scored zones lose 1 value, empty zones gain 1, occupied ties stay put.
  assert.deepEqual(second.state.zoneValueOffsets, [1, 1, 0, 0, -1, -1, 1, 1, 0]);
  assert.deepEqual(
    Array.from({ length: 9 }, (_, zoneIndex) => getZoneValue(second.state, zoneIndex, config)),
    [1, 1, 0, 2, 2, 1, 1, 1, 0],
  );
});

test("zone values keep shifting each round, never dropping below zero", () => {
  const { config, state } = scenario({
    editConfig: (c) => {
      c.boardSize = 4;
      c.zones.size = 2;
      c.zones.values = [
        [1, 0],
        [0, 0],
      ];
      c.rules.manoeuvresPerTurn = 1;
      c.zones.winScore = 100;
    },
    current: "bottom",
    moves: 1,
    pawns: [pawn("b", "bottom", 1, 1, 2), pawn("t", "top", 0, 0, 1)],
    tokens: [],
  });

  const roundOneBottom = act(
    state,
    { kind: "pawnMove", pawnId: "b", to: { row: 1, col: 0 } },
    config,
  );
  const roundOne = act(
    roundOneBottom.state,
    { kind: "pawnMove", pawnId: "t", to: { row: 0, col: 1 } },
    config,
  );
  assert.deepEqual(roundOne.state.scores, { top: 0, bottom: 1 });
  assert.deepEqual(roundOne.state.zoneValueOffsets, [-1, 1, 1, 1]);
  assert.deepEqual(
    Array.from({ length: 4 }, (_, zoneIndex) => getZoneValue(roundOne.state, zoneIndex, config)),
    [0, 1, 1, 1],
  );

  // Round two: zone 0 is still won by bottom but is worth 0, so it pays
  // nothing and does not decay below 0; the three empty zones grow again.
  const roundTwoBottom = act(
    roundOne.state,
    { kind: "pawnMove", pawnId: "b", to: { row: 1, col: 1 } },
    config,
  );
  const roundTwo = act(
    roundTwoBottom.state,
    { kind: "pawnMove", pawnId: "t", to: { row: 0, col: 0 } },
    config,
  );
  assert.deepEqual(roundTwo.state.scores, { top: 0, bottom: 1 });
  assert.deepEqual(roundTwo.state.zoneValueOffsets, [-1, 2, 2, 2]);
  assert.deepEqual(
    Array.from({ length: 4 }, (_, zoneIndex) => getZoneValue(roundTwo.state, zoneIndex, config)),
    [0, 2, 2, 2],
  );
});

test("a zero-charge pawn still occupies its zone and blocks empty-zone growth", () => {
  const { config, state } = scenario({
    editConfig: (c) => {
      c.boardSize = 4;
      c.zones.size = 2;
      c.zones.values = [
        [2, 0],
        [0, 0],
      ];
      c.rules.manoeuvresPerTurn = 1;
      c.zones.winScore = 100;
    },
    current: "bottom",
    moves: 1,
    pawns: [pawn("b-zero", "bottom", 1, 1, 0), pawn("t-other", "top", 3, 3, 1)],
    tokens: [],
  });

  assert.equal(getZonePawnCount(state, 0, config), 1);
  const bottomMove = act(
    state,
    { kind: "pawnMove", pawnId: "b-zero", to: { row: 1, col: 0 } },
    config,
  );
  const scored = act(
    bottomMove.state,
    { kind: "pawnMove", pawnId: "t-other", to: { row: 3, col: 2 } },
    config,
  );

  // Zone 0 is a 0-vs-0 tie but contains a pawn, so it stays at 2.
  assert.deepEqual(scored.state.zoneValueOffsets, [0, 1, 1, 0]);
  assert.equal(getZoneValue(scored.state, 0, config), 2);
});

test("kill bonuses persist per zone, raise the zone value, and cap at the configured limit", () => {
  const { config, state } = scenario({
    pawns: [
      pawn("atk", "bottom", 2, 2, 6),
      pawn("def", "top", 3, 2, 1),
      pawn("top-other", "top", 0, 0, 2),
    ],
    tokens: [token("atk-token", "attack", "bottom", 6, 2)],
  });
  const center = getZoneIndexAt(2, 2, config);
  assert.equal(center, 4);
  assert.equal(getZoneValue(state, center, config), 3);

  const res = act(
    state,
    { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token", targetPawnId: "def" },
    config,
  );
  assert.equal(res.state.zoneBonuses[center], 1);
  assert.equal(getZoneValue(res.state, center, config), 4);

  // A second kill in the same zone stacks, up to base + cap.
  const capped = structuredClone(res.state);
  capped.zoneBonuses[center] = config.zones.killBonusCap;
  capped.pawns.push(pawn("def-2", "top", 3, 3, 1));
  capped.currentPlayer = "bottom";
  capped.manoeuvresLeft = 2;
  const atkToken = capped.tokens.find((item) => item.id === "atk-token");
  assert.ok(atkToken);
  atkToken.consumed = false;
  const second = act(
    capped,
    { kind: "tokenActivate", pawnId: "atk", tokenId: "atk-token", targetPawnId: "def-2" },
    config,
  );
  assert.equal(second.state.zoneBonuses[center], config.zones.killBonusCap);
  assert.equal(
    getZoneValue(second.state, center, config),
    3 + config.zones.killBonusCap,
  );

  // Kill bonuses also raise a 0-value outer zone.
  const outer = scenario({
    pawns: [
      pawn("atk-outer", "bottom", 0, 0, 4),
      pawn("def-outer", "top", 0, 1, 1),
      pawn("bottom-other", "bottom", 5, 5, 2),
    ],
    tokens: [token("outer-token", "attack", "bottom", 6, 0)],
  });
  const outerZone = getZoneIndexAt(0, 0, outer.config);
  assert.equal(getZoneValue(outer.state, outerZone, outer.config), 0);
  const outerRes = act(
    outer.state,
    { kind: "tokenActivate", pawnId: "atk-outer", tokenId: "outer-token", targetPawnId: "def-outer" },
    outer.config,
  );
  assert.equal(outerRes.state.zoneBonuses[outerZone], 1);
  assert.equal(getZoneValue(outerRes.state, outerZone, outer.config), 1);
});

test("reaching the win score at end-of-round scoring wins or draws correctly", () => {
  function scoringScenario(topWinsCenter = true, bottomWinsRight = true) {
    return scenario({
      editConfig: (c) => {
        c.rules.manoeuvresPerTurn = 1;
      },
      current: "top",
      moves: 1,
      pawns: [
        ...(topWinsCenter ? [pawn("b-center", "bottom", 2, 2, 1), pawn("t-center", "top", 3, 3, 4)] : []),
        ...(bottomWinsRight ? [pawn("b-right", "bottom", 2, 4, 4), pawn("t-right", "top", 3, 5, 1)] : []),
        pawn("t-mover", "top", 0, 0, 1),
        pawn("b-spare", "bottom", 5, 0, 1),
      ],
      tokens: [],
    });
  }

  // Only top reaches 20 (18 + center 3 = 21).
  const single = scoringScenario();
  single.state.scores = { ...single.state.scores, ...{ top: 18, bottom: 0 } };
  const singleRes = act(
    single.state,
    { kind: "pawnMove", pawnId: "t-mover", to: { row: 0, col: 1 } },
    single.config,
  );
  assert.equal(singleRes.state.scores.top, 21);
  assert.equal(singleRes.state.scores.bottom, 2);
  assert.equal(singleRes.state.winner, "top");
  assert.ok(singleRes.events.some((event) => event.type === "gameOver" && event.winner === "top"));

  // Both reach 20: higher score wins (top 18+3=21 vs bottom 18+2=20).
  const higher = scoringScenario();
  higher.state.scores = { top: 18, bottom: 18 };
  const higherRes = act(
    higher.state,
    { kind: "pawnMove", pawnId: "t-mover", to: { row: 0, col: 1 } },
    higher.config,
  );
  assert.deepEqual(higherRes.state.scores, { top: 21, bottom: 20 });
  assert.equal(higherRes.state.winner, "top");

  // Both reach 20 with equal scores: draw (top 18+3=21 vs bottom 19+2=21).
  const tied = scoringScenario();
  tied.state.scores = { top: 18, bottom: 19 };
  const tiedRes = act(
    tied.state,
    { kind: "pawnMove", pawnId: "t-mover", to: { row: 0, col: 1 } },
    tied.config,
  );
  assert.deepEqual(tiedRes.state.scores, { top: 21, bottom: 21 });
  assert.equal(tiedRes.state.winner, "draw");
  assert.ok(tiedRes.events.some((event) => event.type === "draw"));
});
