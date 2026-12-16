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
    "movement",
    "movement",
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
    "movement",
    "movement",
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
    movement: {
      name: "Movement",
      passive: false,
      description:
        "Activate with a pawn in line with the token. That pawn moves along the board line it shares with the token, paying no charge, but stops before the first pawn in each direction. The token is consumed.",
    },
    charge: {
      name: "Charge",
      passive: false,
      description:
        "Activate with a pawn in line with the token. That pawn gains 2 charges. The token is consumed.",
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
    pawnMoveChargeCost: 1,
    // The brief does not say a pawn dies when it pays its last charge to walk.
    // Default: a pawn needs at least 2 charges to make a regular step.
    // Flip to true to let it spend its final charge, move, and be removed.
    allowLastChargeMove: false,
    chargeTokenGain: 2,
    empowerBonus: 2,
    splitMinCharges: 2,
    // A token's effect follows the board line it lines up with:
    //   ACTION_ROW token    -> pawn's column
    //   ACTION_COLUMN token -> pawn's row
    // (Movement moves along that line; Split spawns the new pawn along it.)
    // "action-cell" is kept as an alternate rule that reverses the two axes.
    movementTokenAxis: "aligned",
    splitTokenAxis: "aligned",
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
    toastMs: 2000,
    combatToastMs: 3400,
    historyLimit: 40,
    maxBoardPx: 460,
  },
};

export function otherPlayer(player: PlayerId): PlayerId {
  return player === "top" ? "bottom" : "top";
}
