import type { EvalWeights } from "./ai.ts";
import type { GameConfig, PlayerId } from "./types.ts";

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  WarGame prototype — tunable configuration
 * ─────────────────────────────────────────────────────────────────────────────
 *  Everything that is meant to be tweaked while playtesting lives here:
 *  colours, the two players' starting pieces, action-point rules, zone values,
 *  combat caps and UI timing. After editing, run `npm run build`.
 */

// ── Player colours ───────────────────────────────────────────────────────────
export const TOP_COLOR = "#4f6ef7";
export const BOTTOM_COLOR = "#f05a36";
export const TOP_ACTION_COLOR = "#cbd7ff";
export const BOTTOM_ACTION_COLOR = "#ffd2c3";

const TOP_PLAYER = {
  label: "Top",
  color: TOP_COLOR,
  strongColor: "#3550d8",
  deepColor: "#22359e",
  lightColor: "#98abff",
  actionColor: TOP_ACTION_COLOR,
  actionInk: "#1d2f8a",
  pawns: [
    { row: 0, col: 1, charges: 2 },
    { row: 0, col: 2, charges: 2 },
    { row: 0, col: 3, charges: 2 },
    { row: 0, col: 4, charges: 2 },
  ],
};

const BOTTOM_PLAYER = {
  label: "Bottom",
  color: BOTTOM_COLOR,
  strongColor: "#cc3c19",
  deepColor: "#8f260f",
  lightColor: "#ffa082",
  actionColor: BOTTOM_ACTION_COLOR,
  actionInk: "#7a230d",
  pawns: [
    { row: 5, col: 1, charges: 2 },
    { row: 5, col: 2, charges: 2 },
    { row: 5, col: 3, charges: 2 },
    { row: 5, col: 4, charges: 2 },
  ],
};

export const CONFIG: GameConfig = {
  startingPlayer: "bottom", // set to "top" to let the top player open the game
  boardSize: 6,

  players: {
    top: TOP_PLAYER,
    bottom: BOTTOM_PLAYER,
  } satisfies Record<PlayerId, unknown>,

  rules: {
    // ── Turn structure ──────────────────────────────────────────────────────
    movesPerTurn: 1, // free queen-like pawn move
    shiftsPerTurn: 1, // free one-cell AP stack shift
    actionsPerTurn: 1, // one paid Charge, Attack or Split
    // ── Action points ───────────────────────────────────────────────────────
    // New AP spawned at the start of the owner's turn, split as evenly as
    // possible across the row and column tracks (row gets any odd extra).
    apSpawnPerTurn: 2,
    // Hard cap on one track cell; shifts that would exceed it are illegal.
    apStackCap: 3,
    // AP cost / minimum spend per action. Charge and Attack spend N >= cost;
    // Split has a fixed cost.
    actionCosts: {
      charge: 1,
      attack: 1,
      split: 2,
    },
    // Charge: each AP spent adds this many charges (still capped below).
    chargeGainPerAp: 1,
    // Attack: the attacker adds this much power per AP spent beyond the first.
    // With 1 the bonus is +(N - 1) power; with 2 it is +2 * (N - 1).
    attackBonusPerAp: 1,
    // Hard d6 cap on a pawn's own charges. Charge gains clamp to it.
    maxPawnCharges: 6,
    splitMinCharges: 2,
  },

  zones: {
    // Zones are 2x2 subgrids of the 6x6 board, laid out 3x3.
    size: 2,
    // Base points per zone, row-major: values[zoneRow][zoneCol].
    // Top and bottom rows are 0 by default; raise them to 1 to make all
    // nine zones worth points.
    values: [
      [0, 0, 0],
      [1, 2, 1],
      [0, 0, 0],
    ],
    // Each pawn destroyed in combat adds +1 to its zone, up to this cap
    // above the zone's base value. The bonus lasts the whole game. Zone
    // values also change at end of round: -1 when the zone paid out points
    // during the round, +1 when it paid nothing and has no pawns, otherwise
    // unchanged.
    killBonusCap: 5,
    // First player to reach this score from start-of-turn scoring wins.
    winScore: 30,
  },

  theme: {
    background: "#0a101c",
    onColor: "#ffffff",
    surface: "#131c2e",
    surfaceRaised: "#1a253b",
    border: "rgba(255, 255, 255, 0.11)",
    text: "#f6f7fb",
    textMuted: "#9ba8c1",
    textFaint: "#6f7c95",
    cell: "#d9d5cb",
    cellInk: "#1c2434",
    highlight: "#ffd84d",
    highlightInk: "#241c04",
    changedCharge: "#fff07c",
    danger: "#ff7a7a",
    overlay: "rgba(4, 8, 16, 0.78)",
    shadow: "rgba(0, 0, 0, 0.45)",
  },

  ui: {
    turnBannerMs: 1350,
    computerMoveHighlightMs: 1200,
    toastMs: 2000,
    combatToastMs: 3400,
    historyLimit: 40,
    maxBoardPx: 520,
    scoringStartDelayMs: 260,
    scoringZoneDelayMs: 80,
    scoringCircleDelayMs: 150,
    scoringZoneHoldMs: 280,
    scoringValueChangeMs: 460,
    scoringFinishDelayMs: 380,
    killBonusPopMs: 620,
    apShiftSlideMs: 360,
    apExpireFadeMs: 420,
    apSpawnPopMs: 380,
  },
};

export function otherPlayer(player: PlayerId): PlayerId {
  return player === "top" ? "bottom" : "top";
}

// ── Computer opponent (single-player mode) ───────────────────────────────────

/**
 * Minimax search limits and position-evaluation weights for the computer.
 * Weights are in "charge points" (one pawn charge = 100). The positional
 * weights are inherited from the previous training run
 * (2026-12-18T11-36-42-121Z-1396) with the retired token entries removed; the
 * AP, score and zone weights are hand-picked starting values. Retrain with the
 * current ruleset using the genetic-training lab for tuned weights. Search
 * limits and sampling temperature remain hand-picked for normal play.
 */
export const AI_CONFIG: {
  label: string;
  /** Maximum search depth in plies (individual moves); one full round is more. */
  maxDepth: number;
  /** Soft thinking-time budget per move in milliseconds. */
  timeBudgetMs: number;
  /** Pause before the computer starts thinking, so the turn change is visible. */
  moveDelayMs: number;
  /**
   * Softmax temperature for root move selection, in evaluation points (one
   * pawn charge = 100). 0 always picks the best move, higher values make the
   * computer more random, and Infinity picks uniformly among legal moves.
   * The default is 0 (always pick the best move).
   */
  temperature: number;
  /** Static evaluation weights; fields are documented in src/ai.ts. */
  weights: EvalWeights;
} = {
  label: "Computer",
  maxDepth: 4,
  timeBudgetMs: 5000,
  moveDelayMs: 550,
  temperature: 100,
  weights: {
	  "charge": 216.17232028699246,
	  "pawn": 137.22253068890183,
	  "advancement": 10.448246675025162,
	  "centerColumn": 6.26751175862886,
	  "score": 40.01166168015663,
	  "zoneControl": 188.1735342658865,
	  "zoneCharge": 37.06126470503709,
	  "ap": 93.50117185019212
	}
};
