import type { EvalWeights } from "./ai.ts";
import type { GameConfig, PlayerId, TokenType } from "./types.ts";

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  WarGame prototype — tunable configuration
 * ─────────────────────────────────────────────────────────────────────────────
 *  Everything that is meant to be tweaked while playtesting lives here:
 *  colours, the two players' starting pieces and hands, token behaviour values,
 *  rule switches and UI timing. After editing, run `npm run build`.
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
  hand: [
    "charge",
    "attack",
    "split",
    "empower",
  ] as TokenType[],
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
  hand: [
    "charge",
    "attack",
    "split",
    "empower",
  ] as TokenType[],
};

export const CONFIG: GameConfig = {
  startingPlayer: "bottom", // set to "top" to let the top player open the game
  boardSize: 6,

  players: {
    top: TOP_PLAYER,
    bottom: BOTTOM_PLAYER,
  } satisfies Record<PlayerId, unknown>,

  tokens: {
    charge: {
      name: "Charge",
      passive: false,
      description:
        "Activate with a pawn in line with the token. That pawn gains 2 charges, up to the 6-charge maximum; a pawn already at 6 charges cannot be charged. The token is consumed.",
    },
    empower: {
      name: "Empower",
      passive: true,
      description:
        "Passive. Own pawns in line with the token on its shared board line show a highlighted charge number and add 2 power whenever they fight. Never consumed.",
    },
    attack: {
      name: "Attack",
      passive: false,
      description:
        "Activate with a pawn in line with the token. That pawn attacks an adjacent enemy pawn and both pawns deal damage equal to their own power to the rival pawn. The token is consumed.",
    },
    split: {
      name: "Split",
      passive: false,
      description:
        "Activate with a pawn in line with the token. The pawn splits into two along the board line it shares with the token; the original keeps the larger half. The token is consumed.",
    },
  },

  rules: {
    manoeuvresPerTurn: 2,
    chargeTokenGain: 2,
    // Hard d6 cap on a pawn's own charges. Charge gains clamp to it and a
    // maxed pawn cannot activate a Charge token. Empower still adds +2 power
    // in combat, so a maxed empowered pawn fights with power 8.
    maxPawnCharges: 6,
    empowerBonus: 2,
    splitMinCharges: 2,
    // A split token spawns the new pawn along the board line it lines up with:
    //   ACTION_ROW token    -> pawn's column
    //   ACTION_COLUMN token -> pawn's row
    // "action-cell" is kept as an alternate rule that reverses the two axes.
    splitTokenAxis: "aligned",
  },

  zones: {
    // Zones are 2x2 subgrids of the 6x6 board, laid out 3x3.
    size: 2,
    // Base points per zone, row-major: values[zoneRow][zoneCol].
    // Top and bottom rows are 0 by default; raise them to 1 to make all
    // nine zones worth points.
    values: [
      [0, 0, 0],
      [2, 3, 2],
      [0, 0, 0],
    ],
    // Each pawn destroyed in combat adds +1 to its zone, up to this cap
    // above the zone's base value. The bonus lasts the whole game. Zone
    // values also change at end of round: -1 when the zone scores points,
    // +1 when the zone has no pawns, unchanged on an occupied tie.
    killBonusCap: 5,
    // First player to reach this score at end-of-round scoring wins.
    winScore: 20,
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
    empoweredCharge: "#a6ffdf",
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
    maxBoardPx: 460,
    scoringStartDelayMs: 260,
    scoringZoneDelayMs: 80,
    scoringCircleDelayMs: 150,
    scoringZoneHoldMs: 280,
    scoringValueChangeMs: 460,
    scoringFinishDelayMs: 380,
    killBonusPopMs: 620,
  },
};

export function otherPlayer(player: PlayerId): PlayerId {
  return player === "top" ? "bottom" : "top";
}

// ── Computer opponent (single-player mode) ───────────────────────────────────

/**
 * Minimax search limits and position-evaluation weights for the computer.
 * Weights are in "charge points" (one pawn charge = 100). The positional and
 * token weights are inherited from the previous training run
 * (2026-12-18T11-36-42-121Z-1396, trained before zones existed) with the
 * retired movement-token entries removed; the score and zone weights are
 * hand-picked starting values. Retrain with the current ruleset and at least
 * one full round of search depth (4 manoeuvres) for weights tuned to zones.
 * The search limits and sampling temperature remain hand-picked for normal play.
 */
export const AI_CONFIG: {
  label: string;
  /** Maximum search depth in manoeuvres (plies); one full round is 4 plies. */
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
  maxDepth: 6,
  timeBudgetMs: 900,
  moveDelayMs: 550,
  temperature: 0,
  weights: {
	  "charge": 127.2888777747878,
	  "pawn": 367.21781352940616,
	  "advancement": 12.385061662722013,
	  "centerColumn": 3.296382961933229,
	  "score": 493.8598210204262,
	  "zoneControl": 186.87487808946534,
	  "zoneCharge": 25,
	  "empowerPower": 29.265046464986497,
	  "tokenInHand": {
	    "charge": 9.51713797248536,
	    "attack": 119.07880006796232,
	    "split": 46.99622243370254,
	    "empower": 24.743805490509654
	  },
	  "tokenActive": {
	    "charge": 88.43386904582574,
	    "attack": 35.31939852273535,
	    "split": 120.31600380327085,
	    "empower": 9.418040809444182
	  },
	  "tokenConsumed": {
	    "charge": 37.01369370588679,
	    "attack": 1.4156792328113124,
	    "split": 17.913897462978365,
	    "empower": 2.53846083272104
	  },
	  "tokenAligned": 1.009102862964903
	},
};
