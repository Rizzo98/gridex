import test from "node:test";
import assert from "node:assert/strict";

import { AI_CONFIG, CONFIG } from "../src/config.ts";
import {
  applyAction,
  cloneGameState,
  createInitialState,
  hasAnyLegalAction,
  type Manoeuvre,
} from "../src/engine.ts";
import {
  chooseComputerMove,
  evaluateState,
  generateLegalMoves,
  MATE_SCORE,
  sampleSoftmaxIndex,
  softmaxProbabilities,
} from "../src/ai.ts";
import type {
  ActionToken,
  GameConfig,
  GameState,
  Pawn,
  PlayerId,
  TokenType,
} from "../src/types.ts";

// ── helpers ──────────────────────────────────────────────────────────────────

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

function makeRng(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function moveKey(move: Manoeuvre): string {
  return JSON.stringify(move);
}

function mustSucceed(state: GameState, action: Manoeuvre, config: GameConfig) {
  const result = applyAction(state, action, config);
  if (!result.ok) {
    throw new Error(`Expected a legal action ${JSON.stringify(action)}: ${result.error}`);
  }
  return result;
}

// ── move generation ──────────────────────────────────────────────────────────

test("generateLegalMoves lists distinct, legal opening manoeuvres", () => {
  const state = createInitialState(CONFIG);
  const moves = generateLegalMoves(state, CONFIG);

  assert.ok(moves.length > 0);
  assert.equal(hasAnyLegalAction(state, "bottom", CONFIG), true);
  assert.equal(new Set(moves.map(moveKey)).size, moves.length, "moves should not repeat");
  for (const move of moves) {
    const result = applyAction(state, move, CONFIG);
    assert.equal(result.ok, true, `Rejected generated move ${JSON.stringify(move)}`);
  }
});

test("generated moves match legal actions throughout random playouts", () => {
  for (const seed of [17, 4242]) {
    const rng = makeRng(seed);
    let state = createInitialState(CONFIG);

    for (let ply = 0; ply < 100 && state.winner === null; ply += 1) {
      const moves = generateLegalMoves(state, CONFIG);
      const legal = hasAnyLegalAction(state, state.currentPlayer, CONFIG);
      assert.equal(moves.length > 0, legal, `seed ${seed}, ply ${ply}: legal=${legal}`);
      assert.ok(legal, `seed ${seed}, ply ${ply}: no legal action while the game is still running`);
      assert.equal(new Set(moves.map(moveKey)).size, moves.length);

      for (const move of moves) {
        const result = applyAction(state, move, CONFIG);
        assert.equal(result.ok, true, `seed ${seed}, ply ${ply}: ${JSON.stringify(move)}`);
      }

      const chosen = moves[Math.floor(rng() * moves.length)];
      assert.ok(chosen);
      state = mustSucceed(state, chosen, CONFIG).state;
      assert.equal(
        evaluateState(state, CONFIG, "top") + evaluateState(state, CONFIG, "bottom"),
        0,
        "evaluation must be zero-sum",
      );
    }
  }
});

test("generateLegalMoves lists each token inversion once and returns nothing after game over", () => {
  const state = createInitialState(CONFIG);
  state.tokens = [
    token("a-move", "attack", "bottom", 6, 1),
    token("b-charge", "charge", "bottom", 6, 2),
  ];
  state.pawns = [pawn("b-pawn", "bottom", 3, 3, 3), pawn("t-pawn", "top", 0, 0, 2)];
  state.currentPlayer = "bottom";
  state.manoeuvresLeft = 2;

  const swaps = generateLegalMoves(state, CONFIG).filter((move) => move.kind === "tokenSwap");
  assert.equal(swaps.length, 1);

  state.winner = "bottom";
  assert.deepEqual(generateLegalMoves(state, CONFIG), []);
});

// ── evaluation ───────────────────────────────────────────────────────────────

test("evaluateState is zero-sum and handles terminal positions", () => {
  const state = createInitialState(CONFIG);
  assert.equal(evaluateState(state, CONFIG, "top"), 0);
  assert.equal(evaluateState(state, CONFIG, "bottom"), 0);

  const topWins = cloneGameState(state);
  topWins.winner = "top";
  assert.equal(evaluateState(topWins, CONFIG, "top"), MATE_SCORE);
  assert.equal(evaluateState(topWins, CONFIG, "bottom"), -MATE_SCORE);

  const draw = cloneGameState(state);
  draw.winner = "draw";
  assert.equal(evaluateState(draw, CONFIG, "bottom"), 0);

  // Extra charges and a live Empower bonus favour the owning side.
  const stronger = cloneGameState(state);
  const bottomPawn = stronger.pawns.find((item) => item.owner === "bottom");
  assert.ok(bottomPawn);
  bottomPawn.charges += 2;
  assert.ok(evaluateState(stronger, CONFIG, "bottom") > 0);

  const empowered = cloneGameState(state);
  const before = evaluateState(empowered, CONFIG, "bottom");
  // Right action column, row 5: Bottom's starting pawns on row 5 are empowered.
  empowered.tokens.push(token("b-empower", "empower", "bottom", 5, 6));
  assert.ok(evaluateState(empowered, CONFIG, "bottom") > before);
});

// ── search ───────────────────────────────────────────────────────────────────

test("chooseComputerMove returns a legal move without mutating the state", () => {
  const state = createInitialState(CONFIG);
  const snapshot = structuredClone(state);
  const options = { maxDepth: 2, timeBudgetMs: 5000, temperature: 0 };

  const first = chooseComputerMove(state, CONFIG, options);
  assert.deepEqual(state, snapshot);
  assert.ok(first.move, "the opening position has legal moves");
  assert.equal(first.timedOut, false, "a depth-2 search should finish within 5 seconds");
  assert.ok(first.depth >= 1);
  assert.ok(first.nodes > 0);
  mustSucceed(state, first.move, CONFIG);

  const second = chooseComputerMove(state, CONFIG, options);
  assert.deepEqual(
    second.move,
    first.move,
    "with temperature 0 the search should be deterministic",
  );
});

test("softmax probabilities respect temperature", () => {
  const scores = [10, 0];
  assert.deepEqual(softmaxProbabilities(scores, 0), [1, 0]);
  assert.deepEqual(softmaxProbabilities(scores, -5), [1, 0]);

  const warm = softmaxProbabilities(scores, 5);
  const expectedFirst = 1 / (1 + Math.exp(-2));
  assert.ok(Math.abs((warm[0] ?? 0) - expectedFirst) < 1e-12);
  assert.ok(Math.abs((warm[0] ?? 0) + (warm[1] ?? 0) - 1) < 1e-12);

  const hot = softmaxProbabilities(scores, Number.POSITIVE_INFINITY);
  assert.ok(Math.abs((hot[0] ?? 0) - 0.5) < 1e-12);
  assert.ok(Math.abs((hot[1] ?? 0) - 0.5) < 1e-12);

  const tied = softmaxProbabilities([7, 7, 7], 50);
  for (const probability of tied) assert.ok(Math.abs(probability - 1 / 3) < 1e-12);
  assert.deepEqual(softmaxProbabilities([], 50), []);
});

test("sampleSoftmaxIndex draws according to softmax weights", () => {
  const scores = [10, 0];
  const temperature = 5;
  const firstProbability = 1 / (1 + Math.exp(-2));

  assert.equal(sampleSoftmaxIndex(scores, temperature, () => 0), 0);
  assert.equal(
    sampleSoftmaxIndex(scores, temperature, () => firstProbability - 1e-9),
    0,
  );
  assert.equal(
    sampleSoftmaxIndex(scores, temperature, () => firstProbability + 1e-9),
    1,
  );
  assert.equal(sampleSoftmaxIndex(scores, temperature, () => 0.999999), 1);
  // Temperature 0 always keeps the best move, even for the largest roll.
  assert.equal(sampleSoftmaxIndex(scores, 0, () => 0.999999), 0);

  const rng = makeRng(123);
  const draws = 20_000;
  let firstCount = 0;
  for (let draw = 0; draw < draws; draw += 1) {
    if (sampleSoftmaxIndex(scores, temperature, rng) === 0) firstCount += 1;
  }
  const frequency = firstCount / draws;
  assert.ok(
    Math.abs(frequency - firstProbability) < 0.01,
    `expected ~${firstProbability}, got ${frequency}`,
  );
});

test("chooseComputerMove samples from the root softmax with an injected rng", () => {
  const state = createInitialState(CONFIG);
  const base = { maxDepth: 1, timeBudgetMs: 5000 };
  const greedy = chooseComputerMove(state, CONFIG, { ...base, temperature: 0 });
  const first = chooseComputerMove(state, CONFIG, {
    ...base,
    temperature: Number.POSITIVE_INFINITY,
    rng: () => 0,
  });
  const last = chooseComputerMove(state, CONFIG, {
    ...base,
    temperature: Number.POSITIVE_INFINITY,
    rng: () => 0.999999999,
  });
  assert.ok(greedy.move);
  assert.ok(first.move);
  assert.ok(last.move);
  mustSucceed(state, first.move, CONFIG);
  mustSucceed(state, last.move, CONFIG);
  // A 0 roll with a uniform distribution picks the first scored root move,
  // which at depth 1 is also the greedy best move.
  assert.deepEqual(first.move, greedy.move);
  assert.notDeepEqual(last.move, first.move, "a late roll should pick a different move");
});

test("chooseComputerMove finds a mate in one", () => {
  const state = createInitialState(CONFIG);
  state.pawns = [
    pawn("top-attacker", "top", 2, 2, 4),
    pawn("bottom-last", "bottom", 3, 3, 1),
  ];
  state.tokens = [
    // Up action row, column 2: lines up with the top pawn in column 2.
    token("top-attack", "attack", "top", -1, 2),
  ];
  state.currentPlayer = "top";
  state.manoeuvresLeft = 2;
  const snapshot = structuredClone(state);

  const result = chooseComputerMove(state, CONFIG, {
    maxDepth: 3,
    timeBudgetMs: 2000,
    temperature: 0,
  });
  assert.deepEqual(state, snapshot);
  assert.ok(result.move);
  assert.equal(result.move.kind, "tokenActivate");
  if (result.move.kind === "tokenActivate") {
    assert.equal(result.move.pawnId, "top-attacker");
    assert.equal(result.move.tokenId, "top-attack");
    assert.equal(result.move.targetPawnId, "bottom-last");
  }
  assert.ok(result.score >= MATE_SCORE / 2, "the search should recognise the forced win");

  const applied = mustSucceed(state, result.move, CONFIG);
  assert.equal(applied.state.winner, "top");
});

test("chooseComputerMove still returns a legal fallback with no time budget", () => {
  const state = createInitialState(CONFIG);
  const result = chooseComputerMove(state, CONFIG, { maxDepth: 3, timeBudgetMs: 0 });
  assert.ok(result.move);
  mustSucceed(state, result.move, CONFIG);
});

test("chooseComputerMove returns null on a finished game and handles a no-move side", () => {
  const finished = createInitialState(CONFIG);
  finished.winner = "draw";
  assert.equal(chooseComputerMove(finished, CONFIG).move, null);

  // A full 2x2 board with no tokens leaves no legal move at all, even though
  // stepping is free: a hand-built state like this should not crash the search.
  const tiny = structuredClone(CONFIG);
  tiny.boardSize = 2;
  const stuck = createInitialState(tiny);
  stuck.pawns = [
    pawn("solo", "bottom", 1, 1, 1),
    pawn("rival-1", "top", 0, 0, 2),
    pawn("rival-2", "top", 0, 1, 2),
    pawn("rival-3", "top", 1, 0, 2),
  ];
  stuck.tokens = [];
  stuck.currentPlayer = "bottom";
  stuck.manoeuvresLeft = 2;
  assert.equal(chooseComputerMove(stuck, tiny, { maxDepth: 2, timeBudgetMs: 2000 }).move, null);
});

test("computer plays legal moves throughout a self-play game", () => {
  let state = createInitialState(CONFIG);
  let plies = 0;

  while (state.winner === null && plies < 60) {
    const result = chooseComputerMove(state, CONFIG, { maxDepth: 1, timeBudgetMs: 2000 });
    assert.ok(result.move, `no move at ply ${plies}`);
    state = mustSucceed(state, result.move, CONFIG).state;
    plies += 1;
  }

  assert.ok(plies > 0);
});

test("charge cap: maxed pawns cannot be charged, but other pawns still can", () => {
  const state = createInitialState(CONFIG);
  state.pawns = [
    pawn("b-max", "bottom", 3, 2, CONFIG.rules.maxPawnCharges),
    pawn("b-five", "bottom", 5, 2, CONFIG.rules.maxPawnCharges - 1),
    pawn("t-pawn", "top", 0, 0, 2),
  ];
  state.tokens = [
    // Bottom action row, column 2: in line with both bottom pawns in column 2.
    token("b-charge", "charge", "bottom", 6, 2),
    token("t-hand", "split", "top", null, null),
  ];
  state.currentPlayer = "bottom";
  state.manoeuvresLeft = 2;

  const moves = generateLegalMoves(state, CONFIG);
  const chargeMoves = moves.filter(
    (move) => move.kind === "tokenActivate" && move.tokenId === "b-charge",
  );
  assert.equal(chargeMoves.length, 1);
  const onlyCharge = chargeMoves[0];
  assert.ok(onlyCharge && onlyCharge.kind === "tokenActivate");
  assert.equal(onlyCharge.pawnId, "b-five");

  const result = chooseComputerMove(state, CONFIG, { maxDepth: 2, timeBudgetMs: 2000 });
  assert.ok(result.move);
  mustSucceed(state, result.move, CONFIG);
});

test("evaluateState values scoreboard points and zone control", () => {
  const zeroWeights = {
    ...AI_CONFIG.weights,
    charge: 0,
    pawn: 0,
    advancement: 0,
    centerColumn: 0,
    score: 0,
    zoneControl: 0,
    zoneCharge: 0,
    empowerPower: 0,
    tokenAligned: 0,
    tokenInHand: { charge: 0, attack: 0, split: 0, empower: 0 },
    tokenActive: { charge: 0, attack: 0, split: 0, empower: 0 },
    tokenConsumed: { charge: 0, attack: 0, split: 0, empower: 0 },
  };
  const base = createInitialState(CONFIG);
  base.tokens = [];
  base.pawns = [pawn("b", "bottom", 2, 2, 2), pawn("t", "top", 3, 3, 1)];

  const scoreWeights = { ...zeroWeights, score: 1 };
  const scored = cloneGameState(base);
  scored.scores.bottom = 5;
  assert.equal(evaluateState(scored, CONFIG, "bottom", scoreWeights), 5);
  assert.equal(evaluateState(scored, CONFIG, "top", scoreWeights), -5);

  const zoneWeights = { ...zeroWeights, zoneControl: 100 };
  // Bottom leads the centre zone (2 charges vs 1, worth 3).
  assert.equal(evaluateState(base, CONFIG, "bottom", zoneWeights), 300);
  assert.equal(evaluateState(base, CONFIG, "top", zoneWeights), -300);

  const tied = cloneGameState(base);
  const topPawn = tied.pawns.find((item) => item.owner === "top");
  assert.ok(topPawn);
  topPawn.charges = 2;
  assert.equal(evaluateState(tied, CONFIG, "bottom", zoneWeights), 0);
});
