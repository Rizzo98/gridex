import { chooseComputerMove } from "./ai.ts";
import { AI_CONFIG, CONFIG, otherPlayer } from "./config.ts";
import {
  applyAction,
  coordKey,
  createInitialState,
  findPawn,
  findToken,
  getActivationTargets,
  getActionZone,
  getAlignedLineAxis,
  getAlignedTokensForPawn,
  getBoardZone,
  getChargeGain,
  getEmpowerBonus,
  getPawnAt,
  getPlacementCells,
  getRegularMoveTargets,
  getSwapTargets,
  getTokenAt,
  getTokenStepTargets,
  getTokenZone,
  getZoneController,
  getZoneCount,
  getZoneCoords,
  getZoneValue,
  getZoneKind,
  getZoneOwner,
  type ApplyResult,
  type CombatReport,
  type CombatantReport,
  type GameEvent,
  type Manoeuvre,
} from "./engine.ts";
import { ICONS, TOKEN_ICONS } from "./icons.ts";
import {
  createHostLink,
  isAbortError,
  joinMatch,
  type GuestEvents,
  type GuestLink,
  type HostEvents,
  type HostLink,
} from "./net.ts";
import {
  PROTOCOL_VERSION,
  buildInviteUrl,
  matchCodeFromInput,
  normalizeMatchCode,
  MATCH_CODE_LENGTH,
  type ClientGameMessage,
  type HostGameMessage,
  type MatchEffect,
  type StateMessage,
  type WelcomeMessage,
} from "./protocol.ts";
import { applyTheme } from "./theme.ts";
import type {
  ActionToken,
  ActionZone,
  Axis,
  Coord,
  GameState,
  Pawn,
  PlayerId,
  Winner,
  ZoneAward,
} from "./types.ts";

// ─────────────────────────────────────────────────────────────────────────────
//  DOM references
// ─────────────────────────────────────────────────────────────────────────────

function requireElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing required element: ${selector}`);
  return element;
}

const app = requireElement<HTMLDivElement>("#app");
const undoBtn = requireElement<HTMLButtonElement>("#undoBtn");
const resetBtn = requireElement<HTMLButtonElement>("#resetBtn");
const turnChip = requireElement<HTMLDivElement>("#turnChip");
const turnLabel = requireElement<HTMLSpanElement>("#turnLabel");
const topScoreChip = requireElement<HTMLDivElement>("#topScoreChip");
const bottomScoreChip = requireElement<HTMLDivElement>("#bottomScoreChip");
const topScoreLabel = requireElement<HTMLSpanElement>("#topScoreLabel");
const bottomScoreLabel = requireElement<HTMLSpanElement>("#bottomScoreLabel");
const topScoreValue = requireElement<HTMLSpanElement>("#topScore");
const bottomScoreValue = requireElement<HTMLSpanElement>("#bottomScore");
const roundChip = requireElement<HTMLDivElement>("#roundChip");
const roundValue = requireElement<HTMLSpanElement>("#roundValue");
const movesChip = requireElement<HTMLDivElement>("#movesChip");
const movesCount = requireElement<HTMLSpanElement>("#movesCount");
const movesPips = requireElement<HTMLSpanElement>("#movesPips");
const hintText = requireElement<HTMLParagraphElement>("#hintText");
const cancelBtn = requireElement<HTMLButtonElement>("#cancelBtn");
const topHandSection = requireElement<HTMLElement>("#topHandSection");
const topHand = requireElement<HTMLDivElement>("#topHand");
const topHandLabel = requireElement<HTMLSpanElement>("#topHandLabel");
const bottomHandSection = requireElement<HTMLElement>("#bottomHandSection");
const bottomHand = requireElement<HTMLDivElement>("#bottomHand");
const bottomHandLabel = requireElement<HTMLSpanElement>("#bottomHandLabel");
const boardSlot = requireElement<HTMLElement>("#boardSlot");
const board = requireElement<HTMLDivElement>("#board");
const turnBanner = requireElement<HTMLDivElement>("#turnBanner");
const turnBannerTitle = requireElement<HTMLElement>("#turnBannerTitle");
const turnBannerSub = requireElement<HTMLSpanElement>("#turnBannerSub");
const toastHost = requireElement<HTMLDivElement>("#toastHost");
const popoverLayer = requireElement<HTMLDivElement>("#popoverLayer");
const popoverScrim = requireElement<HTMLDivElement>("#popoverScrim");
const popover = requireElement<HTMLDivElement>("#popover");
const popoverContent = requireElement<HTMLDivElement>("#popoverContent");
const modalLayer = requireElement<HTMLDivElement>("#modalLayer");
const modal = requireElement<HTMLDivElement>("#modal");
const onlineBar = requireElement<HTMLDivElement>("#onlineBar");
const onlineLabel = requireElement<HTMLSpanElement>("#onlineLabel");
const leaveMatchBtn = requireElement<HTMLButtonElement>("#leaveMatchBtn");

// ─────────────────────────────────────────────────────────────────────────────
//  UI state
// ─────────────────────────────────────────────────────────────────────────────

type Mode =
  | { kind: "pawnStep"; pawnId: string }
  | { kind: "tokenSplit"; pawnId: string; tokenId: string }
  | { kind: "tokenAttack"; pawnId: string; tokenId: string }
  | { kind: "tokenPlace"; tokenId: string }
  | { kind: "tokenStep"; tokenId: string }
  | { kind: "tokenSwap"; tokenId: string };

type SuccessfulActionResult = Extract<ApplyResult, { ok: true }>;
type MenuTone = "active" | "consumed" | "passive";

interface ModeView {
  targetCells: Set<string>;
  targetPawnIds: Set<string>;
  targetTokenIds: Set<string>;
  sourceCellKey: string | null;
  handTokenId: string | null;
  hint: string;
}

interface MenuOption {
  icon: string;
  label: string;
  detail: string;
  owner: PlayerId;
  disabled?: boolean;
  onSelect: () => void;
}

interface MenuContent {
  title: string;
  meta: string;
  metaTone?: MenuTone;
  owner: PlayerId;
  /** Optional informational strip (used for Empower) shown above the actions. */
  note?: string;
  items: MenuOption[];
}

type OnlineContext =
  | { kind: "online"; role: "host"; code: string; link: HostLink; side: PlayerId }
  | { kind: "online"; role: "guest"; code: string; link: GuestLink; side: PlayerId };

type SoloContext = { kind: "solo"; humanSide: PlayerId; computerSide: PlayerId };

type PlayContext = { kind: "home" } | { kind: "local" } | SoloContext | OnlineContext;

interface PendingAttempt {
  token: number;
  controller: AbortController;
}

interface ComputerMoveSlide {
  pieceId: string;
  kind: "pawn" | "token";
  fromKey: string;
}

/** Visual trace of the computer's latest manoeuvre, shown briefly after it lands. */
interface ComputerMoveHighlight {
  /** Cells the acting piece left (drawn with a dashed outline). */
  fromCells: Set<string>;
  /** Destination, target or affected cells (drawn with a bright ring). */
  toCells: Set<string>;
  slides: ComputerMoveSlide[];
  description: string;
}

const HOST_SIDE: PlayerId = "bottom";
const GUEST_SIDE: PlayerId = "top";
const SOLO_HUMAN_SIDE: PlayerId = "bottom";

let game: GameState = createInitialState(CONFIG);
let mode: Mode | null = null;
let history: GameState[] = [];
let popoverOpen = false;
let modalOpen = false;
let modalDismissible = false;
let bannerTimer: number | undefined;
let toastTimer: number | undefined;
let fitFrame = 0;

/** Where the current screen belongs: the menu, local pass-and-play, single-player, or an online match. */
let playContext: PlayContext = { kind: "home" };
/** Set while the guest is waiting for the host to confirm a move, undo or reset. */
let waitingForHost = false;
/** The guest's copy of "can undo"; the host keeps the real history. */
let onlineCanUndo = false;
/** A lobby waiting for a guest to arrive. */
let pendingHost: HostLink | null = null;
/** An in-flight "create match" or "join match" attempt. */
let pendingAttempt: PendingAttempt | null = null;
let attemptCounter = 0;
/** Pending delayed start of the computer's move in single-player mode. */
let computerTimer: number | undefined;
/** Bumped whenever a pending computer move must be ignored. */
let computerToken = 0;
/** True from scheduling the computer's move until it has been applied. */
let computerThinking = false;
/** The computer manoeuvre currently highlighted on the board, if any. */
let lastComputerMove: ComputerMoveHighlight | null = null;
/** Pending timer that clears the computer-move highlight and re-renders. */
let lastComputerMoveTimer: number | undefined;

/** Scores shown in the HUD; may lag behind game.scores during round scoring. */
let displayScores: Record<PlayerId, number> = { top: 0, bottom: 0 };
/** Round number shown in the HUD; held on the scored round during the animation. */
let displayRound = 1;
/** True while the end-of-round scoring animation is running and input is blocked. */
let scoringActive = false;
let scoringTimer: number | undefined;
let scoringToken = 0;
/** Zones whose value grew from the latest kill bonus (zoneIndex -> previous circle count). */
let zoneBonusPops = new Map<number, number>();
let zoneBonusPopTimer: number | undefined;
/** Zone badge values held during the end-of-round animation; null shows live state. */
let displayZoneValues: number[] | null = null;

// ─────────────────────────────────────────────────────────────────────────────
//  Small helpers
// ─────────────────────────────────────────────────────────────────────────────

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? singular : plural;
}

function articleFor(word: string): string {
  return /^[aeiou]/i.test(word) ? "an" : "a";
}

function playerLabel(player: PlayerId): string {
  return CONFIG.players[player].label;
}

function isHost(): boolean {
  return playContext.kind === "online" && playContext.role === "host";
}

function isGuest(): boolean {
  return playContext.kind === "online" && playContext.role === "guest";
}

/** History is local on the host (and in pass-and-play); the guest gets a flag from the host. */
function hasUndoAvailable(): boolean {
  return isGuest() ? onlineCanUndo : history.length > 0;
}

function guestIsWaiting(): boolean {
  return isGuest() && waitingForHost;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function lineName(axis: Axis, lineNumber: number): string {
  return `${axis === "row" ? "row" : "column"} ${lineNumber}`;
}

function zoneName(zone: ActionZone): string {
  switch (zone) {
    case "up":
      return "Top action row";
    case "left":
      return "Top action column";
    case "bottom":
      return "Bottom action row";
    case "right":
      return "Bottom action column";
  }
}

function tokenCoord(token: ActionToken): Coord | null {
  if (token.location !== "board" || token.row === null || token.col === null) return null;
  return { row: token.row, col: token.col };
}

function tokenLineNumber(pawn: Pawn, axis: Axis): number {
  return axis === "row" ? pawn.row : pawn.col;
}

function tokenZoneOrder(token: ActionToken): number {
  const zone = getTokenZone(token, CONFIG);
  if (!zone) return 2;
  return getZoneKind(zone) === "row" ? 0 : 1;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Targeting / instruction state
// ─────────────────────────────────────────────────────────────────────────────

function emptyModeView(hint: string): ModeView {
  return {
    targetCells: new Set<string>(),
    targetPawnIds: new Set<string>(),
    targetTokenIds: new Set<string>(),
    sourceCellKey: null,
    handTokenId: null,
    hint,
  };
}

function buildModeView(activeMode: Mode): ModeView {
  if (activeMode.kind === "pawnStep") {
    const pawn = findPawn(game, activeMode.pawnId);
    if (!pawn) return emptyModeView("Choose a highlighted cell.");
    return {
      targetCells: new Set(getRegularMoveTargets(game, pawn.id, CONFIG).map(coordKey)),
      targetPawnIds: new Set<string>(),
      targetTokenIds: new Set<string>(),
      sourceCellKey: coordKey(pawn),
      handTokenId: null,
      hint: "Move: choose a highlighted cell along a row, column or diagonal.",
    };
  }

  if (activeMode.kind === "tokenPlace") {
    const token = findToken(game, activeMode.tokenId);
    const tokenName = token ? CONFIG.tokens[token.type].name : "token";
    return {
      targetCells: new Set(getPlacementCells(game, activeMode.tokenId, CONFIG).map(coordKey)),
      targetPawnIds: new Set<string>(),
      targetTokenIds: new Set<string>(),
      sourceCellKey: null,
      handTokenId: activeMode.tokenId,
      hint: `Place ${tokenName}: tap a highlighted action cell.`,
    };
  }

  if (activeMode.kind === "tokenStep") {
    const token = findToken(game, activeMode.tokenId);
    if (!token) return emptyModeView("Choose a highlighted action cell.");
    const name = CONFIG.tokens[token.type].name;
    const coords = tokenCoord(token);
    return {
      targetCells: new Set(getTokenStepTargets(game, token.id, CONFIG).map(coordKey)),
      targetPawnIds: new Set<string>(),
      targetTokenIds: new Set<string>(),
      sourceCellKey: coords ? coordKey(coords) : null,
      handTokenId: null,
      hint: `Move ${name}: tap a highlighted action cell.`,
    };
  }

  if (activeMode.kind === "tokenSwap") {
    const token = findToken(game, activeMode.tokenId);
    if (!token) return emptyModeView("Choose another of your tokens.");
    const name = CONFIG.tokens[token.type].name;
    const coords = tokenCoord(token);
    const targetTokenIds = new Set(getSwapTargets(game, token.id));
    const targetCells = new Set<string>();
    for (const id of targetTokenIds) {
      const partner = findToken(game, id);
      const partnerCoords = partner ? tokenCoord(partner) : null;
      if (partnerCoords) targetCells.add(coordKey(partnerCoords));
    }
    return {
      targetCells,
      targetPawnIds: new Set<string>(),
      targetTokenIds,
      sourceCellKey: coords ? coordKey(coords) : null,
      handTokenId: null,
      hint: `Invert ${name}: tap another of your tokens.`,
    };
  }

  // The remaining modes all begin with a pawn and refer to a placed token.
  const pawn = findPawn(game, activeMode.pawnId);
  if (!pawn) return emptyModeView("Choose a highlighted target.");
  const preview = getActivationTargets(game, pawn.id, activeMode.tokenId, CONFIG);
  if (!preview) return emptyModeView("Choose a highlighted target.");

  if (activeMode.kind === "tokenAttack") {
    const targetPawnIds = new Set(preview.targetPawnIds);
    const targetCells = new Set<string>();
    for (const id of targetPawnIds) {
      const target = findPawn(game, id);
      if (target) targetCells.add(coordKey(target));
    }
    return {
      targetCells,
      targetPawnIds,
      targetTokenIds: new Set<string>(),
      sourceCellKey: coordKey(pawn),
      handTokenId: null,
      hint: "Attack: tap a highlighted enemy pawn.",
    };
  }

  const line = preview.axis
    ? lineName(preview.axis, tokenLineNumber(pawn, preview.axis))
    : "the token's line";
  return {
    targetCells: new Set(preview.cells.map(coordKey)),
    targetPawnIds: new Set<string>(),
    targetTokenIds: new Set<string>(),
    sourceCellKey: coordKey(pawn),
    handTokenId: null,
    hint: `Split: choose a highlighted adjacent cell in ${line}.`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Rendering
// ─────────────────────────────────────────────────────────────────────────────

function cellAriaLabel(
  coord: Coord,
  kind: "board" | "action",
  zone: ActionZone | null,
  pawn: Pawn | undefined,
  token: ActionToken | undefined,
): string {
  let position: string;
  if (kind === "board") {
    position = `Board cell, row ${coord.row}, column ${coord.col}`;
  } else if (zone) {
    const slot = zone === "up" || zone === "bottom" ? coord.col + 1 : coord.row + 1;
    position = `${zoneName(zone)}, slot ${slot}`;
  } else {
    position = "Action cell";
  }

  if (pawn) {
    const empowerBonus = getEmpowerBonus(game, pawn, CONFIG);
    const empowerNote =
      empowerBonus > 0 ? ` Empowered: +${empowerBonus} power in combat.` : "";
    return `${position}: ${playerLabel(pawn.owner)} pawn with ${pawn.charges} ${pluralize(pawn.charges, "charge")}.${empowerNote}`;
  }
  if (token) {
    const definition = CONFIG.tokens[token.type];
    const face = token.consumed ? "consumed" : definition.passive ? "passive" : "active";
    return `${position}: ${playerLabel(token.owner)} ${definition.name} token, ${face}.`;
  }
  return `${position}, empty.`;
}

function makePawnElement(pawn: Pawn): HTMLSpanElement {
  const pawnEl = make("span", `pawn player-${pawn.owner}`);
  pawnEl.dataset.pieceId = pawn.id;
  if (game.changedPawnIds.includes(pawn.id)) pawnEl.classList.add("is-changed");
  const empowerBonus = getEmpowerBonus(game, pawn, CONFIG);
  if (empowerBonus > 0) pawnEl.classList.add("is-empowered");
  if (pawn.charges >= 10) pawnEl.classList.add("has-wide-number");
  pawnEl.setAttribute("aria-hidden", "true");
  pawnEl.appendChild(make("span", "pawn-charge", String(pawn.charges)));
  return pawnEl;
}

function makeTokenElement(token: ActionToken): HTMLSpanElement {
  const definition = CONFIG.tokens[token.type];
  const tokenEl = make("span", `action-token player-${token.owner}`);
  tokenEl.dataset.pieceId = token.id;
  if (token.consumed) tokenEl.classList.add("is-consumed");
  else if (definition.passive) tokenEl.classList.add("is-passive");
  tokenEl.setAttribute("aria-hidden", "true");
  tokenEl.innerHTML = TOKEN_ICONS[token.type];
  return tokenEl;
}

function makeZoneOverlay(zoneIndex: number): HTMLElement {
  const coords = getZoneCoords(zoneIndex, CONFIG);
  const overlay = make("div", "zone-overlay");
  overlay.dataset.zoneIndex = String(zoneIndex);
  overlay.setAttribute("aria-hidden", "true");
  if (!coords) return overlay;

  const zoneSize = Math.max(1, Math.floor(CONFIG.zones.size));
  overlay.style.gridRow = `${coords.row * zoneSize + 2} / span ${zoneSize}`;
  overlay.style.gridColumn = `${coords.col * zoneSize + 2} / span ${zoneSize}`;

  const controller = getZoneController(game, zoneIndex, CONFIG);
  overlay.dataset.controller = controller ?? "none";
  const value = Math.max(
    0,
    Math.round(displayZoneValues?.[zoneIndex] ?? getZoneValue(game, zoneIndex, CONFIG)),
  );
  const previousValue = zoneBonusPops.get(zoneIndex);
  if (previousValue !== undefined) overlay.classList.add("has-new-circles");

  const circle = make("span", "zone-circle");
  circle.dataset.points = String(value);
  if (value >= 10) circle.classList.add("has-wide-label");
  if (previousValue !== undefined) circle.classList.add("is-pop");
  circle.appendChild(make("span", "zone-circle-label", String(value)));
  overlay.appendChild(circle);
  return overlay;
}

function renderBoard(view: ModeView | null): void {
  const size = CONFIG.boardSize;
  const highlight = lastComputerMove;
  const fragment = document.createDocumentFragment();

  for (let gridRow = 0; gridRow < size + 2; gridRow += 1) {
    for (let gridCol = 0; gridCol < size + 2; gridCol += 1) {
      const onTopOrBottomEdge = gridRow === 0 || gridRow === size + 1;
      const onLeftOrRightEdge = gridCol === 0 || gridCol === size + 1;

      if (onTopOrBottomEdge && onLeftOrRightEdge) {
        const corner = make("div", "corner-cell");
        corner.setAttribute("aria-hidden", "true");
        corner.style.gridRow = String(gridRow + 1);
        corner.style.gridColumn = String(gridCol + 1);
        fragment.appendChild(corner);
        continue;
      }

      let kind: "board" | "action";
      let coord: Coord;
      let zone: ActionZone | null = null;

      if (gridRow === 0) {
        kind = "action";
        coord = { row: -1, col: gridCol - 1 };
        zone = "up";
      } else if (gridRow === size + 1) {
        kind = "action";
        coord = { row: size, col: gridCol - 1 };
        zone = "bottom";
      } else if (gridCol === 0) {
        kind = "action";
        coord = { row: gridRow - 1, col: -1 };
        zone = "left";
      } else if (gridCol === size + 1) {
        kind = "action";
        coord = { row: gridRow - 1, col: size };
        zone = "right";
      } else {
        kind = "board";
        coord = { row: gridRow - 1, col: gridCol - 1 };
      }

      const key = coordKey(coord);
      const cell = make("button", "cell");
      cell.type = "button";
      cell.style.gridRow = String(gridRow + 1);
      cell.style.gridColumn = String(gridCol + 1);
      cell.dataset.cellKey = key;
      cell.dataset.row = String(coord.row);
      cell.dataset.col = String(coord.col);
      cell.dataset.kind = kind;

      if (kind === "action") {
        zone = zone ?? getActionZone(coord.row, coord.col, size);
        if (zone) {
          const owner = getZoneOwner(zone);
          cell.classList.add("action-cell", `player-${owner}`);
          cell.dataset.zone = zone;
          cell.dataset.owner = owner;
        }
      } else {
        cell.classList.add("board-cell");
        const boardZone = getBoardZone(coord.row, coord.col, CONFIG);
        if (boardZone) {
          cell.dataset.zoneShade = (boardZone.row + boardZone.col) % 2 === 0 ? "light" : "dark";
        }
      }

      const pawn = kind === "board" ? getPawnAt(game, coord.row, coord.col) : undefined;
      const placedToken = kind === "action" ? getTokenAt(game, coord.row, coord.col) : undefined;

      if (pawn) cell.classList.add("has-piece");
      if (placedToken) cell.classList.add("has-piece");
      if (!pawn && !placedToken) cell.classList.add("is-empty");

      if (view) {
        if (view.targetCells.has(key)) cell.classList.add("is-target");
        if (view.sourceCellKey === key) cell.classList.add("is-source");
      }

      const isFocusable = view
        ? view.targetCells.has(key) || view.sourceCellKey === key
        : Boolean(pawn || placedToken);
      cell.tabIndex = isFocusable ? 0 : -1;
      cell.setAttribute("aria-label", cellAriaLabel(coord, kind, zone, pawn, placedToken));

      if (pawn) cell.appendChild(makePawnElement(pawn));
      if (placedToken) cell.appendChild(makeTokenElement(placedToken));
      if (highlight?.fromCells.has(key)) {
        const mark = make("span", "last-move-mark is-from");
        mark.setAttribute("aria-hidden", "true");
        cell.appendChild(mark);
      }
      if (highlight?.toCells.has(key)) {
        const mark = make("span", "last-move-mark is-to");
        mark.setAttribute("aria-hidden", "true");
        cell.appendChild(mark);
      }
      fragment.appendChild(cell);
    }
  }

  const zoneCount = getZoneCount(CONFIG);
  for (let zoneIndex = 0; zoneIndex < zoneCount; zoneIndex += 1) {
    fragment.appendChild(makeZoneOverlay(zoneIndex));
  }

  board.replaceChildren(fragment);
}

function idleHintText(): string {
  if (guestIsWaiting()) return "Waiting for the host…";
  if (playContext.kind === "online" && playContext.side !== game.currentPlayer) {
    return `Waiting for ${playerLabel(game.currentPlayer)}…`;
  }
  if (
    playContext.kind === "solo" &&
    (computerThinking || playContext.computerSide === game.currentPlayer)
  ) {
    return "Computer is thinking…";
  }
  if (playContext.kind === "online" || playContext.kind === "solo") {
    return "Your turn — tap a pawn, token, or hand token.";
  }
  return "Tap a pawn, token, or hand token.";
}

type RoundScoredEvent = Extract<GameEvent, { type: "roundScored" }>;

interface ZonePowerChange {
  zoneIndex: number;
  /** Signed end-of-round value adjustment: +1 for an empty zone, -1 for a scored zone. */
  delta: number;
  /** Badge value shown before the adjustment. */
  fromValue: number;
  /** Badge value shown after the adjustment. */
  toValue: number;
  /** The matching scoring award, when this zone also paid out points. */
  award: ZoneAward | null;
}

function syncScoreDisplayFromGame(): void {
  displayScores = { top: game.scores.top, bottom: game.scores.bottom };
  displayRound = game.round;
}

function renderScoreboard(): void {
  topScoreValue.textContent = String(displayScores.top);
  bottomScoreValue.textContent = String(displayScores.bottom);
  roundValue.textContent = String(displayRound);
  const target = CONFIG.zones.winScore;
  topScoreChip.setAttribute(
    "aria-label",
    `${playerLabel("top")} score: ${displayScores.top} of ${target}`,
  );
  bottomScoreChip.setAttribute(
    "aria-label",
    `${playerLabel("bottom")} score: ${displayScores.bottom} of ${target}`,
  );
  roundChip.setAttribute("aria-label", `Round ${displayRound}`);
}

function bumpScoreChip(player: PlayerId): void {
  const chip = player === "top" ? topScoreChip : bottomScoreChip;
  chip.classList.remove("is-bumped");
  // Force a reflow so the bump replays for each point.
  void chip.offsetWidth;
  chip.classList.add("is-bumped");
}

function setScoringLock(locked: boolean): void {
  scoringActive = locked;
  app.classList.toggle("is-scoring", locked);
}

function clearScoringTimer(): void {
  if (scoringTimer !== undefined) {
    window.clearTimeout(scoringTimer);
    scoringTimer = undefined;
  }
}

function clearScoringMarks(): void {
  board
    .querySelectorAll(".zone-overlay.is-scoring")
    .forEach((element) => element.classList.remove("is-scoring"));
  board.querySelectorAll<HTMLElement>(".zone-circle").forEach((circle) => {
    circle.classList.remove("is-lit", "is-changing", "is-gain", "is-loss");
    delete circle.dataset.powerChange;
  });
}

function stopScoringSequence(): void {
  scoringToken += 1;
  clearScoringTimer();
  setScoringLock(false);
  clearScoringMarks();
}

function clearZoneBonusPopTimer(): void {
  if (zoneBonusPopTimer !== undefined) {
    window.clearTimeout(zoneBonusPopTimer);
    zoneBonusPopTimer = undefined;
  }
}

function clearZoneBonusPopClasses(): void {
  board
    .querySelectorAll(".zone-circle.is-pop")
    .forEach((element) => element.classList.remove("is-pop"));
  board
    .querySelectorAll(".zone-overlay.has-new-circles")
    .forEach((element) => element.classList.remove("has-new-circles"));
}

function setZoneCircleValue(circle: HTMLElement, value: number): void {
  const rounded = Math.max(0, Math.round(value));
  circle.dataset.points = String(rounded);
  circle.classList.toggle("has-wide-label", rounded >= 10);
  const label = circle.querySelector<HTMLElement>(".zone-circle-label");
  if (label) label.textContent = String(rounded);
}

/** Signed changes to each zone's end-of-round value adjustment between two states. */
function roundZoneDeltas(before: GameState, after: GameState): number[] {
  const count = getZoneCount(CONFIG);
  return Array.from(
    { length: count },
    (_, zoneIndex) =>
      (after.zoneValueOffsets[zoneIndex] ?? 0) - (before.zoneValueOffsets[zoneIndex] ?? 0),
  );
}

/** True when the round changes at least one zone's power level (scored or empty zones). */
function roundChangesZoneValues(before: GameState, after: GameState): boolean {
  return roundZoneDeltas(before, after).some((delta) => delta !== 0);
}

/** Zones whose value changes this round, in board order, with before/after badge values. */
function buildZonePowerChanges(
  event: RoundScoredEvent,
  before: GameState,
  after: GameState,
): ZonePowerChange[] {
  const awards = new Map(event.awards.map((award) => [award.zoneIndex, award]));
  const deltas = roundZoneDeltas(before, after);
  const changes: ZonePowerChange[] = [];
  for (let zoneIndex = 0; zoneIndex < deltas.length; zoneIndex += 1) {
    const delta = deltas[zoneIndex] ?? 0;
    if (delta === 0) continue;
    const toValue = Math.max(0, Math.round(getZoneValue(after, zoneIndex, CONFIG)));
    changes.push({
      zoneIndex,
      delta,
      // Include any kill bonus earned by the action that ended the round; the
      // round adjustment itself is applied on top of that value.
      fromValue: Math.max(0, toValue - delta),
      toValue,
      award: awards.get(zoneIndex) ?? null,
    });
  }
  return changes;
}

/** Mark circles that a kill bonus just added in this action so they pop in. */
function updateZoneBonusPops(before: GameState, after: GameState): void {
  clearZoneBonusPopTimer();
  clearZoneBonusPopClasses();
  zoneBonusPops = new Map();
  const count = getZoneCount(CONFIG);
  for (let zoneIndex = 0; zoneIndex < count; zoneIndex += 1) {
    if ((after.zoneBonuses[zoneIndex] ?? 0) > (before.zoneBonuses[zoneIndex] ?? 0)) {
      zoneBonusPops.set(
        zoneIndex,
        Math.max(0, Math.round(getZoneValue(before, zoneIndex, CONFIG))),
      );
    }
  }
  if (zoneBonusPops.size > 0) {
    zoneBonusPopTimer = window.setTimeout(() => {
      zoneBonusPopTimer = undefined;
      zoneBonusPops = new Map();
      clearZoneBonusPopClasses();
    }, CONFIG.ui.killBonusPopMs);
  }
}

function cancelScoringAnimation(): void {
  stopScoringSequence();
  clearZoneBonusPopTimer();
  zoneBonusPops = new Map();
  clearZoneBonusPopClasses();
  displayZoneValues = null;
  syncScoreDisplayFromGame();
}

/**
 * Run the end-of-round animation: visit every zone whose power level changes
 * in board order. Scoring zones pulse once per point and tick the score up
 * one by one; then (as with empty zones that gain a point) the badge grows,
 * swaps to its new value and jiggles back down. Each zone finishes before the
 * next begins, then control returns through onDone.
 */
function startScoringAnimation(
  event: RoundScoredEvent,
  before: GameState,
  after: GameState,
  onDone: () => void,
): void {
  stopScoringSequence();
  const token = ++scoringToken;
  const changes = buildZonePowerChanges(event, before, after);
  const finalScores = { top: after.scores.top, bottom: after.scores.bottom };
  const finalRound = after.winner === null ? after.round : event.round;
  displayZoneValues = Array.from({ length: getZoneCount(CONFIG) }, (_, zoneIndex) =>
    Math.max(0, Math.round(getZoneValue(after, zoneIndex, CONFIG))),
  );
  for (const change of changes) displayZoneValues[change.zoneIndex] = change.fromValue;
  setScoringLock(true);

  const finish = (): void => {
    if (token !== scoringToken) return;
    scoringTimer = undefined;
    clearScoringMarks();
    setScoringLock(false);
    displayScores = finalScores;
    displayRound = finalRound;
    displayZoneValues = null;
    render();
    onDone();
  };

  function scheduleZone(index: number): void {
    if (token !== scoringToken) return;
    if (index >= changes.length) {
      scoringTimer = window.setTimeout(finish, CONFIG.ui.scoringFinishDelayMs);
      return;
    }
    const delay = index === 0 ? CONFIG.ui.scoringStartDelayMs : CONFIG.ui.scoringZoneDelayMs;
    scoringTimer = window.setTimeout(() => beginZone(index), delay);
  }

  function animatePowerChange(
    change: ZonePowerChange,
    overlay: HTMLElement | null,
    circle: HTMLElement | null,
    index: number,
  ): void {
    if (token !== scoringToken) return;
    const duration = Math.max(0, CONFIG.ui.scoringValueChangeMs);
    // Swap the number at the top of the growth: the badge grows with the old
    // value, then shrinks and jiggles with the new one.
    const swapDelay = Math.round(duration * 0.36);
    if (circle) {
      circle.classList.remove("is-lit", "is-changing", "is-gain", "is-loss");
      void circle.offsetWidth;
      circle.classList.add("is-changing", change.delta > 0 ? "is-gain" : "is-loss");
      circle.dataset.powerChange = change.delta > 0 ? "gain" : "loss";
    }

    scoringTimer = window.setTimeout(() => {
      if (token !== scoringToken) return;
      displayZoneValues![change.zoneIndex] = change.toValue;
      if (circle) setZoneCircleValue(circle, change.toValue);
      scoringTimer = window.setTimeout(() => {
        if (token !== scoringToken) return;
        circle?.classList.remove("is-changing", "is-gain", "is-loss");
        if (circle) delete circle.dataset.powerChange;
        overlay?.classList.remove("is-scoring");
        scheduleZone(index + 1);
      }, Math.max(0, duration - swapDelay));
    }, swapDelay);
  }

  function beginZone(index: number): void {
    if (token !== scoringToken) return;
    const change = changes[index];
    if (!change) {
      scheduleZone(index + 1);
      return;
    }
    const overlay = board.querySelector<HTMLElement>(
      `.zone-overlay[data-zone-index="${change.zoneIndex}"]`,
    );
    const circle = overlay?.querySelector<HTMLElement>(".zone-circle") ?? null;
    // The power-change animation replaces any kill-bonus pop on this badge.
    circle?.classList.remove("is-pop");
    overlay?.classList.remove("has-new-circles");
    overlay?.classList.add("is-scoring");

    const award = change.award;
    if (!award || award.winner === null || award.points <= 0) {
      animatePowerChange(change, overlay, circle, index);
      return;
    }

    const points = Math.max(0, Math.round(award.points));
    const zoneWinner = award.winner;
    const zoneChange: ZonePowerChange = change;
    let lit = 0;

    function lightNext(): void {
      if (token !== scoringToken) return;
      if (lit >= points) {
        // Let the final point pulse land before the badge's own value changes.
        scoringTimer = window.setTimeout(() => {
          if (token !== scoringToken) return;
          circle?.classList.remove("is-lit");
          animatePowerChange(zoneChange, overlay, circle, index);
        }, CONFIG.ui.scoringZoneHoldMs);
        return;
      }
      if (circle) {
        // Restart the pulse so every point visibly ticks the single badge.
        circle.classList.remove("is-lit");
        void circle.offsetWidth;
        circle.classList.add("is-lit");
      }
      displayScores[zoneWinner] += 1;
      renderScoreboard();
      bumpScoreChip(zoneWinner);
      lit += 1;
      scoringTimer = window.setTimeout(lightNext, CONFIG.ui.scoringCircleDelayMs);
    }

    lightNext();
  }

  scheduleZone(0);
}

function renderHud(view: ModeView | null): void {
  const current = game.currentPlayer;
  turnChip.classList.remove("player-top", "player-bottom");
  turnChip.classList.add(`player-${current}`);
  turnLabel.textContent = `${playerLabel(current)}'s turn`;

  movesChip.setAttribute(
    "aria-label",
    `Manoeuvres remaining: ${game.manoeuvresLeft} of ${CONFIG.rules.manoeuvresPerTurn}`,
  );
  movesChip.classList.toggle("is-spent", game.manoeuvresLeft <= 0);
  const movesWord = movesChip.querySelector<HTMLSpanElement>(".moves-word");
  if (movesWord) {
    movesWord.textContent = CONFIG.rules.manoeuvresPerTurn === 1 ? "Manoeuvre" : "Manoeuvres";
  }
  movesCount.textContent = String(game.manoeuvresLeft);

  const pips = document.createDocumentFragment();
  for (let index = 0; index < CONFIG.rules.manoeuvresPerTurn; index += 1) {
    const pip = make("span", "move-pip");
    if (index < game.manoeuvresLeft) pip.classList.add("is-filled");
    pips.appendChild(pip);
  }
  movesPips.replaceChildren(pips);
  renderScoreboard();

  if (scoringActive) {
    hintText.textContent = "Scoring the round…";
    hintText.classList.remove("is-instruction");
    cancelBtn.hidden = true;
  } else if (game.winner !== null) {
    hintText.textContent = "Game over.";
    hintText.classList.remove("is-instruction");
    cancelBtn.hidden = true;
  } else if (view) {
    hintText.textContent = view.hint;
    hintText.classList.add("is-instruction");
    cancelBtn.hidden = false;
  } else {
    hintText.textContent = idleHintText();
    hintText.classList.remove("is-instruction");
    cancelBtn.hidden = true;
  }

  undoBtn.disabled = scoringActive || !hasUndoAvailable() || guestIsWaiting();
  resetBtn.disabled = scoringActive || guestIsWaiting();
}

function renderHand(player: PlayerId): void {
  const section = player === "top" ? topHandSection : bottomHandSection;
  const list = player === "top" ? topHand : bottomHand;
  const isActivePlayer =
    game.winner === null && !scoringActive && game.currentPlayer === player;
  let canPick = isActivePlayer;
  if (playContext.kind === "online") {
    canPick = canPick && playContext.side === player && !guestIsWaiting();
  } else if (playContext.kind === "solo") {
    canPick = canPick && playContext.humanSide === player && !computerThinking;
  }
  section.classList.toggle("is-active", isActivePlayer);

  const handTokens = game.tokens.filter(
    (token) => token.owner === player && token.location === "hand",
  );
  const fragment = document.createDocumentFragment();

  if (handTokens.length === 0) {
    fragment.appendChild(make("p", "hand-empty", "No tokens in hand"));
  } else {
    for (const token of handTokens) {
      const definition = CONFIG.tokens[token.type];
      const selected = mode?.kind === "tokenPlace" && mode.tokenId === token.id;
      const button = make("button", `hand-token player-${player}`);
      button.type = "button";
      button.dataset.tokenId = token.id;
      button.disabled = !canPick;
      button.setAttribute("aria-pressed", String(selected));
      button.setAttribute(
        "aria-label",
        `${definition.name} token in ${playerLabel(player)} hand`,
      );
      button.title = definition.description;
      if (selected) button.classList.add("is-selected");

      const icon = make("span", "hand-token-icon");
      icon.innerHTML = TOKEN_ICONS[token.type];
      icon.setAttribute("aria-hidden", "true");
      button.append(icon, make("span", "hand-token-label", definition.name));

      fragment.appendChild(button);
    }
  }

  list.replaceChildren(fragment);
}

function render(): void {
  const view = mode ? buildModeView(mode) : null;
  renderHud(view);
  renderHand("top");
  renderHand("bottom");
  renderBoard(view);
  renderSessionBar();
  scheduleFit();
}

// ─────────────────────────────────────────────────────────────────────────────
//  Turn banner
// ─────────────────────────────────────────────────────────────────────────────

function showTurnBanner(player: PlayerId): void {
  window.clearTimeout(bannerTimer);
  turnBanner.classList.remove("player-top", "player-bottom", "is-visible");
  turnBanner.classList.add(`player-${player}`);
  // Force a reflow so the entry animation replays on consecutive turns.
  void turnBanner.offsetWidth;
  turnBannerTitle.textContent = `${playerLabel(player)}'s turn`;
  const bannerParts = [
    `${CONFIG.rules.manoeuvresPerTurn} ${pluralize(
      CONFIG.rules.manoeuvresPerTurn,
      "manoeuvre",
    )}`,
  ];
  if (playContext.kind === "online") {
    bannerParts.push(player === playContext.side ? "Your move" : "Opponent's move");
  } else if (playContext.kind === "solo") {
    bannerParts.push(player === playContext.humanSide ? "Your move" : "Computer's move");
  }
  turnBannerSub.textContent = bannerParts.join(" · ");
  turnBanner.setAttribute("aria-hidden", "false");
  turnBanner.classList.add("is-visible");
  bannerTimer = window.setTimeout(() => {
    turnBanner.classList.remove("is-visible");
    turnBanner.setAttribute("aria-hidden", "true");
  }, CONFIG.ui.turnBannerMs);
}

function hideTurnBanner(): void {
  window.clearTimeout(bannerTimer);
  bannerTimer = undefined;
  turnBanner.classList.remove("is-visible");
  turnBanner.setAttribute("aria-hidden", "true");
}

// ─────────────────────────────────────────────────────────────────────────────
//  Toasts
// ─────────────────────────────────────────────────────────────────────────────

type ToastKind = "info" | "error" | "combat";

interface ToastOptions {
  kind?: ToastKind;
  durationMs?: number;
}

function showToast(content: string | Node, options: ToastOptions = {}): void {
  window.clearTimeout(toastTimer);
  const kind = options.kind ?? "info";
  const toast = make("div", `toast toast-${kind}`);
  if (typeof content === "string") toast.textContent = content;
  else toast.appendChild(content);
  toastHost.replaceChildren(toast);
  const fallback = kind === "combat" ? CONFIG.ui.combatToastMs : CONFIG.ui.toastMs;
  toastTimer = window.setTimeout(() => {
    toastHost.replaceChildren();
  }, options.durationMs ?? fallback);
}

function clearToast(): void {
  window.clearTimeout(toastTimer);
  toastTimer = undefined;
  toastHost.replaceChildren();
}

function buildCombatRow(role: "attacker" | "defender", report: CombatantReport): HTMLElement {
  const row = make("div", `combat-row player-${report.owner}`);
  const swatch = make("span", "combat-swatch");
  swatch.setAttribute("aria-hidden", "true");
  const roleName = make(
    "span",
    "combat-role",
    `${playerLabel(report.owner)} ${role}`,
  );
  const math = make("span", "combat-math");
  math.appendChild(make("strong", "combat-raw", String(report.chargesBefore)));
  if (report.empowerBonus > 0) {
    math.appendChild(make("span", "combat-bonus", `+ ${report.empowerBonus} empower`));
  }
  math.appendChild(make("span", "combat-total", String(report.power)));
  row.append(swatch, roleName, math);
  return row;
}

function buildCombatToast(report: CombatReport): HTMLElement {
  const wrapper = make("div", "combat-toast");

  const kicker = make("div", "toast-kicker");
  const kickerIcon = make("span", "toast-kicker-icon");
  kickerIcon.innerHTML = TOKEN_ICONS.attack;
  kickerIcon.setAttribute("aria-hidden", "true");
  kicker.append(kickerIcon, make("span", "", "Combat result"));
  wrapper.appendChild(kicker);

  const rows = make("div", "combat-rows");
  rows.append(
    buildCombatRow("attacker", report.attacker),
    buildCombatRow("defender", report.defender),
  );
  wrapper.appendChild(rows);

  const result = make("div", "combat-result");
  const describeSide = (
    role: "attacker" | "defender",
    side: CombatantReport,
    damage: number,
  ): string => {
    const label = `${playerLabel(side.owner)} ${role}`;
    if (damage <= 0) return `${label} takes no damage`;
    if (side.destroyed) return `${label} takes ${damage} damage and is destroyed`;
    return `${label} takes ${damage} damage → ${side.chargesAfter} left`;
  };
  result.textContent = `${describeSide("attacker", report.attacker, report.damageToAttacker)} · ${describeSide(
    "defender",
    report.defender,
    report.damageToDefender,
  )}`;
  wrapper.appendChild(result);
  return wrapper;
}

function showCombatToast(report: CombatReport): void {
  showToast(buildCombatToast(report), { kind: "combat", durationMs: CONFIG.ui.combatToastMs });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Popover menus
// ─────────────────────────────────────────────────────────────────────────────

function syncInert(): void {
  app.inert = popoverOpen || modalOpen;
}

function closePopover(): void {
  if (!popoverOpen) return;
  popoverOpen = false;
  popoverLayer.hidden = true;
  popoverContent.replaceChildren();
  syncInert();
}

function openPopover(anchor: DOMRect, label: string, content: HTMLElement): void {
  if (modalOpen) return;
  closePopover();

  popoverContent.replaceChildren(content);
  popover.setAttribute("aria-label", label);
  popoverLayer.hidden = false;

  const menuWidth = popover.offsetWidth;
  const menuHeight = popover.offsetHeight;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const margin = 8;
  const gap = 10;
  const anchorCenterX = anchor.left + anchor.width / 2;
  const left = clamp(
    anchorCenterX - menuWidth / 2,
    margin,
    Math.max(margin, viewportWidth - margin - menuWidth),
  );

  let top = anchor.top - menuHeight - gap;
  let placement: "above" | "below" = "above";
  if (top < margin) {
    top = anchor.bottom + gap;
    placement = "below";
  }
  if (top + menuHeight > viewportHeight - margin) {
    top = Math.max(margin, viewportHeight - margin - menuHeight);
  }

  popover.style.left = `${Math.round(left)}px`;
  popover.style.top = `${Math.round(top)}px`;
  popover.dataset.placement = placement;
  popover.style.setProperty(
    "--arrow-x",
    `${Math.round(clamp(anchorCenterX - left, 18, Math.max(18, menuWidth - 18)))}px`,
  );

  popoverOpen = true;
  syncInert();
  popover.focus({ preventScroll: true });
}

function buildPopoverContent(content: MenuContent): HTMLElement {
  const wrapper = make("div", "menu");
  const header = make("div", "popover-head");

  const dot = make("span", `popover-dot player-${content.owner}`);
  dot.setAttribute("aria-hidden", "true");
  const title = make("span", "popover-title", content.title);
  const meta = make(
    "span",
    `popover-meta${content.metaTone ? ` is-${content.metaTone}` : ""}`,
    content.meta,
  );
  header.append(dot, title, meta);
  wrapper.appendChild(header);

  if (content.note) {
    const note = make("div", "popover-note");
    const noteIcon = make("span", "popover-note-icon");
    noteIcon.innerHTML = TOKEN_ICONS.empower;
    noteIcon.setAttribute("aria-hidden", "true");
    note.append(noteIcon, make("span", "", content.note));
    wrapper.appendChild(note);
  }

  const list = make("div", "menu-list");
  for (const item of content.items) {
    const button = make("button", "menu-item");
    button.type = "button";
    button.disabled = Boolean(item.disabled);

    const icon = make("span", `menu-icon player-${item.owner}`);
    icon.innerHTML = item.icon;
    icon.setAttribute("aria-hidden", "true");

    const text = make("span", "menu-text");
    text.append(
      make("span", "menu-label", item.label),
      make("span", "menu-detail", item.detail),
    );

    button.append(icon, text);
    button.addEventListener("click", () => {
      if (button.disabled) return;
      hideTurnBanner();
      closePopover();
      item.onSelect();
    });
    list.appendChild(button);
  }
  wrapper.appendChild(list);
  return wrapper;
}

function anchorRect(cell: HTMLElement, selector: string): DOMRect {
  const piece = cell.querySelector<HTMLElement>(selector);
  return (piece ?? cell).getBoundingClientRect();
}

function openPawnMenu(pawn: Pawn, anchor: DOMRect): void {
  const items: MenuOption[] = [];

  const alignedTokens = getAlignedTokensForPawn(game, pawn.id, CONFIG)
    .filter((token) => token.type !== "empower" && !token.consumed)
    .sort((a, b) => tokenZoneOrder(a) - tokenZoneOrder(b));

  for (const token of alignedTokens) {
    const definition = CONFIG.tokens[token.type];
    const preview = getActivationTargets(game, pawn.id, token.id, CONFIG);
    if (!preview) continue;

    let detail: string;
    let disabled = false;

    if (preview.effect === "charge") {
      const gain = getChargeGain(pawn, CONFIG);
      if (gain <= 0) {
        disabled = true;
        detail = `Already at max (${CONFIG.rules.maxPawnCharges} charges)`;
      } else if (gain < CONFIG.rules.chargeTokenGain) {
        detail = `Gain +${gain} ${pluralize(gain, "charge")} · max ${CONFIG.rules.maxPawnCharges}`;
      } else {
        detail = `Gain +${gain} ${pluralize(gain, "charge")}`;
      }
    } else if (preview.effect === "attack") {
      if (preview.targetPawnIds.length === 0) {
        disabled = true;
        detail = "No adjacent enemy";
      } else {
        detail = "Attack an adjacent enemy";
      }
    } else {
      const line = preview.axis
        ? lineName(preview.axis, tokenLineNumber(pawn, preview.axis))
        : "the token's line";
      if (pawn.charges < CONFIG.rules.splitMinCharges) {
        disabled = true;
        detail = `Needs ${CONFIG.rules.splitMinCharges}+ charges`;
      } else if (preview.cells.length === 0) {
        disabled = true;
        detail = `No free adjacent cell in ${line}`;
      } else {
        detail = `Split along ${line}`;
      }
    }

    items.push({
      icon: TOKEN_ICONS[token.type],
      label: definition.name,
      detail,
      owner: token.owner,
      disabled,
      onSelect: () => {
        if (preview.effect === "charge") {
          performAction({ kind: "tokenActivate", pawnId: pawn.id, tokenId: token.id });
        } else if (preview.effect === "split") {
          mode = { kind: "tokenSplit", pawnId: pawn.id, tokenId: token.id };
          render();
        } else {
          mode = { kind: "tokenAttack", pawnId: pawn.id, tokenId: token.id };
          render();
        }
      },
    });
  }

  const stepTargets = getRegularMoveTargets(game, pawn.id, CONFIG);
  const stepDisabled = stepTargets.length === 0;
  const stepDetail = stepDisabled
    ? "No legal pawn move"
    : "Any free cell in 8 directions · no charge cost";

  items.push({
    icon: ICONS.step,
    label: "Move pawn",
    detail: stepDetail,
    owner: pawn.owner,
    disabled: stepDisabled,
    onSelect: () => {
      mode = { kind: "pawnStep", pawnId: pawn.id };
      render();
    },
  });

  const empowerBonus = getEmpowerBonus(game, pawn, CONFIG);
  const content = buildPopoverContent({
    title: `${playerLabel(pawn.owner)} pawn`,
    meta: `${pawn.charges} ${pluralize(pawn.charges, "charge")}`,
    owner: pawn.owner,
    note: empowerBonus > 0 ? `Empowered: +${empowerBonus} power in combat` : undefined,
    items,
  });
  hideTurnBanner();
  openPopover(anchor, `${playerLabel(pawn.owner)} pawn actions`, content);
}

function openTokenMenu(token: ActionToken, anchor: DOMRect): void {
  const definition = CONFIG.tokens[token.type];
  const items: MenuOption[] = [];

  if (token.consumed && token.type !== "empower") {
    items.push({
      icon: ICONS.flip,
      label: "Flip",
      detail: "Return to active face",
      owner: token.owner,
      onSelect: () => performAction({ kind: "tokenFlip", tokenId: token.id }),
    });
  }

  const stepTargets = getTokenStepTargets(game, token.id, CONFIG);
  items.push({
    icon: ICONS.step,
    label: "Move",
    detail: stepTargets.length > 0 ? "One cell along its action line" : "No free adjacent action cell",
    owner: token.owner,
    disabled: stepTargets.length === 0,
    onSelect: () => {
      mode = { kind: "tokenStep", tokenId: token.id };
      render();
    },
  });

  const swapTargets = getSwapTargets(game, token.id);
  items.push({
    icon: ICONS.swap,
    label: "Invert",
    detail: swapTargets.length > 0 ? "Swap with another of your tokens" : "No other token placed",
    owner: token.owner,
    disabled: swapTargets.length === 0,
    onSelect: () => {
      mode = { kind: "tokenSwap", tokenId: token.id };
      render();
    },
  });

  const metaTone: MenuTone = token.consumed
    ? "consumed"
    : definition.passive
      ? "passive"
      : "active";
  const meta =
    metaTone === "consumed" ? "Consumed" : metaTone === "passive" ? "Passive" : "Active";

  let empowerNote: string | undefined;
  if (token.type === "empower") {
    const zone = getTokenZone(token, CONFIG);
    const axis = zone ? getAlignedLineAxis(zone) : null;
    const coords = tokenCoord(token);
    if (axis && coords) {
      const number = axis === "row" ? coords.row : coords.col;
      const line = lineName(axis, number);
      const preposition = axis === "row" ? "on" : "in";
      empowerNote = `Own pawns ${preposition} ${line}: +${CONFIG.rules.empowerBonus} power in combat`;
    }
  }

  const content = buildPopoverContent({
    title: `${definition.name} token`,
    meta,
    metaTone,
    owner: token.owner,
    note: empowerNote,
    items,
  });
  hideTurnBanner();
  openPopover(anchor, `${definition.name} token actions`, content);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Modal dialogs
// ─────────────────────────────────────────────────────────────────────────────

function openModal(content: HTMLElement, options: { dismissible: boolean; label: string }): void {
  closePopover();
  clearToast();
  hideTurnBanner();
  modal.replaceChildren(content);
  modal.setAttribute("aria-label", options.label);
  modalLayer.hidden = false;
  modalOpen = true;
  modalDismissible = options.dismissible;
  syncInert();
  modal.focus({ preventScroll: true });
}

function closeModal(): void {
  if (!modalOpen) return;
  modalOpen = false;
  modalDismissible = false;
  modalLayer.hidden = true;
  modal.replaceChildren();
  syncInert();
}

function makeButton(className: string, label: string, onClick: () => void): HTMLButtonElement {
  const button = make("button", className, label);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

function openResetConfirm(): void {
  if (modalOpen) return;
  const guestReset = isGuest();
  const resetCopy = guestReset
    ? "This asks the host to reset the board, hands and undo history for both players."
    : playContext.kind === "online"
      ? "The board, hands and undo history will be reset for both players."
      : "The board, hands and undo history will be reset to the initial setup.";
  const content = make("div", "modal-content");
  content.append(
    make("span", "modal-kicker", "Restart match"),
    make("h2", "modal-title", "Start over?"),
    make("p", "modal-text", resetCopy),
  );
  const actions = make("div", "modal-actions");
  actions.append(
    makeButton("btn btn-primary", guestReset ? "Ask host to restart" : "Restart match", () =>
      resetGame(),
    ),
    makeButton("btn btn-secondary", "Keep playing", () => closeModal()),
  );
  content.appendChild(actions);
  openModal(content, { dismissible: true, label: "Restart match" });
}

function openGameOverModal(winner: Winner): void {
  const content = make("div", "modal-content");
  const isDraw = winner === "draw";
  const topAlive = game.pawns.some((pawn) => pawn.owner === "top");
  const bottomAlive = game.pawns.some((pawn) => pawn.owner === "bottom");
  const bothAlive = topAlive && bottomAlive;
  const scoreTieDraw =
    isDraw &&
    bothAlive &&
    game.scores.top >= CONFIG.zones.winScore &&
    game.scores.bottom >= CONFIG.zones.winScore &&
    game.scores.top === game.scores.bottom;

  const emblem = make("div", `modal-emblem${isDraw ? " is-draw" : ` player-${winner}`}`);
  if (isDraw) {
    emblem.append(
      make("span", "emblem-dot player-top"),
      make("span", "emblem-dot player-bottom"),
    );
  } else {
    const icon = make("span", "emblem-icon");
    icon.innerHTML = ICONS.trophy;
    icon.setAttribute("aria-hidden", "true");
    emblem.appendChild(icon);
  }

  const solo = playContext.kind === "solo" ? playContext : null;
  const humanWon = solo !== null && !isDraw && winner === solo.humanSide;
  const titleText = isDraw
    ? scoreTieDraw
      ? "Draw"
      : "Stalemate"
    : solo !== null
      ? humanWon
        ? "You win"
        : `${AI_CONFIG.label} wins`
      : `${playerLabel(winner)} wins`;
  const kickerText = isDraw ? "Draw" : "Game over";
  const title = make("h2", `modal-title${isDraw ? "" : ` player-${winner}`}`, titleText);
  const text = isDraw
    ? !topAlive && !bottomAlive
      ? "Both armies were destroyed."
      : scoreTieDraw
        ? `Scores are level at ${game.scores.top}.`
        : `No legal manoeuvre remains for ${playerLabel(otherPlayer(game.currentPlayer))}.`
    : bothAlive
      ? solo !== null
        ? humanWon
          ? `You reached ${game.scores[winner]} points.`
          : `${AI_CONFIG.label} reached ${game.scores[winner]} points.`
        : `${playerLabel(winner)} reached ${game.scores[winner]} points.`
      : solo !== null
        ? humanWon
          ? `${AI_CONFIG.label} has no pawns left.`
          : "You have no pawns left."
        : `${playerLabel(otherPlayer(winner))} has no pawns left.`;

  content.append(
    emblem,
    make("span", "modal-kicker", kickerText),
    title,
    make("p", "modal-text", text),
  );

  const actions = make("div", "modal-actions");
  actions.appendChild(makeButton("btn btn-primary", "Play again", () => resetGame()));
  if (hasUndoAvailable()) {
    actions.appendChild(
      makeButton("btn btn-secondary", "Undo last manoeuvre", () => undoLast()),
    );
  }
  actions.appendChild(
    makeButton("btn btn-ghost", "Back to menu", () => leaveCurrentSession()),
  );
  content.appendChild(actions);

  const label = isDraw
    ? scoreTieDraw
      ? "Draw — score tie"
      : "Draw — stalemate"
    : `Game over — ${titleText}`;
  openModal(content, { dismissible: false, label });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Online menu, lobby, and session plumbing
// ─────────────────────────────────────────────────────────────────────────────

function clearInviteQuery(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("join")) return;
    url.searchParams.delete("join");
    window.history.replaceState(null, "", url.toString());
  } catch {
    // A restricted URL (for example some file:// setups) can skip this tidy-up.
  }
}

function renderSessionBar(): void {
  // Presentation only: an online guest sees the board rotated and their hand below it.
  // Local pass-and-play keeps the shared screen's fixed top/bottom layout.
  app.dataset.perspective =
    playContext.kind === "online" && playContext.side === "top" ? "top" : "bottom";
  if (playContext.kind === "home") {
    onlineBar.hidden = true;
    onlineLabel.textContent = "";
    return;
  }

  onlineBar.hidden = false;
  if (playContext.kind === "local") {
    onlineBar.dataset.mode = "local";
    onlineLabel.textContent = "Local mode · pass & play";
    leaveMatchBtn.textContent = "Menu";
    return;
  }

  if (playContext.kind === "solo") {
    onlineBar.dataset.mode = "solo";
    onlineLabel.textContent = `Single player · you are ${playerLabel(playContext.humanSide)}`;
    leaveMatchBtn.textContent = "Menu";
    return;
  }

  onlineBar.dataset.mode = "online";
  onlineLabel.replaceChildren(
    make("strong", "", playContext.code),
    document.createTextNode(` · you are ${playerLabel(playContext.side)}`),
  );
  leaveMatchBtn.textContent = "Leave";
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to the selection-based copy below (non-HTTPS or denied permission).
  }

  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.setAttribute("aria-hidden", "true");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.left = "0";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.focus();
  area.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  area.remove();
  return copied;
}

const copyFlashTimers = new WeakMap<HTMLButtonElement, number>();

function flashButtonLabel(button: HTMLButtonElement, flash: string, restore: string): void {
  const existing = copyFlashTimers.get(button);
  if (existing !== undefined) window.clearTimeout(existing);
  button.textContent = flash;
  const timer = window.setTimeout(() => {
    copyFlashTimers.delete(button);
    if (button.isConnected) button.textContent = restore;
  }, 1600);
  copyFlashTimers.set(button, timer);
}

function makeCopyButton(className: string, label: string, text: string): HTMLButtonElement {
  const button = makeButton(className, label, () => {
    void copyText(text).then((copied) => {
      flashButtonLabel(button, copied ? "Copied!" : "Copy failed", label);
    });
  });
  return button;
}

function cancelPendingSetup(): void {
  if (pendingAttempt) {
    const attempt = pendingAttempt;
    pendingAttempt = null;
    attempt.controller.abort();
  }
  if (pendingHost) {
    const host = pendingHost;
    pendingHost = null;
    host.close();
  }
}

/** Open a "creating/joining" dialog and return the attempt handle used to ignore stale results. */
function beginAttempt(title: string, text: string): PendingAttempt {
  cancelPendingSetup();
  const attempt: PendingAttempt = {
    token: ++attemptCounter,
    controller: new AbortController(),
  };
  pendingAttempt = attempt;

  const content = make("div", "modal-content connecting-modal");
  const status = make("div", "lobby-status");
  const spinner = make("span", "spinner");
  spinner.setAttribute("aria-hidden", "true");
  status.append(spinner, make("span", "", "Connecting…"));
  content.append(
    make("span", "modal-kicker", "Online play"),
    make("h2", "modal-title", title),
    make("p", "modal-text", text),
    status,
  );

  const actions = make("div", "modal-actions");
  actions.appendChild(
    makeButton("btn btn-ghost", "Cancel", () => {
      if (pendingAttempt !== attempt) return;
      pendingAttempt = null;
      attempt.controller.abort();
      showHome();
    }),
  );
  content.appendChild(actions);
  openModal(content, { dismissible: false, label: title });
  return attempt;
}

function showHome(options: { prefillCode?: string; notice?: string } = {}): void {
  cancelPendingSetup();
  cancelComputerMove();
  waitingForHost = false;
  playContext = { kind: "home" };
  renderSessionBar();

  const content = make("div", "modal-content home-modal");
  const emblem = make("div", "modal-emblem is-draw home-emblem");
  emblem.setAttribute("aria-hidden", "true");
  emblem.append(
    make("span", "emblem-dot player-top"),
    make("span", "emblem-dot player-bottom"),
  );
  content.append(
    emblem,
    make("span", "modal-kicker", "Dice-pawn tactics"),
    make("h2", "modal-title", "WarGame"),
    make(
      "p",
      "modal-text",
      "Play against the computer, share one phone with a friend, or start an online match.",
    ),
  );

  if (options.notice) {
    content.appendChild(make("p", "home-notice is-error", options.notice));
  }

  const actions = make("div", "home-actions");
  actions.appendChild(
    makeButton("btn btn-primary", "Play against computer", () => {
      startSoloGame();
    }),
  );
  actions.appendChild(
    makeButton("btn btn-secondary", "Create online match", () => {
      void createOnlineMatch();
    }),
  );
  actions.appendChild(
    makeButton("btn btn-secondary", "Play locally on one phone", () => {
      startLocalGame();
    }),
  );

  const join = make("div", "home-join");
  const joinLabel = make("label", "home-join-label", "Or join an online match with a code");
  joinLabel.htmlFor = "homeJoinCode";
  const input = make("input", "code-input");
  input.id = "homeJoinCode";
  input.type = "text";
  input.inputMode = "text";
  input.maxLength = 8;
  input.placeholder = "ABC123";
  input.autocomplete = "off";
  input.setAttribute("autocapitalize", "characters");
  input.setAttribute("aria-label", "Match code");
  input.spellcheck = false;
  input.value = normalizeMatchCode(options.prefillCode ?? "").slice(0, MATCH_CODE_LENGTH);
  input.addEventListener("input", () => {
    input.value = normalizeMatchCode(input.value).slice(0, MATCH_CODE_LENGTH);
  });
  const joinButton = makeButton("btn btn-secondary btn-compact", "Join", () => {
    void joinOnlineMatch(input.value);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    joinButton.click();
  });
  const joinRow = make("div", "home-join-row");
  joinRow.append(input, joinButton);
  join.append(joinLabel, joinRow);
  actions.appendChild(join);
  content.appendChild(actions);
  openModal(content, { dismissible: false, label: "WarGame menu" });
}

function startLocalGame(): void {
  cancelPendingSetup();
  cancelComputerMove();
  waitingForHost = false;
  onlineCanUndo = false;
  mode = null;
  playContext = { kind: "local" };
  closePopover();
  closeModal();
  clearToast();
  hideTurnBanner();
  history = [];
  game = createInitialState(CONFIG);
  cancelScoringAnimation();
  clearInviteQuery();
  render();
  showTurnBanner(game.currentPlayer);
}

function startSoloGame(): void {
  cancelPendingSetup();
  cancelComputerMove();
  waitingForHost = false;
  onlineCanUndo = false;
  mode = null;
  playContext = {
    kind: "solo",
    humanSide: SOLO_HUMAN_SIDE,
    computerSide: otherPlayer(SOLO_HUMAN_SIDE),
  };
  closePopover();
  closeModal();
  clearToast();
  hideTurnBanner();
  history = [];
  game = createInitialState(CONFIG);
  cancelScoringAnimation();
  clearInviteQuery();
  render();
  showTurnBanner(game.currentPlayer);
  scheduleComputerMoveIfNeeded();
}

function showHostLobby(host: HostLink): void {
  const inviteUrl = buildInviteUrl(window.location.href, host.code);
  const content = make("div", "modal-content lobby-modal");
  content.append(
    make("span", "modal-kicker", "Online match"),
    make("h2", "modal-title", "Waiting for opponent"),
    make("p", "modal-text", "Share this code or send the invite link to a friend."),
    make("div", "match-code", host.code),
  );

  const hostname = window.location.hostname;
  const localOnly =
    window.location.protocol === "file:" ||
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]";
  if (localOnly) {
    content.appendChild(
      make(
        "p",
        "home-notice",
        "This page is running locally, so the invite link only works on this machine. Share the code, or use a public URL such as GitHub Pages.",
      ),
    );
  }

  const status = make("div", "lobby-status");
  const spinner = make("span", "spinner");
  spinner.setAttribute("aria-hidden", "true");
  status.append(spinner, make("span", "", "Waiting for an opponent…"));
  content.appendChild(status);

  const actions = make("div", "modal-actions");
  actions.append(
    makeCopyButton("btn btn-primary", "Copy invite link", inviteUrl),
    makeCopyButton("btn btn-secondary", "Copy code", host.code),
    makeButton("btn btn-ghost", "Cancel", () => {
      if (pendingHost === host) {
        pendingHost = null;
        host.close();
      }
      showHome();
    }),
  );
  content.appendChild(actions);
  content.appendChild(
    make(
      "p",
      "lobby-hint",
      "Keep this tab open while you wait. Your browser hosts the match.",
    ),
  );
  openModal(content, { dismissible: false, label: "Waiting for opponent" });
}

function startHostSession(host: HostLink): void {
  pendingHost = null;
  cancelComputerMove();
  closePopover();
  closeModal();
  clearToast();
  hideTurnBanner();
  mode = null;
  waitingForHost = false;
  onlineCanUndo = false;
  history = [];
  game = createInitialState(CONFIG);
  cancelScoringAnimation();
  playContext = {
    kind: "online",
    role: "host",
    code: host.code,
    link: host,
    side: HOST_SIDE,
  };
  host.send({
    t: "welcome",
    v: PROTOCOL_VERSION,
    code: host.code,
    state: game,
    canUndo: false,
  });
  clearInviteQuery();
  render();
  showTurnBanner(game.currentPlayer);
}

function startGuestSession(link: GuestLink, welcome: WelcomeMessage): void {
  cancelComputerMove();
  closePopover();
  closeModal();
  clearToast();
  hideTurnBanner();
  mode = null;
  waitingForHost = false;
  history = [];
  onlineCanUndo = welcome.canUndo;
  game = welcome.state;
  cancelScoringAnimation();
  playContext = {
    kind: "online",
    role: "guest",
    code: link.code,
    link,
    side: GUEST_SIDE,
  };
  clearInviteQuery();
  render();
  showTurnBanner(game.currentPlayer);
}

async function createOnlineMatch(): Promise<void> {
  const attempt = beginAttempt("Creating match", "Reserving a match code and opening a lobby…");
  const events: HostEvents = {
    onGuestJoined: () => {
      if (!pendingHost) return;
      startHostSession(pendingHost);
    },
    onGuestMessage: (message) => {
      if (isHost()) handleClientMessage(message);
    },
    onGuestLeft: () => {
      if (isHost()) handleConnectionLost("Your opponent left or disconnected.");
    },
  };

  try {
    const host = await createHostLink(events, attempt.controller.signal);
    if (pendingAttempt !== attempt) {
      host.close();
      return;
    }
    pendingAttempt = null;
    pendingHost = host;
    showHostLobby(host);
  } catch (error) {
    if (pendingAttempt !== attempt) return;
    pendingAttempt = null;
    if (isAbortError(error)) {
      showHome();
      return;
    }
    showHome({
      notice: error instanceof Error ? error.message : "Couldn't create a match. Try again.",
    });
  }
}

async function joinOnlineMatch(rawCode: string): Promise<void> {
  const code = matchCodeFromInput(rawCode);
  if (!code) {
    showHome({
      prefillCode: normalizeMatchCode(rawCode).slice(0, MATCH_CODE_LENGTH),
      notice: "That code doesn't look right. Enter the 6-character code from the host.",
    });
    return;
  }

  const attempt = beginAttempt("Joining match", `Connecting to match ${code}…`);
  const events: GuestEvents = {
    onMessage: (message) => {
      if (isGuest()) handleHostMessage(message);
    },
    onClosed: (message) => {
      if (isGuest()) handleConnectionLost(message);
    },
  };

  try {
    const joined = await joinMatch(code, events, attempt.controller.signal);
    if (pendingAttempt !== attempt) {
      joined.link.close();
      return;
    }
    pendingAttempt = null;
    startGuestSession(joined.link, joined.welcome);
  } catch (error) {
    if (pendingAttempt !== attempt) return;
    pendingAttempt = null;
    if (isAbortError(error)) {
      showHome();
      return;
    }
    showHome({
      prefillCode: code,
      notice: error instanceof Error ? error.message : "Couldn't join that match. Try again.",
    });
  }
}

function openLeaveConfirm(): void {
  if (modalOpen || playContext.kind !== "online") return;
  const content = make("div", "modal-content");
  content.append(
    make("span", "modal-kicker", "Online match"),
    make("h2", "modal-title", "Leave match?"),
    make(
      "p",
      "modal-text",
      playContext.role === "host"
        ? "Leaving ends the match for your opponent too."
        : "You'll disconnect from the host, and this match can't be rejoined.",
    ),
  );
  const actions = make("div", "modal-actions");
  actions.append(
    makeButton("btn btn-primary", "Leave match", () => leaveCurrentSession()),
    makeButton("btn btn-secondary", "Keep playing", () => closeModal()),
  );
  content.appendChild(actions);
  openModal(content, { dismissible: true, label: "Leave match" });
}

function openLocalLeaveConfirm(): void {
  if (modalOpen || (playContext.kind !== "local" && playContext.kind !== "solo")) return;
  const solo = playContext.kind === "solo";
  const content = make("div", "modal-content");
  content.append(
    make("span", "modal-kicker", solo ? "Single player" : "Local mode"),
    make("h2", "modal-title", "Back to menu?"),
    make("p", "modal-text", "The current board and undo history will be lost."),
  );
  const actions = make("div", "modal-actions");
  actions.append(
    makeButton("btn btn-primary", "Back to menu", () => leaveCurrentSession()),
    makeButton("btn btn-secondary", "Keep playing", () => closeModal()),
  );
  content.appendChild(actions);
  openModal(content, { dismissible: true, label: "Back to menu" });
}

function leaveCurrentSession(): void {
  const context = playContext;
  cancelComputerMove();
  playContext = { kind: "home" };
  waitingForHost = false;
  onlineCanUndo = false;
  mode = null;
  if (context.kind === "online") {
    try {
      context.link.close();
    } catch {
      // The connection may already be gone.
    }
  }
  closePopover();
  closeModal();
  clearToast();
  hideTurnBanner();
  history = [];
  game = createInitialState(CONFIG);
  cancelScoringAnimation();
  cancelPendingSetup();
  render();
  showHome();
}

function openDisconnectedModal(message: string): void {
  const content = make("div", "modal-content");
  content.append(
    make("span", "modal-kicker", "Online match"),
    make("h2", "modal-title", "Match ended"),
    make("p", "modal-text", message),
  );
  const actions = make("div", "modal-actions");
  actions.appendChild(makeButton("btn btn-primary", "Back to menu", () => leaveCurrentSession()));
  content.appendChild(actions);
  openModal(content, { dismissible: false, label: "Match ended" });
}

function handleConnectionLost(message: string): void {
  waitingForHost = false;
  mode = null;
  closePopover();
  cancelScoringAnimation();
  render();
  openDisconnectedModal(message);
}

function broadcastHostState(effect: MatchEffect): void {
  if (playContext.kind !== "online" || playContext.role !== "host") return;
  playContext.link.send({
    t: "state",
    state: game,
    canUndo: history.length > 0,
    effect,
  });
}

function handleClientMessage(message: ClientGameMessage): void {
  if (!isHost()) return;
  switch (message.t) {
    case "action":
      performAction(message.action, { fromRemote: true });
      break;
    case "undo":
      if (history.length === 0) broadcastHostState({ kind: "sync" });
      else undoLast();
      break;
    case "reset":
      resetGame();
      break;
  }
}

function handleHostMessage(message: HostGameMessage): void {
  if (!isGuest()) return;
  if (message.t === "state") {
    applyRemoteState(message);
    return;
  }
  if (message.t === "reject") {
    showToast(message.error, { kind: "error", durationMs: CONFIG.ui.toastMs + 700 });
  }
}

function applyRemoteState(message: StateMessage): void {
  if (!isGuest()) return;
  waitingForHost = false;
  onlineCanUndo = message.canUndo;
  const effect = message.effect;

  if (effect.kind === "action") {
    const before = game;
    closePopover();
    closeModal();
    clearToast();
    hideTurnBanner();
    mode = null;
    game = message.state;
    const scoringEvent = effect.events.find(
      (event): event is RoundScoredEvent => event.type === "roundScored",
    );
    const animateScoring =
      scoringEvent !== undefined &&
      roundChangesZoneValues(before, message.state);
    if (animateScoring && scoringEvent) {
      displayScores = { top: scoringEvent.scoresBefore.top, bottom: scoringEvent.scoresBefore.bottom };
      displayRound = scoringEvent.round;
    } else {
      cancelScoringAnimation();
    }
    updateZoneBonusPops(before, game);
    if (animateScoring && scoringEvent) {
      startScoringAnimation(scoringEvent, before, message.state, () => {
        handleResult(
          { state: game, events: effect.events, combat: effect.combat },
          { skipCombatToast: true },
        );
      });
    }
    render();
    if (animateScoring && scoringEvent) {
      if (effect.combat) showCombatToast(effect.combat);
    } else {
      handleResult({ state: game, events: effect.events, combat: effect.combat });
    }
    return;
  }

  game = message.state;
  cancelScoringAnimation();
  closePopover();
  hideTurnBanner();
  mode = null;

  if (effect.kind === "undo") {
    closeModal();
    clearToast();
    render();
    showToast("Manoeuvre undone.", { kind: "info" });
  } else if (effect.kind === "reset") {
    closeModal();
    clearToast();
    render();
    showTurnBanner(game.currentPlayer);
  } else {
    render();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Game flow
// ─────────────────────────────────────────────────────────────────────────────

function handleResult(
  result: Pick<SuccessfulActionResult, "state" | "events" | "combat">,
  options: { skipCombatToast?: boolean } = {},
): void {
  const turnStarted = result.events.find(
    (event): event is Extract<GameEvent, { type: "turnStarted" }> =>
      event.type === "turnStarted",
  );
  const autoPassed = result.events.find(
    (event): event is Extract<GameEvent, { type: "autoPassed" }> =>
      event.type === "autoPassed",
  );

  if (result.state.winner !== null) {
    openGameOverModal(result.state.winner);
    return;
  }

  if (!options.skipCombatToast && result.combat) {
    showCombatToast(result.combat);
  } else if (autoPassed) {
    showToast(
      `${playerLabel(autoPassed.player)} has no legal manoeuvres left — turn skipped.`,
      { kind: "info", durationMs: CONFIG.ui.toastMs + 500 },
    );
  }

  if (turnStarted) showTurnBanner(turnStarted.player);
}

function buildComputerMoveHighlight(
  action: Manoeuvre,
  before: GameState,
  after: GameState,
): ComputerMoveHighlight {
  const fromCells = new Set<string>();
  const toCells = new Set<string>();
  const slides: ComputerMoveSlide[] = [];
  let description = "Computer made a manoeuvre.";

  const addTokenCell = (token: ActionToken | undefined, cells: Set<string>): void => {
    const coord = token ? tokenCoord(token) : null;
    if (coord) cells.add(coordKey(coord));
  };

  switch (action.kind) {
    case "pawnMove": {
      const pawn = findPawn(before, action.pawnId);
      if (pawn) {
        const fromKey = coordKey(pawn);
        fromCells.add(fromKey);
        slides.push({ pieceId: pawn.id, kind: "pawn", fromKey });
      }
      toCells.add(coordKey(action.to));
      description = "Computer moved a pawn.";
      break;
    }

    case "tokenActivate": {
      const pawn = findPawn(before, action.pawnId);
      const token = findToken(before, action.tokenId);
      const tokenName = token ? CONFIG.tokens[token.type].name : "";
      if (pawn) fromCells.add(coordKey(pawn));
      addTokenCell(token, toCells);

      if (token?.type === "charge") {
        description = "Computer used Charge on a pawn.";
      } else if (token?.type === "split") {
        if (action.to) toCells.add(coordKey(action.to));
        description = "Computer split a pawn.";
      } else if (token?.type === "attack") {
        const target =
          (action.targetPawnId ? findPawn(before, action.targetPawnId) : undefined) ??
          (action.targetPawnId ? findPawn(after, action.targetPawnId) : undefined);
        if (target) toCells.add(coordKey(target));
        description = "Computer attacked with a pawn.";
      } else {
        description = tokenName ? `Computer used ${tokenName}.` : "Computer activated a token.";
      }
      break;
    }

    case "tokenPlace": {
      const token = findToken(before, action.tokenId) ?? findToken(after, action.tokenId);
      const tokenName = token ? CONFIG.tokens[token.type].name : "";
      toCells.add(coordKey(action.to));
      description = tokenName
        ? `Computer placed ${articleFor(tokenName)} ${tokenName} token.`
        : "Computer placed a token.";
      break;
    }

    case "tokenStep": {
      const token = findToken(before, action.tokenId);
      const coord = token ? tokenCoord(token) : null;
      if (token && coord) {
        const fromKey = coordKey(coord);
        fromCells.add(fromKey);
        slides.push({ pieceId: token.id, kind: "token", fromKey });
      }
      toCells.add(coordKey(action.to));
      const tokenName = token ? CONFIG.tokens[token.type].name : "";
      description = tokenName
        ? `Computer moved ${articleFor(tokenName)} ${tokenName} token.`
        : "Computer moved a token.";
      break;
    }

    case "tokenFlip": {
      const token = findToken(before, action.tokenId) ?? findToken(after, action.tokenId);
      addTokenCell(token, toCells);
      const tokenName = token ? CONFIG.tokens[token.type].name : "";
      description = tokenName
        ? `Computer flipped ${articleFor(tokenName)} ${tokenName} token.`
        : "Computer flipped a token.";
      break;
    }

    case "tokenSwap": {
      for (const tokenId of [action.tokenId, action.withTokenId]) {
        const token = findToken(before, tokenId);
        const coord = token ? tokenCoord(token) : null;
        if (!token || !coord) continue;
        const fromKey = coordKey(coord);
        toCells.add(fromKey);
        slides.push({ pieceId: token.id, kind: "token", fromKey });
      }
      description = "Computer inverted two tokens.";
      break;
    }
  }

  return { fromCells, toCells, slides, description };
}

function clearComputerMoveHighlight(): void {
  if (lastComputerMoveTimer !== undefined) {
    window.clearTimeout(lastComputerMoveTimer);
    lastComputerMoveTimer = undefined;
  }
  lastComputerMove = null;
}

function startComputerMoveHighlight(highlight: ComputerMoveHighlight): void {
  clearComputerMoveHighlight();
  lastComputerMove = highlight;
  lastComputerMoveTimer = window.setTimeout(() => {
    lastComputerMoveTimer = undefined;
    lastComputerMove = null;
    // Avoid rebuilding the board mid-scoring-animation; the animation's
    // final render will pick up the cleared highlight.
    if (!scoringActive) render();
  }, CONFIG.ui.computerMoveHighlightMs);
}

/** Slide moved pawns/tokens from their previous cell to the new one (transform-free so board rotation still works). */
function animateComputerMoveSlides(highlight: ComputerMoveHighlight): void {
  if (highlight.slides.length === 0) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  for (const slide of highlight.slides) {
    const pieceSelector = slide.kind === "pawn" ? ".pawn" : ".action-token";
    const piece = board.querySelector<HTMLElement>(
      `${pieceSelector}[data-piece-id="${slide.pieceId}"]`,
    );
    const fromCell = board.querySelector<HTMLElement>(
      `.cell[data-cell-key="${slide.fromKey}"]`,
    );
    const toCell = piece?.closest<HTMLElement>(".cell") ?? null;
    if (!piece || !fromCell || !toCell) continue;
    if (typeof piece.animate !== "function") continue;
    const dx = fromCell.offsetLeft - toCell.offsetLeft;
    const dy = fromCell.offsetTop - toCell.offsetTop;
    if (dx === 0 && dy === 0) continue;
    piece.animate(
      [{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }],
      { duration: 280, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" },
    );
  }
}

function cancelComputerMove(): void {
  if (computerTimer !== undefined) {
    window.clearTimeout(computerTimer);
    computerTimer = undefined;
  }
  computerToken += 1;
  computerThinking = false;
  clearComputerMoveHighlight();
}

/**
 * In single-player mode, queue the computer's next manoeuvre whenever it is
 * the computer's turn. Applying a manoeuvre calls this again, so a full turn
 * of two manoeuvres (and any turn that starts after the human's move) is
 * played one step at a time with a re-render in between.
 */
function scheduleComputerMoveIfNeeded(delayMs: number = AI_CONFIG.moveDelayMs): void {
  if (playContext.kind !== "solo") return;
  if (scoringActive) return;
  if (game.winner !== null) return;
  if (game.currentPlayer !== playContext.computerSide) return;
  if (computerTimer !== undefined) return;

  const token = ++computerToken;
  computerThinking = true;
  render();

  const run = (): void => {
    computerTimer = undefined;
    if (token !== computerToken) return;
    if (
      playContext.kind !== "solo" ||
      scoringActive ||
      game.winner !== null ||
      game.currentPlayer !== playContext.computerSide
    ) {
      computerThinking = false;
      render();
      return;
    }
    // A confirmation dialog is open: wait for it to be dismissed instead of
    // moving behind it.
    if (modalOpen) {
      computerTimer = window.setTimeout(run, AI_CONFIG.moveDelayMs);
      return;
    }
    const result = chooseComputerMove(game, CONFIG, {
      maxDepth: AI_CONFIG.maxDepth,
      timeBudgetMs: AI_CONFIG.timeBudgetMs,
      temperature: AI_CONFIG.temperature,
      weights: AI_CONFIG.weights,
    });
    if (token !== computerToken) return;
    computerThinking = false;
    if (!result.move) {
      render();
      return;
    }
    performAction(result.move, { fromComputer: true });
  };

  computerTimer = window.setTimeout(run, delayMs);
}

function performAction(
  action: Manoeuvre,
  options: { fromRemote?: boolean; fromComputer?: boolean } = {},
): void {
  const fromRemote = options.fromRemote === true;
  const fromComputer = options.fromComputer === true;
  const context = playContext;
  if (scoringActive) return;

  if (!fromRemote && !fromComputer) {
    if (modalOpen || game.winner !== null) return;
    if (context.kind === "online" && context.side !== game.currentPlayer) {
      showToast(`Waiting for ${playerLabel(game.currentPlayer)}…`, { kind: "info" });
      return;
    }
    if (context.kind === "online" && waitingForHost) return;
    if (context.kind === "solo" && (context.humanSide !== game.currentPlayer || computerThinking)) {
      return;
    }

    if (context.kind === "online" && context.role === "guest") {
      waitingForHost = true;
      closePopover();
      clearToast();
      hideTurnBanner();
      mode = null;
      render();
      context.link.send({ t: "action", action });
      return;
    }
  }

  const before = game;
  const result = applyAction(game, action, CONFIG);
  if (!result.ok) {
    if (fromRemote) {
      if (context.kind === "online" && context.role === "host") {
        context.link.send({ t: "reject", error: result.error });
        context.link.send({
          t: "state",
          state: game,
          canUndo: history.length > 0,
          effect: { kind: "sync" },
        });
      }
    } else if (fromComputer) {
      showToast("The computer could not make a move.", { kind: "error" });
    } else {
      showToast(result.error, { kind: "error" });
    }
    return;
  }

  closePopover();
  if (fromRemote) closeModal();
  // Let a battle report finish its own timer while the computer plays its
  // next manoeuvre; a new combat report replaces it, and game-over dialogs
  // clear the toast themselves. Other notices are cleared as usual.
  const keepCombatToast =
    fromComputer && toastHost.querySelector(".toast-combat") !== null;
  if (!keepCombatToast) clearToast();
  hideTurnBanner();
  mode = null;
  waitingForHost = false;
  game = result.state;
  history.push(before);
  if (history.length > CONFIG.ui.historyLimit) {
    history.splice(0, history.length - CONFIG.ui.historyLimit);
  }

  const scoringEvent = result.events.find(
    (event): event is RoundScoredEvent => event.type === "roundScored",
  );
  const animateScoring =
    scoringEvent !== undefined &&
    roundChangesZoneValues(before, result.state);
  if (animateScoring && scoringEvent) {
    displayScores = {
      top: scoringEvent.scoresBefore.top,
      bottom: scoringEvent.scoresBefore.bottom,
    };
    displayRound = scoringEvent.round;
  } else {
    syncScoreDisplayFromGame();
  }
  updateZoneBonusPops(before, game);

  let shownComputerMove: ComputerMoveHighlight | null = null;
  if (fromComputer) {
    if (result.state.winner === null) {
      shownComputerMove = buildComputerMoveHighlight(action, before, result.state);
      startComputerMoveHighlight(shownComputerMove);
    } else {
      clearComputerMoveHighlight();
    }
  } else {
    clearComputerMoveHighlight();
  }

  const nextComputerDelay = fromComputer
    ? CONFIG.ui.computerMoveHighlightMs
    : AI_CONFIG.moveDelayMs;
  if (animateScoring && scoringEvent) {
    startScoringAnimation(scoringEvent, before, result.state, () => {
      handleResult(result, { skipCombatToast: true });
      scheduleComputerMoveIfNeeded(nextComputerDelay);
    });
  }

  render();
  broadcastHostState({ kind: "action", events: result.events, combat: result.combat });

  if (shownComputerMove) {
    const autoPassed = result.events.some((event) => event.type === "autoPassed");
    if (result.combat === null && !autoPassed && toastHost.childElementCount === 0) {
      showToast(shownComputerMove.description, {
        kind: "info",
        durationMs: CONFIG.ui.computerMoveHighlightMs,
      });
    }
    animateComputerMoveSlides(shownComputerMove);
  }

  if (animateScoring && scoringEvent) {
    if (result.combat) showCombatToast(result.combat);
  } else {
    handleResult(result);
    scheduleComputerMoveIfNeeded(nextComputerDelay);
  }
}

function resetGame(): void {
  if (scoringActive) return;
  const context = playContext;

  if (context.kind === "online" && context.role === "guest") {
    if (waitingForHost) return;
    waitingForHost = true;
    closePopover();
    closeModal();
    clearToast();
    hideTurnBanner();
    mode = null;
    render();
    context.link.send({ t: "reset" });
    return;
  }

  cancelComputerMove();
  closePopover();
  closeModal();
  clearToast();
  hideTurnBanner();
  mode = null;
  waitingForHost = false;
  onlineCanUndo = false;
  history = [];
  game = createInitialState(CONFIG);
  cancelScoringAnimation();
  render();
  showTurnBanner(game.currentPlayer);
  broadcastHostState({ kind: "reset" });
  scheduleComputerMoveIfNeeded();
}

function undoLast(): void {
  if (scoringActive) return;
  const context = playContext;

  if (context.kind === "online" && context.role === "guest") {
    if (waitingForHost || !onlineCanUndo) return;
    waitingForHost = true;
    closePopover();
    closeModal();
    clearToast();
    hideTurnBanner();
    mode = null;
    render();
    context.link.send({ t: "undo" });
    return;
  }

  if (context.kind === "solo") {
    cancelComputerMove();
    if (history.length === 0) return;
    // Roll back to the start of the human's most recent turn, undoing both
    // the computer's reply and any manoeuvres the human had already made in
    // the current turn, so the computer does not immediately replay its move.
    let previous = history.pop();
    while (
      history.length > 0 &&
      previous !== undefined &&
      !(
        previous.currentPlayer === context.humanSide &&
        previous.manoeuvresLeft === CONFIG.rules.manoeuvresPerTurn &&
        previous.winner === null
      )
    ) {
      previous = history.pop();
    }
    if (!previous) return;
    closePopover();
    closeModal();
    clearToast();
    hideTurnBanner();
    mode = null;
    game = previous;
    cancelScoringAnimation();
    render();
    showToast("Turn rolled back.", { kind: "info" });
    scheduleComputerMoveIfNeeded();
    return;
  }

  const previous = history.pop();
  if (!previous) return;
  closePopover();
  closeModal();
  clearToast();
  hideTurnBanner();
  mode = null;
  game = previous;
  cancelScoringAnimation();
  render();
  showToast("Manoeuvre undone.", { kind: "info" });
  broadcastHostState({ kind: "undo" });
}

function cancelMode(): void {
  if (mode === null || scoringActive) return;
  mode = null;
  hideTurnBanner();
  render();
}

// ─────────────────────────────────────────────────────────────────────────────
//  Interaction handlers
// ─────────────────────────────────────────────────────────────────────────────

function rejectTarget(): void {
  showToast("Choose a highlighted option.", { kind: "error" });
}

function selectHandToken(token: ActionToken): void {
  if (modalOpen || scoringActive || game.winner !== null) return;
  if (playContext.kind === "online" && (playContext.side !== game.currentPlayer || waitingForHost)) {
    return;
  }
  if (
    playContext.kind === "solo" &&
    (playContext.humanSide !== game.currentPlayer || computerThinking)
  ) {
    return;
  }
  if (token.owner !== game.currentPlayer) return;
  hideTurnBanner();

  if (mode?.kind === "tokenPlace" && mode.tokenId === token.id) {
    mode = null;
    render();
    return;
  }

  const cells = getPlacementCells(game, token.id, CONFIG);
  if (cells.length === 0) {
    showToast("There is no empty action cell for this token.", { kind: "error" });
    return;
  }

  closePopover();
  mode = { kind: "tokenPlace", tokenId: token.id };
  render();
}

function handleHandClick(event: MouseEvent): void {
  const target = event.target;
  if (!(target instanceof Element) || modalOpen || scoringActive || game.winner !== null) return;
  if (playContext.kind === "online" && (playContext.side !== game.currentPlayer || waitingForHost)) {
    return;
  }
  if (
    playContext.kind === "solo" &&
    (playContext.humanSide !== game.currentPlayer || computerThinking)
  ) {
    return;
  }
  const button = target.closest<HTMLButtonElement>(".hand-token");
  if (!button || button.disabled) return;
  const tokenId = button.dataset.tokenId;
  if (!tokenId) return;
  const token = findToken(game, tokenId);
  if (token) selectHandToken(token);
}

function handleBoardClick(event: MouseEvent): void {
  const target = event.target;
  if (!(target instanceof Element) || modalOpen || scoringActive || game.winner !== null) return;
  if (playContext.kind === "online") {
    if (playContext.side !== game.currentPlayer) {
      showToast(`Waiting for ${playerLabel(game.currentPlayer)}…`, { kind: "info" });
      return;
    }
    if (waitingForHost) return;
  }
  if (
    playContext.kind === "solo" &&
    (playContext.humanSide !== game.currentPlayer || computerThinking)
  ) {
    showToast("Computer is thinking…", { kind: "info" });
    return;
  }
  const cell = target.closest<HTMLButtonElement>(".cell");
  if (!cell || !board.contains(cell)) return;

  hideTurnBanner();

  const row = Number(cell.dataset.row);
  const col = Number(cell.dataset.col);
  const coord: Coord = { row, col };
  const key = coordKey(coord);
  const clickedPawn = getPawnAt(game, row, col);
  const clickedToken = getTokenAt(game, row, col);

  if (mode) {
    const view = buildModeView(mode);
    switch (mode.kind) {
      case "pawnStep":
        if (view.targetCells.has(key)) {
          performAction({ kind: "pawnMove", pawnId: mode.pawnId, to: coord });
        } else {
          rejectTarget();
        }
        return;
      case "tokenSplit":
        if (view.targetCells.has(key)) {
          performAction({
            kind: "tokenActivate",
            pawnId: mode.pawnId,
            tokenId: mode.tokenId,
            to: coord,
          });
        } else {
          rejectTarget();
        }
        return;
      case "tokenPlace":
        if (view.targetCells.has(key)) {
          performAction({ kind: "tokenPlace", tokenId: mode.tokenId, to: coord });
        } else {
          rejectTarget();
        }
        return;
      case "tokenStep":
        if (view.targetCells.has(key)) {
          performAction({ kind: "tokenStep", tokenId: mode.tokenId, to: coord });
        } else {
          rejectTarget();
        }
        return;
      case "tokenAttack":
        if (clickedPawn && view.targetPawnIds.has(clickedPawn.id)) {
          performAction({
            kind: "tokenActivate",
            pawnId: mode.pawnId,
            tokenId: mode.tokenId,
            targetPawnId: clickedPawn.id,
          });
        } else {
          rejectTarget();
        }
        return;
      case "tokenSwap":
        if (clickedToken && view.targetTokenIds.has(clickedToken.id)) {
          performAction({
            kind: "tokenSwap",
            tokenId: mode.tokenId,
            withTokenId: clickedToken.id,
          });
        } else {
          rejectTarget();
        }
        return;
    }
  }

  if (clickedPawn) {
    if (clickedPawn.owner !== game.currentPlayer) {
      showToast(`That pawn belongs to ${playerLabel(clickedPawn.owner)}.`, { kind: "error" });
      return;
    }
    openPawnMenu(clickedPawn, anchorRect(cell, ".pawn"));
    return;
  }

  if (clickedToken) {
    if (clickedToken.owner !== game.currentPlayer) {
      showToast(`That token belongs to ${playerLabel(clickedToken.owner)}.`, { kind: "error" });
      return;
    }
    openTokenMenu(clickedToken, anchorRect(cell, ".action-token"));
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Layout
// ─────────────────────────────────────────────────────────────────────────────

function fitBoard(): void {
  fitFrame = 0;
  const availableWidth = boardSlot.clientWidth;
  const availableHeight = boardSlot.clientHeight;
  const size = Math.max(
    0,
    Math.floor(Math.min(availableWidth, availableHeight, CONFIG.ui.maxBoardPx)),
  );
  board.style.setProperty("--board-size", `${size}px`);
}

function scheduleFit(): void {
  if (fitFrame !== 0) return;
  fitFrame = requestAnimationFrame(fitBoard);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Wiring
// ─────────────────────────────────────────────────────────────────────────────

function bindEvents(): void {
  undoBtn.addEventListener("click", () => {
    if (modalOpen || popoverOpen || scoringActive) return;
    undoLast();
  });
  resetBtn.addEventListener("click", () => {
    if (modalOpen || popoverOpen || scoringActive) return;
    openResetConfirm();
  });
  leaveMatchBtn.addEventListener("click", () => {
    if (modalOpen || popoverOpen || scoringActive) return;
    if (playContext.kind === "local" || playContext.kind === "solo") openLocalLeaveConfirm();
    else openLeaveConfirm();
  });
  cancelBtn.addEventListener("click", cancelMode);
  board.addEventListener("click", handleBoardClick);
  topHandSection.addEventListener("click", handleHandClick);
  bottomHandSection.addEventListener("click", handleHandClick);
  popoverScrim.addEventListener("click", closePopover);
  modalLayer.addEventListener("click", (event) => {
    if (event.target === modalLayer && modalDismissible) closeModal();
  });
  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (popoverOpen) {
      closePopover();
    } else if (modalOpen) {
      if (modalDismissible) closeModal();
    } else if (mode !== null) {
      cancelMode();
    }
  });
  window.addEventListener("resize", () => {
    closePopover();
    scheduleFit();
  });
  window.addEventListener("pagehide", () => {
    if (playContext.kind !== "online") return;
    try {
      // Tell the other player before the tab goes away.
      playContext.link.close();
    } catch {
      // The page is going away regardless.
    }
  });
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    // Coming back from the back/forward cache: any online session was closed on pagehide.
    if (playContext.kind === "online") {
      handleConnectionLost("The match ended when this page was left.");
    } else if (pendingHost || pendingAttempt) {
      showHome();
    }
  });
}

function initialJoinPrefill(): string {
  try {
    const raw = new URLSearchParams(window.location.search).get("join");
    if (!raw) return "";
    return normalizeMatchCode(raw).slice(0, MATCH_CODE_LENGTH);
  } catch {
    return "";
  }
}

function init(): void {
  applyTheme(CONFIG);
  undoBtn.innerHTML = ICONS.undo;
  resetBtn.innerHTML = ICONS.restart;
  topHandLabel.textContent = `${playerLabel("top")} hand`;
  bottomHandLabel.textContent = `${playerLabel("bottom")} hand`;
  topScoreLabel.textContent = playerLabel("top");
  bottomScoreLabel.textContent = playerLabel("bottom");
  topHandSection.setAttribute("aria-label", `${playerLabel("top")} player's hand`);
  bottomHandSection.setAttribute("aria-label", `${playerLabel("bottom")} player's hand`);
  bindEvents();
  render();
  showHome({ prefillCode: initialJoinPrefill() });

  const observer = new ResizeObserver(() => scheduleFit());
  observer.observe(boardSlot);
  observer.observe(app);

  if (document.fonts) {
    void document.fonts.ready.then(() => scheduleFit());
  }
}

init();
