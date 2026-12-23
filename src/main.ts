import { chooseComputerMove } from "./ai.ts";
import { AI_CONFIG, CONFIG, otherPlayer } from "./config.ts";
import {
  applyMove,
  coordKey,
  createInitialState,
  findPawn,
  getAdjacentEnemies,
  getApTrackCells,
  getApStackAt,
  getBoardZone,
  getChargeGainForAp,
  getDefaultApSpend,
  getPawnApAccess,
  getPawnAt,
  getRegularMoveTargets,
  getShiftTargets,
  getSplitTargets,
  getTrackPosition,
  getZoneController,
  getZoneCount,
  getZoneCoords,
  getZoneValue,
  previewAttack,
  type ApplyResult,
  type CombatReport,
  type CombatantReport,
  type GameEvent,
  type GameMove,
  type PawnApAccess,
} from "./engine.ts";
import { ACTION_ICONS, ICONS } from "./icons.ts";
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
  SIDE_TAKEN_ERROR,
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
import { PLAYER_IDS } from "./types.ts";
import type {
  ApSpend,
  ApStack,
  Coord,
  GameState,
  Pawn,
  PlayerId,
  Winner,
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
const moveIndicator = requireElement<HTMLSpanElement>("#moveIndicator");
const shiftIndicator = requireElement<HTMLSpanElement>("#shiftIndicator");
const actionIndicator = requireElement<HTMLSpanElement>("#actionIndicator");
const moveIndicatorIcon = requireElement<HTMLSpanElement>("#moveIndicatorIcon");
const shiftIndicatorIcon = requireElement<HTMLSpanElement>("#shiftIndicatorIcon");
const actionIndicatorIcon = requireElement<HTMLSpanElement>("#actionIndicatorIcon");
const endTurnBtn = requireElement<HTMLButtonElement>("#endTurnBtn");
const hintText = requireElement<HTMLParagraphElement>("#hintText");
const cancelBtn = requireElement<HTMLButtonElement>("#cancelBtn");
const boardSlot = requireElement<HTMLElement>("#boardSlot");
const board = requireElement<HTMLDivElement>("#board");
const turnBanner = requireElement<HTMLDivElement>("#turnBanner");
const turnBannerTitle = requireElement<HTMLElement>("#turnBannerTitle");
const turnBannerSub = requireElement<HTMLSpanElement>("#turnBannerSub");
const toastHost = requireElement<HTMLDivElement>("#toastHost");
const popoverLayer = requireElement<HTMLDivElement>("#popoverLayer");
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
  | { kind: "pawn"; pawnId: string }
  | { kind: "apShift"; from: Coord }
  | { kind: "attackTarget"; pawnId: string }
  | { kind: "splitTarget"; pawnId: string };

type ActionKind = "charge" | "attack" | "split";

interface SpendState {
  action: ActionKind;
  pawnId: string;
  targetPawnId?: string;
  to?: Coord;
  ap: ApSpend;
}

type SuccessfulActionResult = Extract<ApplyResult, { ok: true }>;

interface ModeView {
  targetCells: Set<string>;
  blockedCells: Set<string>;
  apCells: Set<string>;
  sourceCellKey: string | null;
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
  owner: PlayerId;
  compact?: boolean;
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
  pieceId?: string;
  kind: "pawn" | "ap";
  fromKey: string;
  toKey: string;
}

/** Visual trace of the computer's latest move, shown briefly after it lands. */
interface ComputerMoveHighlight {
  /** Cells the acting piece left (drawn with a dashed outline). */
  fromCells: Set<string>;
  /** Destination, target or affected cells (drawn with a bright ring). */
  toCells: Set<string>;
  slides: ComputerMoveSlide[];
  description: string;
}

let game: GameState = createInitialState(CONFIG);
let mode: Mode | null = null;
let spendState: SpendState | null = null;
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
/** The computer move currently highlighted on the board, if any. */
let lastComputerMove: ComputerMoveHighlight | null = null;
/** Pending timer that clears the computer-move highlight and re-renders. */
let lastComputerMoveTimer: number | undefined;

/** Scores shown in the HUD; may lag behind game.scores during the scoring animation. */
let displayScores: Record<PlayerId, number> = { top: 0, bottom: 0 };
/** Round number shown in the HUD; held on the old round until start-of-turn scoring shows the new one. */
let displayRound = 1;
/** True while a start-of-turn scoring or end-of-round zone animation is running. */
let scoringActive = false;
let scoringTimer: number | undefined;
let scoringToken = 0;
/** Hint text shown while scoring input is locked. */
let scoringHint = "Scoring…";
/** Zones whose value grew from the latest kill bonus (zoneIndex -> previous circle count). */
let zoneBonusPops = new Map<number, number>();
let zoneBonusPopTimer: number | undefined;
/** Zone badge values held during the scoring/round animation; null shows live state. */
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

function playerLabel(player: PlayerId): string {
  return CONFIG.players[player].label;
}

function isHost(): boolean {
  return playContext.kind === "online" && playContext.role === "host";
}

function isGuest(): boolean {
  return playContext.kind === "online" && playContext.role === "guest";
}

/** The history entry at the start of the human's most recent turn, if any. */
function soloRollbackIndex(): number {
  if (playContext.kind !== "solo") return -1;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const previous = history[index];
    if (
      previous &&
      previous.currentPlayer === playContext.humanSide &&
      previous.movesLeft === CONFIG.rules.movesPerTurn &&
      previous.shiftsLeft === CONFIG.rules.shiftsPerTurn &&
      previous.actionsLeft === CONFIG.rules.actionsPerTurn &&
      previous.winner === null
    ) {
      return index;
    }
  }
  return -1;
}

/** History is local on the host (and in pass-and-play); the guest gets a flag from the host. */
function hasUndoAvailable(): boolean {
  if (isGuest()) return onlineCanUndo;
  if (playContext.kind === "solo") return soloRollbackIndex() >= 0;
  return history.length > 0;
}

function guestIsWaiting(): boolean {
  return isGuest() && waitingForHost;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function totalApForPawn(pawn: Pawn): number {
  const access = getPawnApAccess(game, pawn, CONFIG);
  return access.rowCount + access.colCount;
}

function pawnApCellKeySet(pawn: Pawn): Set<string> {
  const access = getPawnApAccess(game, pawn, CONFIG);
  return new Set([coordKey(access.rowCell), coordKey(access.colCell)]);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Targeting / instruction state
// ─────────────────────────────────────────────────────────────────────────────

function emptyModeView(hint: string): ModeView {
  return {
    targetCells: new Set<string>(),
    blockedCells: new Set<string>(),
    apCells: new Set<string>(),
    sourceCellKey: null,
    hint,
  };
}

function buildModeView(activeMode: Mode): ModeView {
  if (activeMode.kind === "pawn") {
    const pawn = findPawn(game, activeMode.pawnId);
    if (!pawn) return emptyModeView("Choose a highlighted cell.");
    const moveTargets =
      game.movesLeft > 0
        ? new Set(getRegularMoveTargets(game, pawn.id, CONFIG).map(coordKey))
        : new Set<string>();
    return {
      targetCells: moveTargets,
      blockedCells: new Set<string>(),
      apCells: pawnApCellKeySet(pawn),
      sourceCellKey: coordKey(pawn),
      hint:
        game.movesLeft > 0
          ? "Tap a highlighted cell to move, or choose a pawn action."
          : "Move already used — choose a pawn action or End Turn.",
    };
  }

  if (activeMode.kind === "apShift") {
    const stack = game.apStacks.find(
      (item) => item.row === activeMode.from.row && item.col === activeMode.from.col,
    );
    if (!stack) return emptyModeView("Choose an AP stack.");
    const targets = getShiftTargets(game, activeMode.from, CONFIG);
    return {
      targetCells: new Set(targets.legal.map(coordKey)),
      blockedCells: new Set(targets.blocked.map(coordKey)),
      apCells: new Set<string>(),
      sourceCellKey: coordKey(activeMode.from),
      hint: "Shift AP: tap a highlighted track cell. Disabled cells cannot hold this stack.",
    };
  }

  const pawn = findPawn(game, activeMode.pawnId);
  if (!pawn) return emptyModeView("Choose a highlighted target.");

  if (activeMode.kind === "attackTarget") {
    const targetCells = new Set(
      getAdjacentEnemies(game, pawn.id).map((enemy) => coordKey(enemy)),
    );
    return {
      targetCells,
      blockedCells: new Set<string>(),
      apCells: pawnApCellKeySet(pawn),
      sourceCellKey: coordKey(pawn),
      hint: "Attack: tap a highlighted adjacent enemy pawn.",
    };
  }

  return {
    targetCells: new Set(getSplitTargets(game, pawn.id, CONFIG).map(coordKey)),
    blockedCells: new Set<string>(),
    apCells: pawnApCellKeySet(pawn),
    sourceCellKey: coordKey(pawn),
    hint: "Split: tap a highlighted adjacent cell for the new pawn.",
  };
}

/** Highlight the acting pawn, any chosen target and the AP spend cells. */
function buildSpendView(current: SpendState): ModeView {
  const pawn = findPawn(game, current.pawnId);
  if (!pawn) return emptyModeView("Choose a pawn.");
  let targetKey: string | null = null;
  if (current.action === "attack" && current.targetPawnId) {
    const target = findPawn(game, current.targetPawnId);
    if (target) targetKey = coordKey(target);
  } else if (current.action === "split" && current.to) {
    targetKey = coordKey(current.to);
  }
  return {
    targetCells: new Set(targetKey ? [targetKey] : []),
    blockedCells: new Set<string>(),
    apCells: new Set<string>(),
    sourceCellKey: coordKey(pawn),
    hint: "Adjust AP on the highlighted cells, then confirm.",
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Rendering
// ─────────────────────────────────────────────────────────────────────────────

function cellAriaLabel(
  coord: Coord,
  kind: "board" | "action",
  pawn: Pawn | undefined,
  stack: ApStack | undefined,
): string {
  let position: string;
  if (kind === "board") {
    position = `Board cell, row ${coord.row}, column ${coord.col}`;
  } else {
    const track = getTrackPosition(coord, CONFIG);
    position = track
      ? `${playerLabel(track.owner)} ${track.axis === "row" ? "row" : "column"} AP track, cell ${track.index + 1}`
      : "Action cell";
  }

  if (pawn) {
    return `${position}: ${playerLabel(pawn.owner)} pawn with ${pawn.charges} ${pluralize(pawn.charges, "charge")}.`;
  }
  if (stack) {
    const track = getTrackPosition(coord, CONFIG);
    const expiring = track?.index === CONFIG.boardSize - 1;
    return `${position}: ${playerLabel(stack.owner)} AP stack with ${stack.count} AP${expiring ? ", expires next turn" : ""}.`;
  }
  return `${position}, empty.`;
}

function makePawnElement(pawn: Pawn): HTMLSpanElement {
  const pawnEl = make("span", `pawn player-${pawn.owner}`);
  pawnEl.dataset.pieceId = pawn.id;
  if (game.changedPawnIds.includes(pawn.id)) pawnEl.classList.add("is-changed");
  if (pawn.charges >= 10) pawnEl.classList.add("has-wide-number");
  pawnEl.setAttribute("aria-hidden", "true");
  pawnEl.appendChild(make("span", "pawn-charge", String(pawn.charges)));
  return pawnEl;
}

function makeApStackElement(stack: ApStack, expiring: boolean): HTMLSpanElement {
  const stackEl = make("span", `ap-stack player-${stack.owner}`);
  stackEl.dataset.stackKey = coordKey(stack);
  if (expiring) stackEl.classList.add("is-expiring-soon");
  stackEl.setAttribute("aria-hidden", "true");
  for (let index = stack.count - 1; index >= 1; index -= 1) {
    const under = make("span", "ap-chip is-under");
    under.style.setProperty("--under-index", String(index));
    stackEl.appendChild(under);
  }
  const top = make("span", "ap-chip is-top");
  top.appendChild(make("span", "ap-count", String(stack.count)));
  stackEl.appendChild(top);
  return stackEl;
}

function spendTrackName(axis: "row" | "col"): string {
  return axis === "row" ? "row" : "column";
}

function spendReadoutLabel(axis: "row" | "col", selected: number, max: number): string {
  return `${selected} of ${max} ${spendTrackName(axis)}-track AP selected`;
}

function spendStepLabel(
  axis: "row" | "col",
  delta: number,
  selected: number,
  max: number,
): string {
  const action = delta < 0 ? "Take 1 fewer AP from" : "Take 1 more AP from";
  return `${action} the ${spendTrackName(axis)} track (${selected} of ${max} selected)`;
}

/** The inline +/− AP selector shown inside one of a pawn's two AP cells. */
function makeSpendControl(
  current: SpendState,
  access: PawnApAccess,
  owner: PlayerId,
  axis: "row" | "col",
  coord: Coord,
  selected: number,
  max: number,
): HTMLElement {
  const control = make("div", `ap-spend-control player-${owner} ap-spend-${axis}`);
  control.dataset.spendAxis = axis;
  control.style.gridRow = String(coord.row + 2);
  control.style.gridColumn = String(coord.col + 2);
  control.setAttribute("role", "group");
  control.setAttribute("aria-label", `${spendTrackName(axis)} track AP selection`);

  const readout = make("span", "ap-spend-readout");
  readout.setAttribute("aria-live", "polite");
  readout.setAttribute("aria-label", spendReadoutLabel(axis, selected, max));
  readout.append(
    make("strong", "ap-spend-selected", String(selected)),
    make("span", "ap-spend-max", `/${max}`),
  );

  const buttons = make("span", "ap-spend-buttons");
  const minus = make("button", "ap-step-btn", "−");
  minus.type = "button";
  minus.dataset.spendStep = "-1";
  minus.disabled = !canStepAp(current, access, axis, -1);
  minus.setAttribute("aria-label", spendStepLabel(axis, -1, selected, max));
  minus.title = `Take 1 fewer AP from the ${spendTrackName(axis)} track`;

  const plus = make("button", "ap-step-btn", "+");
  plus.type = "button";
  plus.dataset.spendStep = "1";
  plus.disabled = !canStepAp(current, access, axis, 1);
  plus.setAttribute("aria-label", spendStepLabel(axis, 1, selected, max));
  plus.title = `Take 1 more AP from the ${spendTrackName(axis)} track`;

  const step = (button: HTMLButtonElement, delta: number): void => {
    const hadFocus = document.activeElement === button;
    adjustSpendAp(axis, delta);
    if (!hadFocus || !button.disabled) return;
    const alternative = buttons.querySelector<HTMLButtonElement>(
      `.ap-step-btn[data-spend-step="${-delta}"]`,
    );
    if (alternative && !alternative.disabled) {
      alternative.focus({ preventScroll: true });
    } else {
      popover.querySelector<HTMLButtonElement>(".spend-confirm:not(:disabled)")?.focus({
        preventScroll: true,
      });
    }
  };
  minus.addEventListener("click", (event) => {
    event.stopPropagation();
    step(minus, -1);
  });
  plus.addEventListener("click", (event) => {
    event.stopPropagation();
    step(plus, 1);
  });

  buttons.append(minus, plus);
  control.append(readout, buttons);
  return control;
}

function makeGeneratorElement(owner: PlayerId): HTMLDivElement {
  const generator = make("div", `generator player-${owner}`);
  generator.dataset.generator = owner;
  generator.setAttribute("role", "img");
  generator.setAttribute("aria-label", `${playerLabel(owner)} AP generator`);
  const core = make("span", "generator-core");
  core.innerHTML = ACTION_ICONS.charge;
  core.setAttribute("aria-hidden", "true");
  generator.append(core, make("span", "generator-label", "AP"));
  return generator;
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
  const spendPawn = spendState ? findPawn(game, spendState.pawnId) : undefined;
  const spendAccess = spendPawn ? getPawnApAccess(game, spendPawn, CONFIG) : null;
  const spendCells = new Map<
    string,
    { axis: "row" | "col"; coord: Coord; selected: number; max: number }
  >();
  if (spendState && spendAccess) {
    spendCells.set(coordKey(spendAccess.rowCell), {
      axis: "row",
      coord: spendAccess.rowCell,
      selected: spendState.ap.row,
      max: spendAccess.rowCount,
    });
    spendCells.set(coordKey(spendAccess.colCell), {
      axis: "col",
      coord: spendAccess.colCell,
      selected: spendState.ap.col,
      max: spendAccess.colCount,
    });
  }

  for (let gridRow = 0; gridRow < size + 2; gridRow += 1) {
    for (let gridCol = 0; gridCol < size + 2; gridCol += 1) {
      const onTopOrBottomEdge = gridRow === 0 || gridRow === size + 1;
      const onLeftOrRightEdge = gridCol === 0 || gridCol === size + 1;

      if (onTopOrBottomEdge && onLeftOrRightEdge) {
        if (
          (gridRow === 0 && gridCol === 0) ||
          (gridRow === size + 1 && gridCol === size + 1)
        ) {
          const owner: PlayerId = gridRow === 0 ? "top" : "bottom";
          const generator = makeGeneratorElement(owner);
          generator.style.gridRow = String(gridRow + 1);
          generator.style.gridColumn = String(gridCol + 1);
          fragment.appendChild(generator);
          continue;
        }
        const corner = make("div", "corner-cell");
        corner.setAttribute("aria-hidden", "true");
        corner.style.gridRow = String(gridRow + 1);
        corner.style.gridColumn = String(gridCol + 1);
        fragment.appendChild(corner);
        continue;
      }

      let kind: "board" | "action";
      let coord: Coord;

      if (gridRow === 0) {
        kind = "action";
        coord = { row: -1, col: gridCol - 1 };
      } else if (gridRow === size + 1) {
        kind = "action";
        coord = { row: size, col: gridCol - 1 };
      } else if (gridCol === 0) {
        kind = "action";
        coord = { row: gridRow - 1, col: -1 };
      } else if (gridCol === size + 1) {
        kind = "action";
        coord = { row: gridRow - 1, col: size };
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
        const track = getTrackPosition(coord, CONFIG);
        if (track) {
          cell.classList.add("action-cell", "track-cell", `player-${track.owner}`);
          cell.dataset.owner = track.owner;
          cell.dataset.axis = track.axis;
          cell.dataset.trackIndex = String(track.index);
          if (track.index === size - 1) cell.classList.add("is-track-end");
        }
      } else {
        cell.classList.add("board-cell");
        const boardZone = getBoardZone(coord.row, coord.col, CONFIG);
        if (boardZone) {
          cell.dataset.zoneShade = (boardZone.row + boardZone.col) % 2 === 0 ? "light" : "dark";
        }
      }

      const spendCell = spendCells.get(key);
      if (spendCell) {
        cell.classList.add("is-ap-spend");
        cell.dataset.spendAxis = spendCell.axis;
      }

      const pawn = kind === "board" ? getPawnAt(game, coord.row, coord.col) : undefined;
      const stack = kind === "action" && !spendCell ? getApStackAt(game, coord) : undefined;

      if (pawn) cell.classList.add("has-piece");
      if (stack) cell.classList.add("has-piece", "has-ap");
      if (!pawn && !stack) cell.classList.add("is-empty");

      if (view) {
        if (view.targetCells.has(key)) cell.classList.add("is-target");
        if (view.blockedCells.has(key)) cell.classList.add("is-blocked");
        if (view.apCells.has(key)) cell.classList.add("is-ap-cell");
        if (view.sourceCellKey === key) cell.classList.add("is-source");
      }

      const isFocusable = view
        ? view.targetCells.has(key) ||
          view.blockedCells.has(key) ||
          view.apCells.has(key) ||
          view.sourceCellKey === key
        : Boolean(pawn || stack);
      cell.tabIndex = isFocusable && !spendState ? 0 : -1;
      if (spendCell) {
        cell.setAttribute("aria-hidden", "true");
      } else {
        cell.setAttribute("aria-label", cellAriaLabel(coord, kind, pawn, stack));
      }
      if (stack) {
        const track = getTrackPosition(coord, CONFIG);
        if (track?.index === size - 1) cell.title = "This AP stack expires at the start of your next turn.";
      }

      if (pawn) cell.appendChild(makePawnElement(pawn));
      if (stack) {
        const track = getTrackPosition(coord, CONFIG);
        cell.appendChild(makeApStackElement(stack, track?.index === size - 1));
      }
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

  if (spendState && spendAccess && spendPawn) {
    for (const spendCell of spendCells.values()) {
      fragment.appendChild(
        makeSpendControl(
          spendState,
          spendAccess,
          spendPawn.owner,
          spendCell.axis,
          spendCell.coord,
          spendCell.selected,
          spendCell.max,
        ),
      );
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
    return "Your turn — tap a pawn or an AP stack.";
  }
  return "Tap a pawn or an AP stack.";
}

type TurnScoredEvent = Extract<GameEvent, { type: "turnScored" }>;
type RoundEndedEvent = Extract<GameEvent, { type: "roundEnded" }>;

interface ZonePowerChange {
  zoneIndex: number;
  /** Signed end-of-round value adjustment: +1 for an empty zone, -1 for a scored zone. */
  delta: number;
  /** Badge value shown before the adjustment. */
  fromValue: number;
  /** Badge value shown after the adjustment. */
  toValue: number;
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

function setScoringHint(text: string): void {
  scoringHint = text;
  if (!scoringActive) return;
  hintText.textContent = text;
  hintText.classList.remove("is-instruction");
  cancelBtn.hidden = true;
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
  before: GameState,
  after: GameState,
): ZonePowerChange[] {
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
    });
  }
  return changes;
}

/** True when an action warrants the scoring animation (points paid or zone values changed). */
function scoringAnimationNeeded(
  turnScoredEvent: TurnScoredEvent | undefined,
  before: GameState,
  after: GameState,
): boolean {
  const paidAward = turnScoredEvent?.awards.some(
    (award) => award.winner !== null && award.points > 0,
  );
  return paidAward === true || roundChangesZoneValues(before, after);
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
 * Animate a scoring transition. End-of-round zone value changes run first:
 * each affected badge grows with its old value, swaps to the new one and jiggles
 * back down. The turn banner then announces the new player for a full banner
 * animation before that player's start-of-turn awards pulse once per point while
 * their score ticks up. Control returns through onDone when the sequence ends.
 */
function startScoringAnimation(
  turnScoredEvent: TurnScoredEvent | undefined,
  roundEndedEvent: RoundEndedEvent | undefined,
  before: GameState,
  after: GameState,
  onDone: () => void,
): void {
  stopScoringSequence();
  const token = ++scoringToken;
  const changes = buildZonePowerChanges(before, after);
  const awards = (turnScoredEvent?.awards ?? []).filter(
    (award) => award.winner !== null && award.points > 0,
  );
  const finalScores = { top: after.scores.top, bottom: after.scores.bottom };
  const finalRound = after.round;
  displayZoneValues = Array.from({ length: getZoneCount(CONFIG) }, (_, zoneIndex) =>
    Math.max(0, Math.round(getZoneValue(after, zoneIndex, CONFIG))),
  );
  for (const change of changes) displayZoneValues[change.zoneIndex] = change.fromValue;
  displayScores = turnScoredEvent
    ? { top: turnScoredEvent.scoresBefore.top, bottom: turnScoredEvent.scoresBefore.bottom }
    : { top: after.scores.top, bottom: after.scores.bottom };
  displayRound =
    changes.length > 0 && roundEndedEvent
      ? roundEndedEvent.round
      : (turnScoredEvent?.round ?? after.round);
  setScoringLock(true);
  setScoringHint(
    changes.length > 0
      ? "Ending the round…"
      : turnScoredEvent
        ? `${playerLabel(turnScoredEvent.player)} scores…`
        : "Scoring…",
  );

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

  function scheduleChange(index: number): void {
    if (token !== scoringToken) return;
    if (index >= changes.length) {
      beginTurnChange();
      return;
    }
    const delay = index === 0 ? CONFIG.ui.scoringStartDelayMs : CONFIG.ui.scoringZoneDelayMs;
    scoringTimer = window.setTimeout(() => beginChange(index), delay);
  }

  function scheduleAward(index: number): void {
    if (token !== scoringToken) return;
    if (index >= awards.length) {
      scoringTimer = window.setTimeout(finish, CONFIG.ui.scoringFinishDelayMs);
      return;
    }
    scoringTimer = window.setTimeout(() => beginAward(index), CONFIG.ui.scoringZoneDelayMs);
  }

  function beginTurnChange(): void {
    if (token !== scoringToken) return;
    const player = turnScoredEvent?.player ?? after.currentPlayer;
    displayRound = turnScoredEvent?.round ?? after.round;
    setScoringHint("Turn changing…");
    showTurnBanner(player);
    renderScoreboard();
    scoringTimer = window.setTimeout(() => {
      if (token !== scoringToken) return;
      if (awards.length === 0) {
        scheduleAward(0);
      } else {
        beginAward(0);
      }
    }, Math.max(0, CONFIG.ui.turnBannerMs));
  }

  function animatePowerChange(
    change: ZonePowerChange,
    overlay: HTMLElement | null,
    circle: HTMLElement | null,
    onDone: () => void,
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
        onDone();
      }, Math.max(0, duration - swapDelay));
    }, swapDelay);
  }

  function beginChange(index: number): void {
    if (token !== scoringToken) return;
    const change = changes[index];
    if (!change) {
      scheduleChange(index + 1);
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
    animatePowerChange(change, overlay, circle, () => scheduleChange(index + 1));
  }

  function beginAward(index: number): void {
    if (token !== scoringToken) return;
    const award = awards[index];
    if (!award || award.winner === null || award.points <= 0) {
      scheduleAward(index + 1);
      return;
    }
    if (turnScoredEvent) {
      displayRound = turnScoredEvent.round;
      setScoringHint(`${playerLabel(turnScoredEvent.player)} scores…`);
      renderScoreboard();
    }
    const overlay = board.querySelector<HTMLElement>(
      `.zone-overlay[data-zone-index="${award.zoneIndex}"]`,
    );
    const circle = overlay?.querySelector<HTMLElement>(".zone-circle") ?? null;
    circle?.classList.remove("is-pop");
    overlay?.classList.remove("has-new-circles");
    overlay?.classList.add("is-scoring");

    const points = Math.max(0, Math.round(award.points));
    const zoneWinner = award.winner;
    let lit = 0;

    function lightNext(): void {
      if (token !== scoringToken) return;
      if (lit >= points) {
        // Let the final point pulse land before moving on.
        scoringTimer = window.setTimeout(() => {
          if (token !== scoringToken) return;
          circle?.classList.remove("is-lit");
          overlay?.classList.remove("is-scoring");
          scheduleAward(index + 1);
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

  scheduleChange(0);
}

function renderHud(view: ModeView | null): void {
  const current = game.currentPlayer;
  turnChip.classList.remove("player-top", "player-bottom");
  turnChip.classList.add(`player-${current}`);
  turnLabel.textContent = `${playerLabel(current)}'s turn`;

  const setFlag = (
    element: HTMLSpanElement,
    label: string,
    remaining: number,
    total: number,
  ): void => {
    const used = remaining <= 0;
    element.classList.toggle("is-used", used);
    element.classList.toggle("is-available", !used && total > 0);
    element.setAttribute("aria-label", `${label}: ${used ? "used" : "available"}`);
    const icon = element.querySelector<HTMLElement>(".turn-flag-icon");
    if (icon) icon.hidden = used;
  };
  setFlag(moveIndicator, "Move", game.movesLeft, CONFIG.rules.movesPerTurn);
  setFlag(shiftIndicator, "Shift", game.shiftsLeft, CONFIG.rules.shiftsPerTurn);
  setFlag(actionIndicator, "Action", game.actionsLeft, CONFIG.rules.actionsPerTurn);
  endTurnBtn.disabled = !canActNow();
  renderScoreboard();

  if (scoringActive) {
    hintText.textContent = scoringHint;
    hintText.classList.remove("is-instruction");
    cancelBtn.hidden = true;
  } else if (game.winner !== null) {
    hintText.textContent = "Game over.";
    hintText.classList.remove("is-instruction");
    cancelBtn.hidden = true;
  } else if (spendState !== null && view) {
    hintText.textContent = view.hint;
    hintText.classList.add("is-instruction");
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

  undoBtn.disabled =
    scoringActive || !hasUndoAvailable() || guestIsWaiting() || spendState !== null;
  resetBtn.disabled = scoringActive || guestIsWaiting() || spendState !== null;
}

/** Whether the local player may act on the board right now. */
function canActNow(): boolean {
  if (scoringActive || game.winner !== null || modalOpen || spendState !== null) return false;
  if (guestIsWaiting()) return false;
  if (playContext.kind === "online") {
    if (playContext.side !== game.currentPlayer) return false;
  } else if (playContext.kind === "solo") {
    if (playContext.humanSide !== game.currentPlayer || computerThinking) return false;
  }
  return true;
}

function syncPawnPopover(): void {
  if (
    spendState !== null ||
    modalOpen ||
    scoringActive ||
    game.winner !== null ||
    mode?.kind !== "pawn"
  ) {
    closePopover();
    return;
  }
  const pawn = findPawn(game, mode.pawnId);
  if (!pawn) {
    closePopover();
    return;
  }
  const cell = board.querySelector<HTMLElement>(
    `.cell[data-cell-key="${coordKey(pawn)}"]`,
  );
  if (!cell) {
    closePopover();
    return;
  }
  openPawnMenu(pawn, anchorRect(cell, ".pawn"));
}

function render(): void {
  const view = spendState
    ? buildSpendView(spendState)
    : mode
      ? buildModeView(mode)
      : null;
  renderHud(view);
  renderBoard(view);
  if (spendState) syncSpendPopover();
  else syncPawnPopover();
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
    `${CONFIG.rules.movesPerTurn} ${pluralize(CONFIG.rules.movesPerTurn, "move")}`,
    `${CONFIG.rules.shiftsPerTurn} ${pluralize(CONFIG.rules.shiftsPerTurn, "shift")}`,
    `${CONFIG.rules.actionsPerTurn} ${pluralize(CONFIG.rules.actionsPerTurn, "action")}`,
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
  if (report.powerBonus > 0) {
    math.appendChild(make("span", "combat-bonus", `+ ${report.powerBonus} AP`));
  }
  math.appendChild(make("span", "combat-total", String(report.power)));
  row.append(swatch, roleName, math);
  return row;
}

function buildCombatToast(report: CombatReport): HTMLElement {
  const wrapper = make("div", "combat-toast");

  const kicker = make("div", "toast-kicker");
  const kickerIcon = make("span", "toast-kicker-icon");
  kickerIcon.innerHTML = ACTION_ICONS.attack;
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
  result.textContent = `${describeCombatSide("attacker", report.attacker, report.damageToAttacker)} · ${describeCombatSide(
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

function describeCombatSide(
  role: "attacker" | "defender",
  side: CombatantReport,
  damage: number,
): string {
  const label = `${playerLabel(side.owner)} ${role}`;
  if (damage <= 0) return `${label} takes no damage`;
  if (side.destroyed) return `${label} takes ${damage} damage and is destroyed`;
  return `${label} takes ${damage} damage → ${side.chargesAfter} left`;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Popover menus
// ─────────────────────────────────────────────────────────────────────────────

function syncInert(): void {
  app.inert = modalOpen;
}

function closePopover(): void {
  if (!popoverOpen) return;
  popoverOpen = false;
  popoverLayer.hidden = true;
  popoverContent.replaceChildren();
  syncInert();
}

function openPopover(
  anchor: DOMRect,
  label: string,
  content: HTMLElement,
  options: { avoidBoard?: boolean } = {},
): void {
  if (modalOpen) return;
  closePopover();

  popoverContent.replaceChildren(content);
  popover.setAttribute("aria-label", label);
  popoverLayer.hidden = false;

  positionPopover(anchor, options);

  popoverOpen = true;
  syncInert();
  popover.focus({ preventScroll: true });
}

/** Recompute the popover's position after its content or size changes. */
function positionPopover(anchor: DOMRect, options: { avoidBoard?: boolean } = {}): void {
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
  let placement: "above" | "below" | "floating" = "above";
  if (options.avoidBoard) {
    const boardRect = board.getBoundingClientRect();
    const aboveBoard = boardRect.top - gap - menuHeight;
    const belowBoard = boardRect.bottom + gap;
    if (aboveBoard >= margin) {
      top = aboveBoard;
      placement = "floating";
    } else if (top >= margin && top + menuHeight <= boardRect.top) {
      placement = "above";
    } else if (belowBoard + menuHeight <= viewportHeight - margin) {
      top = belowBoard;
      placement = "floating";
    } else {
      top = Math.max(margin, Math.min(viewportHeight - margin - menuHeight, boardRect.top - gap - menuHeight));
      placement = "floating";
    }
  } else {
    if (top < margin) {
      top = anchor.bottom + gap;
      placement = "below";
    }
    if (top + menuHeight > viewportHeight - margin) {
      top = Math.max(margin, viewportHeight - margin - menuHeight);
    }
  }

  popover.style.left = `${Math.round(left)}px`;
  popover.style.top = `${Math.round(top)}px`;
  popover.dataset.placement = placement;
  popover.style.setProperty(
    "--arrow-x",
    `${Math.round(clamp(anchorCenterX - left, 18, Math.max(18, menuWidth - 18)))}px`,
  );
}

function buildPopoverContent(content: MenuContent): HTMLElement {
  const wrapper = make("div", content.compact ? "menu is-compact" : "menu");
  const header = make("div", "popover-head");

  const dot = make("span", `popover-dot player-${content.owner}`);
  dot.setAttribute("aria-hidden", "true");
  const title = make("span", "popover-title", content.title);
  const meta = make("span", "popover-meta", content.meta);
  header.append(dot, title, meta);
  wrapper.appendChild(header);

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
  const apTotal = totalApForPawn(pawn);
  const costs = CONFIG.rules.actionCosts;
  const actionUsed = game.actionsLeft <= 0;

  const pushAction = (
    label: string,
    icon: string,
    disabledReason: string | null,
    availableDetail: string,
    onSelect: () => void,
  ): void => {
    items.push({
      icon,
      label,
      detail: disabledReason ?? availableDetail,
      owner: pawn.owner,
      disabled: disabledReason !== null,
      onSelect,
    });
  };

  let chargeReason: string | null = null;
  if (actionUsed) chargeReason = "Action used";
  else if (pawn.charges >= CONFIG.rules.maxPawnCharges) {
    chargeReason = `Max ${CONFIG.rules.maxPawnCharges} charges`;
  } else if (apTotal < costs.charge) chargeReason = `Needs ${costs.charge} AP`;
  pushAction(
    "Charge",
    ACTION_ICONS.charge,
    chargeReason,
    `${costs.charge}+ AP · +${CONFIG.rules.chargeGainPerAp} ${pluralize(CONFIG.rules.chargeGainPerAp, "charge")}/AP`,
    () => startSpend({ action: "charge", pawnId: pawn.id }),
  );

  let attackReason: string | null = null;
  if (actionUsed) attackReason = "Action used";
  else if (getAdjacentEnemies(game, pawn.id).length === 0) attackReason = "No adjacent enemy";
  else if (apTotal < costs.attack) attackReason = `Needs ${costs.attack} AP`;
  pushAction(
    "Attack",
    ACTION_ICONS.attack,
    attackReason,
    `${costs.attack}+ AP · +${CONFIG.rules.attackBonusPerAp} power/extra`,
    () => {
      mode = { kind: "attackTarget", pawnId: pawn.id };
      render();
    },
  );

  let splitReason: string | null = null;
  if (actionUsed) splitReason = "Action used";
  else if (pawn.charges < CONFIG.rules.splitMinCharges) {
    splitReason = `Needs ${CONFIG.rules.splitMinCharges}+ charges`;
  } else if (getSplitTargets(game, pawn.id, CONFIG).length === 0) {
    splitReason = "No free cell";
  } else if (apTotal < costs.split) splitReason = `Needs ${costs.split} AP`;
  pushAction(
    "Split",
    ACTION_ICONS.split,
    splitReason,
    `${costs.split} AP · split charges`,
    () => {
      mode = { kind: "splitTarget", pawnId: pawn.id };
      render();
    },
  );

  const content = buildPopoverContent({
    title: `${playerLabel(pawn.owner)} pawn`,
    meta: `${pawn.charges} ${pluralize(pawn.charges, "charge")}`,
    owner: pawn.owner,
    compact: true,
    items,
  });
  hideTurnBanner();
  openPopover(anchor, `${playerLabel(pawn.owner)} pawn actions`, content, {
    avoidBoard: true,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  AP spending on the board
// ─────────────────────────────────────────────────────────────────────────────

function actionTitle(action: ActionKind): string {
  if (action === "charge") return "Charge";
  if (action === "attack") return "Attack";
  return "Split";
}

function actionCost(action: ActionKind): number {
  if (action === "charge") return CONFIG.rules.actionCosts.charge;
  if (action === "attack") return CONFIG.rules.actionCosts.attack;
  return CONFIG.rules.actionCosts.split;
}

function spendTotal(current: SpendState): number {
  return current.ap.row + current.ap.col;
}

function isSpendValid(current: SpendState): boolean {
  const pawn = findPawn(game, current.pawnId);
  if (!pawn) return false;
  const access = getPawnApAccess(game, pawn, CONFIG);
  if (
    !Number.isInteger(current.ap.row) ||
    !Number.isInteger(current.ap.col) ||
    current.ap.row < 0 ||
    current.ap.col < 0 ||
    current.ap.row > access.rowCount ||
    current.ap.col > access.colCount
  ) {
    return false;
  }
  const total = spendTotal(current);
  if (current.action === "split") return total === CONFIG.rules.actionCosts.split;
  return total >= actionCost(current.action);
}

function spendToMove(current: SpendState): GameMove | null {
  if (!isSpendValid(current)) return null;
  const ap = { row: current.ap.row, col: current.ap.col };
  if (current.action === "charge") {
    return { kind: "charge", pawnId: current.pawnId, ap };
  }
  if (current.action === "attack") {
    if (!current.targetPawnId) return null;
    return {
      kind: "attack",
      pawnId: current.pawnId,
      targetPawnId: current.targetPawnId,
      ap,
    };
  }
  if (!current.to) return null;
  return { kind: "split", pawnId: current.pawnId, to: current.to, ap };
}

/**
 * Start allocating AP for an action. The pawn's row and column AP cells become
 * inline −/+ selectors; the compact spend panel shows the live preview and
 * Confirm button.
 */
function startSpend(data: Omit<SpendState, "ap">): void {
  const pawn = findPawn(game, data.pawnId);
  if (!pawn) return;
  const cost = actionCost(data.action);
  const ap = getDefaultApSpend(game, pawn, cost, CONFIG);
  if (!ap) {
    showToast(`Needs ${cost} AP in the pawn's row and column tracks.`, { kind: "error" });
    return;
  }
  hideTurnBanner();
  mode = null;
  closePopover();
  spendState = { ...data, ap };
  render();
}

function dismissSpend(): void {
  if (spendState === null) return;
  spendState = null;
  closePopover();
}

function cancelSpend(): void {
  if (!spendState) return;
  dismissSpend();
  render();
}

function confirmSpend(): void {
  if (!spendState) return;
  const move = spendToMove(spendState);
  if (!move) {
    showToast("Spend a valid amount of AP first.", { kind: "error" });
    return;
  }
  dismissSpend();
  performMove(move);
}

function adjustSpendAp(track: "row" | "col", delta: number): void {
  const current = spendState;
  if (!current) return;
  const pawn = findPawn(game, current.pawnId);
  if (!pawn) return;
  const access = getPawnApAccess(game, pawn, CONFIG);
  if (!canStepAp(current, access, track, delta)) return;

  let row = current.ap.row;
  let col = current.ap.col;

  if (current.action === "split") {
    // Keep the fixed cost constant and move AP between the two tracks.
    if (track === "row") {
      if (delta > 0) {
        row += 1;
        col -= 1;
      } else {
        row -= 1;
        col += 1;
      }
    } else if (delta > 0) {
      col += 1;
      row -= 1;
    } else {
      col -= 1;
      row += 1;
    }
  } else {
    const min = actionCost(current.action);
    const total = row + col;
    if (track === "row") {
      if (delta > 0) {
        row += 1;
      } else if (row > 0 && total - 1 >= min) {
        row -= 1;
      }
    } else if (delta > 0) {
      col += 1;
    } else if (col > 0 && total - 1 >= min) {
      col -= 1;
    }
  }

  current.ap = { row, col };
  refreshSpend();
}

function canStepAp(
  current: SpendState,
  access: PawnApAccess,
  track: "row" | "col",
  delta: number,
): boolean {
  const row = current.ap.row;
  const col = current.ap.col;
  if (current.action === "split") {
    if (track === "row") {
      return delta > 0
        ? row < access.rowCount && col > 0
        : row > 0 && col < access.colCount;
    }
    return delta > 0
      ? col < access.colCount && row > 0
      : col > 0 && row < access.rowCount;
  }
  const min = actionCost(current.action);
  const total = row + col;
  if (track === "row") {
    return delta > 0 ? row < access.rowCount : row > 0 && total - 1 >= min;
  }
  return delta > 0 ? col < access.colCount : col > 0 && total - 1 >= min;
}

/** Update the inline AP selectors in place, keeping keyboard focus on the clicked button. */
function refreshSpendControls(): void {
  const current = spendState;
  if (!current) return;
  const pawn = findPawn(game, current.pawnId);
  if (!pawn) return;
  const access = getPawnApAccess(game, pawn, CONFIG);
  for (const control of board.querySelectorAll<HTMLElement>(".ap-spend-control")) {
    const axis = control.dataset.spendAxis;
    if (axis !== "row" && axis !== "col") continue;
    const selected = current.ap[axis];
    const max = axis === "row" ? access.rowCount : access.colCount;
    const selectedEl = control.querySelector<HTMLElement>(".ap-spend-selected");
    const maxEl = control.querySelector<HTMLElement>(".ap-spend-max");
    const readout = control.querySelector<HTMLElement>(".ap-spend-readout");
    if (selectedEl) selectedEl.textContent = String(selected);
    if (maxEl) maxEl.textContent = `/${max}`;
    readout?.setAttribute("aria-label", spendReadoutLabel(axis, selected, max));
    for (const button of control.querySelectorAll<HTMLButtonElement>(".ap-step-btn[data-spend-step]")) {
      const delta = Number(button.dataset.spendStep);
      if (!Number.isFinite(delta)) continue;
      button.disabled = !canStepAp(current, access, axis, delta);
      button.setAttribute("aria-label", spendStepLabel(axis, delta, selected, max));
    }
  }
}

function refreshSpend(): void {
  if (!spendState) return;
  refreshSpendControls();
  syncSpendPopover();
}

function buildSpendPreview(current: SpendState, pawn: Pawn, total: number): HTMLElement {
  const preview = make("div", "spend-preview");
  if (current.action === "charge") {
    const gain = getChargeGainForAp(pawn, total, CONFIG);
    const after = Math.min(pawn.charges + gain, CONFIG.rules.maxPawnCharges);
    preview.append(
      make("div", "preview-kicker", "Charge preview"),
      make("div", "preview-big", `${pawn.charges} → ${after} charges`),
      make(
        "p",
        "preview-detail",
        `${total} AP · +${gain} ${pluralize(gain, "charge")}${
          pawn.charges + gain > CONFIG.rules.maxPawnCharges
            ? ` (capped at ${CONFIG.rules.maxPawnCharges})`
            : ""
        }`,
      ),
    );
    return preview;
  }

  if (current.action === "split") {
    const half = Math.floor(pawn.charges / 2);
    const original = pawn.charges - half;
    const target = current.to;
    preview.append(
      make("div", "preview-kicker", "Split preview"),
      make("div", "preview-big", `${pawn.charges} → ${original} + ${half} charges`),
      make(
        "p",
        "preview-detail",
        `${total} AP · new pawn at row ${target?.row ?? "?"}, column ${target?.col ?? "?"}`,
      ),
    );
    return preview;
  }

  const target = current.targetPawnId ? findPawn(game, current.targetPawnId) : undefined;
  const attack = current.targetPawnId
    ? previewAttack(game, pawn.id, current.targetPawnId, total, CONFIG)
    : null;
  preview.appendChild(make("div", "preview-kicker", "Combat preview"));
  if (!target || !attack) {
    preview.appendChild(make("p", "preview-detail", "Choose an adjacent enemy target."));
    return preview;
  }
  const attackerReport: CombatantReport = {
    id: pawn.id,
    owner: pawn.owner,
    chargesBefore: pawn.charges,
    powerBonus: attack.powerBonus,
    power: attack.attackerPower,
    chargesAfter: attack.attackerChargesAfter,
    destroyed: attack.attackerDestroyed,
  };
  const defenderReport: CombatantReport = {
    id: target.id,
    owner: target.owner,
    chargesBefore: target.charges,
    powerBonus: 0,
    power: attack.defenderPower,
    chargesAfter: attack.defenderChargesAfter,
    destroyed: attack.defenderDestroyed,
  };
  const rows = make("div", "combat-rows");
  rows.append(
    buildCombatRow("attacker", attackerReport),
    buildCombatRow("defender", defenderReport),
  );
  preview.append(
    rows,
    make(
      "p",
      "preview-detail",
      `${describeCombatSide("attacker", attackerReport, attack.damageToAttacker)} · ${describeCombatSide(
        "defender",
        defenderReport,
        attack.damageToDefender,
      )}`,
    ),
  );
  return preview;
}

function buildSpendPanel(current: SpendState): HTMLElement {
  const pawn = findPawn(game, current.pawnId);
  const panel = make("div", "spend-panel");
  if (!pawn) return panel;
  const total = spendTotal(current);
  const valid = isSpendValid(current);
  const titleText = actionTitle(current.action);

  const header = make("div", "spend-head");
  const icon = make("span", `spend-icon player-${pawn.owner}`);
  icon.innerHTML = ACTION_ICONS[current.action];
  icon.setAttribute("aria-hidden", "true");
  const heading = make("div", "spend-heading");
  heading.append(
    make("span", "spend-title", titleText),
    make("span", "spend-subtitle", `${total} AP selected`),
  );
  header.append(icon, heading);
  panel.appendChild(header);

  panel.appendChild(buildSpendPreview(current, pawn, total));

  const actions = make("div", "spend-actions");
  const cancel = make("button", "btn btn-secondary spend-cancel", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", cancelSpend);
  const confirm = make("button", "btn btn-primary spend-confirm", `Confirm · ${total} AP`);
  confirm.type = "button";
  confirm.disabled = !valid;
  confirm.addEventListener("click", confirmSpend);
  actions.append(cancel, confirm);
  panel.appendChild(actions);
  return panel;
}

/** Centre the spend panel above the board rather than on the pawn. */
function spendAnchorRect(): DOMRect {
  const rect = board.getBoundingClientRect();
  return new DOMRect(rect.left + rect.width / 2, rect.top, 0, 0);
}

function syncSpendPopover(): void {
  const current = spendState;
  if (!current) return;
  const pawn = findPawn(game, current.pawnId);
  if (!pawn || modalOpen || scoringActive || game.winner !== null) {
    closePopover();
    return;
  }
  const panel = buildSpendPanel(current);
  const label = `${actionTitle(current.action)} — spend AP`;
  if (popoverOpen && popoverContent.querySelector(".spend-panel")) {
    popoverContent.replaceChildren(panel);
    popover.setAttribute("aria-label", label);
    positionPopover(spendAnchorRect(), { avoidBoard: true });
    return;
  }
  openPopover(spendAnchorRect(), label, panel, { avoidBoard: true });
  // The inline cell controls are the primary input, so start keyboard focus there.
  const firstStep = board.querySelector<HTMLButtonElement>(".ap-step-btn:not(:disabled)");
  if (firstStep) {
    firstStep.focus({ preventScroll: true });
  } else {
    popover
      .querySelector<HTMLButtonElement>(".spend-confirm:not(:disabled)")
      ?.focus({ preventScroll: true });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Modal dialogs
// ─────────────────────────────────────────────────────────────────────────────

function openModal(content: HTMLElement, options: { dismissible: boolean; label: string }): void {
  if (spendState !== null) dismissSpend();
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

interface SideChoiceOptions {
  kicker: string;
  title: string;
  text: string;
  actionVerb: string;
  /** Side already held by the host, shown disabled when a guest joins. */
  unavailable?: PlayerId | null;
  notice?: string;
  onChoose: (side: PlayerId) => void;
  onBack: () => void;
}

function openSideChoice(options: SideChoiceOptions): void {
  const content = make("div", "modal-content side-modal");
  content.append(
    make("span", "modal-kicker", options.kicker),
    make("h2", "modal-title", options.title),
    make("p", "modal-text", options.text),
  );
  if (options.notice) {
    content.appendChild(make("p", "home-notice is-error", options.notice));
  }

  const choices = make("div", "side-choices");
  for (const side of PLAYER_IDS) {
    const unavailable = options.unavailable === side;
    const button = make("button", `btn btn-secondary side-choice player-${side}`);
    button.type = "button";
    button.disabled = unavailable;

    const swatch = make("span", "side-choice-swatch");
    swatch.setAttribute("aria-hidden", "true");
    const copy = make("span", "side-choice-copy");
    copy.append(
      make("span", "side-choice-label", `${options.actionVerb} ${playerLabel(side)}`),
      make(
        "span",
        "side-choice-detail",
        unavailable
          ? "Taken by the host"
          : side === CONFIG.startingPlayer
            ? "Moves first"
            : "Moves second",
      ),
    );
    button.append(swatch, copy);
    button.addEventListener("click", () => {
      if (button.disabled) return;
      options.onChoose(side);
    });
    choices.appendChild(button);
  }
  content.appendChild(choices);

  const actions = make("div", "modal-actions");
  actions.appendChild(makeButton("btn btn-ghost", "Back", options.onBack));
  content.appendChild(actions);

  openModal(content, { dismissible: false, label: options.title });
}

function openSoloSideChoice(): void {
  openSideChoice({
    kicker: "Single player",
    title: "Choose your side",
    text: "Pick the side you want to play. The computer takes the other side.",
    actionVerb: "Play as",
    onChoose: (side) => startSoloGame(side),
    onBack: () => showHome(),
  });
}

function openHostSideChoice(): void {
  openSideChoice({
    kicker: "Online match",
    title: "Choose your side",
    text: "Pick the side you want to play. Your opponent takes the other side.",
    actionVerb: "Play as",
    onChoose: (side) => {
      void createOnlineMatch(side);
    },
    onBack: () => showHome(),
  });
}

function openResetConfirm(): void {
  if (modalOpen) return;
  const guestReset = isGuest();
  const resetCopy = guestReset
    ? "This asks the host to reset the board, AP tracks and undo history for both players."
    : playContext.kind === "online"
      ? "The board, AP tracks and undo history will be reset for both players."
      : "The board, AP tracks and undo history will be reset to the initial setup.";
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
        : `No legal move remains for ${playerLabel(otherPlayer(game.currentPlayer))}.`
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
      makeButton("btn btn-secondary", "Undo last move", () => undoLast()),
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
  // Presentation only: a Top player sees the board rotated so their army sits
  // at the near edge. Local pass-and-play keeps the shared screen's fixed layout.
  app.dataset.perspective =
    (playContext.kind === "online" && playContext.side === "top") ||
    (playContext.kind === "solo" && playContext.humanSide === "top")
      ? "top"
      : "bottom";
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
      openSoloSideChoice();
    }),
  );
  actions.appendChild(
    makeButton("btn btn-secondary", "Create online match", () => {
      openHostSideChoice();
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
  dismissSpend();
  closeModal();
  clearToast();
  hideTurnBanner();
  history = [];
  game = createInitialState(CONFIG);
  cancelScoringAnimation();
  clearInviteQuery();
  render();
  animateOpeningApSpawn();
  showTurnBanner(game.currentPlayer);
}

function startSoloGame(humanSide: PlayerId): void {
  cancelPendingSetup();
  cancelComputerMove();
  waitingForHost = false;
  onlineCanUndo = false;
  mode = null;
  playContext = {
    kind: "solo",
    humanSide,
    computerSide: otherPlayer(humanSide),
  };
  closePopover();
  dismissSpend();
  closeModal();
  clearToast();
  hideTurnBanner();
  history = [];
  game = createInitialState(CONFIG);
  cancelScoringAnimation();
  clearInviteQuery();
  render();
  animateOpeningApSpawn();
  showTurnBanner(game.currentPlayer);
  scheduleComputerMoveIfNeeded();
}

function showHostLobby(host: HostLink, hostSide: PlayerId): void {
  const inviteUrl = buildInviteUrl(window.location.href, host.code);
  const content = make("div", "modal-content lobby-modal");
  content.append(
    make("span", "modal-kicker", "Online match"),
    make("h2", "modal-title", "Waiting for opponent"),
    make(
      "p",
      "modal-text",
      `You will play as ${playerLabel(hostSide)}; your opponent will be ${playerLabel(otherPlayer(hostSide))}. Share this code or send the invite link to a friend.`,
    ),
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

function startHostSession(host: HostLink, hostSide: PlayerId): void {
  pendingHost = null;
  cancelComputerMove();
  closePopover();
  dismissSpend();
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
    side: hostSide,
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
  animateOpeningApSpawn();
  showTurnBanner(game.currentPlayer);
}

function startGuestSession(link: GuestLink, welcome: WelcomeMessage, side: PlayerId): void {
  cancelComputerMove();
  closePopover();
  dismissSpend();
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
    side,
  };
  clearInviteQuery();
  render();
  showTurnBanner(game.currentPlayer);
}

async function createOnlineMatch(hostSide: PlayerId): Promise<void> {
  const attempt = beginAttempt("Creating match", "Reserving a match code and opening a lobby…");
  const events: HostEvents = {
    onGuestJoined: () => {
      if (!pendingHost) return;
      startHostSession(pendingHost, hostSide);
    },
    onGuestMessage: (message) => {
      if (isHost()) handleClientMessage(message);
    },
    onGuestLeft: () => {
      if (isHost()) handleConnectionLost("Your opponent left or disconnected.");
    },
  };

  try {
    const host = await createHostLink(events, hostSide, attempt.controller.signal);
    if (pendingAttempt !== attempt) {
      host.close();
      return;
    }
    pendingAttempt = null;
    pendingHost = host;
    showHostLobby(host, hostSide);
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

function joinOnlineMatch(rawCode: string): void {
  const code = matchCodeFromInput(rawCode);
  if (!code) {
    showHome({
      prefillCode: normalizeMatchCode(rawCode).slice(0, MATCH_CODE_LENGTH),
      notice: "That code doesn't look right. Enter the 6-character code from the host.",
    });
    return;
  }
  showJoinSideChoice(code);
}

function showJoinSideChoice(
  code: string,
  options: { unavailable?: PlayerId | null; notice?: string } = {},
): void {
  openSideChoice({
    kicker: `Match ${code}`,
    title: "Choose your side",
    text: "Pick the side you want to play. If the host already took it, you'll be asked to pick the other one.",
    actionVerb: "Join as",
    unavailable: options.unavailable,
    notice: options.notice,
    onChoose: (side) => {
      void connectToOnlineMatch(code, side);
    },
    onBack: () => showHome({ prefillCode: code }),
  });
}

async function connectToOnlineMatch(code: string, side: PlayerId): Promise<void> {
  const attempt = beginAttempt(
    "Joining match",
    `Connecting to match ${code} as ${playerLabel(side)}…`,
  );
  const events: GuestEvents = {
    onMessage: (message) => {
      if (isGuest()) handleHostMessage(message);
    },
    onClosed: (message) => {
      if (isGuest()) handleConnectionLost(message);
    },
  };

  try {
    const joined = await joinMatch(code, side, events, attempt.controller.signal);
    if (pendingAttempt !== attempt) {
      joined.link.close();
      return;
    }
    pendingAttempt = null;
    startGuestSession(joined.link, joined.welcome, side);
  } catch (error) {
    if (pendingAttempt !== attempt) return;
    pendingAttempt = null;
    if (isAbortError(error)) {
      showHome();
      return;
    }
    const message =
      error instanceof Error ? error.message : "Couldn't join that match. Try again.";
    if (message === SIDE_TAKEN_ERROR) {
      showJoinSideChoice(code, { unavailable: side, notice: message });
      return;
    }
    showHome({
      prefillCode: code,
      notice: message,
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
  dismissSpend();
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
      performMove(message.action, { fromRemote: true });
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
    dismissSpend();
    clearToast();
    hideTurnBanner();
    mode = null;
    game = message.state;
    const turnScoredEvent = effect.events.find(
      (event): event is TurnScoredEvent => event.type === "turnScored",
    );
    const roundEndedEvent = effect.events.find(
      (event): event is RoundEndedEvent => event.type === "roundEnded",
    );
    const animateScoring = scoringAnimationNeeded(turnScoredEvent, before, message.state);
    if (!animateScoring) {
      cancelScoringAnimation();
    }
    updateZoneBonusPops(before, game);
    if (animateScoring) {
      startScoringAnimation(turnScoredEvent, roundEndedEvent, before, message.state, () => {
        handleResult(
          { state: game, events: effect.events, combat: effect.combat },
          { skipCombatToast: true, skipTurnBanner: true },
        );
      });
    }
    render();
    if (effect.events.some((event) => event.type === "turnStarted")) {
      animateTurnStartAp(before, message.state);
    }
    if (animateScoring) {
      if (effect.combat) showCombatToast(effect.combat);
    } else {
      handleResult({ state: game, events: effect.events, combat: effect.combat });
    }
    return;
  }

  game = message.state;
  cancelScoringAnimation();
  closePopover();
  dismissSpend();
  hideTurnBanner();
  mode = null;

  if (effect.kind === "undo") {
    closeModal();
    clearToast();
    render();
    showToast("Move undone.", { kind: "info" });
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
  options: { skipCombatToast?: boolean; skipTurnBanner?: boolean } = {},
): void {
  const turnStarted = result.events.find(
    (event): event is Extract<GameEvent, { type: "turnStarted" }> =>
      event.type === "turnStarted",
  );

  if (result.state.winner !== null) {
    openGameOverModal(result.state.winner);
    return;
  }

  if (!options.skipCombatToast && result.combat) {
    showCombatToast(result.combat);
  }

  if (turnStarted && !options.skipTurnBanner) showTurnBanner(turnStarted.player);
}

function buildComputerMoveHighlight(
  action: GameMove,
  before: GameState,
  after: GameState,
): ComputerMoveHighlight {
  const fromCells = new Set<string>();
  const toCells = new Set<string>();
  const slides: ComputerMoveSlide[] = [];
  let description = "Computer made a move.";

  switch (action.kind) {
    case "move": {
      const pawn = findPawn(before, action.pawnId);
      if (pawn) {
        const fromKey = coordKey(pawn);
        fromCells.add(fromKey);
        slides.push({ pieceId: pawn.id, kind: "pawn", fromKey, toKey: coordKey(action.to) });
      }
      toCells.add(coordKey(action.to));
      description = "Computer moved a pawn.";
      break;
    }

    case "shift": {
      const fromKey = coordKey(action.from);
      const toKey = coordKey(action.to);
      fromCells.add(fromKey);
      toCells.add(toKey);
      slides.push({ kind: "ap", fromKey, toKey });
      description = "Computer shifted an AP stack.";
      break;
    }

    case "charge": {
      const pawn = findPawn(before, action.pawnId) ?? findPawn(after, action.pawnId);
      if (pawn) toCells.add(coordKey(pawn));
      const total = action.ap.row + action.ap.col;
      description = `Computer charged a pawn (${total} AP).`;
      break;
    }

    case "attack": {
      const pawn = findPawn(before, action.pawnId);
      if (pawn) toCells.add(coordKey(pawn));
      const target =
        findPawn(before, action.targetPawnId) ?? findPawn(after, action.targetPawnId);
      if (target) toCells.add(coordKey(target));
      description = "Computer attacked with a pawn.";
      break;
    }

    case "split": {
      const pawn = findPawn(before, action.pawnId);
      if (pawn) toCells.add(coordKey(pawn));
      toCells.add(coordKey(action.to));
      description = "Computer split a pawn.";
      break;
    }

    case "endTurn": {
      description = "Computer ended its turn.";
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

/** Slide moved pawns/AP stacks from their previous cell to the new one (transform-free so board rotation still works). */
function animateComputerMoveSlides(highlight: ComputerMoveHighlight): void {
  if (highlight.slides.length === 0) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  for (const slide of highlight.slides) {
    const fromCell = board.querySelector<HTMLElement>(
      `.cell[data-cell-key="${slide.fromKey}"]`,
    );
    const toCell = board.querySelector<HTMLElement>(
      `.cell[data-cell-key="${slide.toKey}"]`,
    );
    let piece: HTMLElement | null = null;
    if (slide.kind === "pawn") {
      piece = slide.pieceId
        ? board.querySelector<HTMLElement>(`.pawn[data-piece-id="${slide.pieceId}"]`)
        : (toCell?.querySelector<HTMLElement>(".pawn") ?? null);
    } else {
      piece = toCell?.querySelector<HTMLElement>(".ap-stack") ?? null;
    }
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

/**
 * Turn-start AP animation: stacks slide one cell away from the generator,
 * stacks pushed off the last cell fade out, and new AP pop out of the
 * generator into the first cell of each track.
 */
function animateTurnStartAp(before: GameState, after: GameState): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const player = after.currentPlayer;
  if (before.currentPlayer === player) return;
  const spawnTotal = Math.max(0, Math.floor(CONFIG.rules.apSpawnPerTurn));
  const spawnByAxis = {
    row: Math.ceil(spawnTotal / 2),
    col: Math.floor(spawnTotal / 2),
  };

  for (const old of before.apStacks) {
    if (old.owner !== player) continue;
    const position = getTrackPosition(old, CONFIG);
    if (!position) continue;
    const oldCell = board.querySelector<HTMLElement>(
      `.cell[data-cell-key="${coordKey(old)}"]`,
    );
    if (!oldCell) continue;
    const cells = getApTrackCells(player, position.axis, CONFIG);
    const nextIndex = position.index + 1;
    if (nextIndex < cells.length) {
      const destination = cells[nextIndex];
      if (!destination) continue;
      const destCell = board.querySelector<HTMLElement>(
        `.cell[data-cell-key="${coordKey(destination)}"]`,
      );
      const piece = destCell?.querySelector<HTMLElement>(".ap-stack");
      if (!destCell || !piece || typeof piece.animate !== "function") continue;
      const dx = oldCell.offsetLeft - destCell.offsetLeft;
      const dy = oldCell.offsetTop - destCell.offsetTop;
      if (dx === 0 && dy === 0) continue;
      piece.animate(
        [{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }],
        {
          duration: Math.max(0, CONFIG.ui.apShiftSlideMs),
          easing: "cubic-bezier(0.22, 0.8, 0.3, 1)",
        },
      );
    } else {
      const ghost = makeApStackElement(
        { owner: old.owner, row: old.row, col: old.col, count: old.count },
        true,
      );
      ghost.classList.add("is-expiring-ghost");
      oldCell.appendChild(ghost);
      const duration = Math.max(0, CONFIG.ui.apExpireFadeMs);
      if (typeof ghost.animate === "function") {
        const animation = ghost.animate(
          [{ opacity: 1 }, { opacity: 0 }],
          { duration, easing: "ease-in", fill: "forwards" },
        );
        animation.addEventListener("finish", () => ghost.remove());
        window.setTimeout(() => ghost.remove(), duration + 120);
      } else {
        ghost.remove();
      }
    }
  }

  for (const axis of ["row", "col"] as const) {
    if ((spawnByAxis[axis] ?? 0) <= 0) continue;
    const first = getApTrackCells(player, axis, CONFIG)[0];
    if (!first) continue;
    const destCell = board.querySelector<HTMLElement>(
      `.cell[data-cell-key="${coordKey(first)}"]`,
    );
    const piece = destCell?.querySelector<HTMLElement>(".ap-stack");
    const generator = board.querySelector<HTMLElement>(
      `.generator[data-generator="${player}"]`,
    );
    if (!destCell || !piece || !generator || typeof piece.animate !== "function") continue;
    const dx = generator.offsetLeft - destCell.offsetLeft;
    const dy = generator.offsetTop - destCell.offsetTop;
    piece.animate(
      [
        { translate: `${dx}px ${dy}px`, scale: "0.2", opacity: 0.15 },
        { translate: "0px 0px", scale: "1", opacity: 1 },
      ],
      {
        duration: Math.max(0, CONFIG.ui.apSpawnPopMs),
        easing: "cubic-bezier(0.2, 0.9, 0.3, 1.15)",
      },
    );
  }
}

/** Animate the opening turn's AP popping out of the generator. */
function animateOpeningApSpawn(): void {
  if (game.winner !== null) return;
  const before: GameState = {
    ...game,
    currentPlayer: otherPlayer(game.currentPlayer),
    apStacks: [],
  };
  animateTurnStartAp(before, game);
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
 * In single-player mode, queue the computer's next move whenever it is the
 * computer's turn. Applying a move calls this again, so a full turn (a move,
 * a shift, an action and/or endTurn) is played one step at a time with a
 * re-render in between.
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
    performMove(result.move, { fromComputer: true });
  };

  computerTimer = window.setTimeout(run, delayMs);
}

function performMove(
  action: GameMove,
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
      dismissSpend();
      clearToast();
      hideTurnBanner();
      mode = null;
      render();
      context.link.send({ t: "action", action });
      return;
    }
  }

  const before = game;
  const result = applyMove(game, action, CONFIG);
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
  if (spendState) dismissSpend();
  if (fromRemote) closeModal();
  // Let a battle report finish its own timer while the computer plays its
  // next move; a new combat report replaces it, and game-over dialogs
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

  const turnScoredEvent = result.events.find(
    (event): event is TurnScoredEvent => event.type === "turnScored",
  );
  const roundEndedEvent = result.events.find(
    (event): event is RoundEndedEvent => event.type === "roundEnded",
  );
  const animateScoring = scoringAnimationNeeded(turnScoredEvent, before, result.state);
  if (!animateScoring) {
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
  if (animateScoring) {
    startScoringAnimation(turnScoredEvent, roundEndedEvent, before, result.state, () => {
      handleResult(result, { skipCombatToast: true, skipTurnBanner: true });
      scheduleComputerMoveIfNeeded(nextComputerDelay);
    });
  }

  render();
  if (result.events.some((event) => event.type === "turnStarted")) {
    animateTurnStartAp(before, result.state);
  }
  broadcastHostState({ kind: "action", events: result.events, combat: result.combat });

  if (shownComputerMove) {
    if (result.combat === null && toastHost.childElementCount === 0) {
      showToast(shownComputerMove.description, {
        kind: "info",
        durationMs: CONFIG.ui.computerMoveHighlightMs,
      });
    }
    animateComputerMoveSlides(shownComputerMove);
  }

  if (animateScoring) {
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
    dismissSpend();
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
  dismissSpend();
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
  animateOpeningApSpawn();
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
    dismissSpend();
    closeModal();
    clearToast();
    hideTurnBanner();
    mode = null;
    render();
    context.link.send({ t: "undo" });
    return;
  }

  if (context.kind === "solo") {
    // Roll back to the start of the human's most recent turn, undoing both
    // the computer's reply and any moves the human had already made in the
    // current turn, so the computer does not immediately replay its move.
    const rollbackIndex = soloRollbackIndex();
    if (rollbackIndex < 0) return;
    const previous = history[rollbackIndex];
    if (!previous) return;
    cancelComputerMove();
    history.length = rollbackIndex;
    closePopover();
    dismissSpend();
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
  dismissSpend();
  closeModal();
  clearToast();
  hideTurnBanner();
  mode = null;
  game = previous;
  cancelScoringAnimation();
  render();
  showToast("Move undone.", { kind: "info" });
  broadcastHostState({ kind: "undo" });
}

function cancelMode(): void {
  if ((mode === null && spendState === null) || scoringActive) return;
  if (spendState !== null) dismissSpend();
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

function selectPawn(pawn: Pawn): void {
  if (!canActNow()) return;
  if (pawn.owner !== game.currentPlayer) {
    showToast(`That pawn belongs to ${playerLabel(pawn.owner)}.`, { kind: "error" });
    return;
  }
  if (mode?.kind === "pawn" && mode.pawnId === pawn.id) {
    cancelMode();
    return;
  }
  hideTurnBanner();
  closePopover();
  mode = { kind: "pawn", pawnId: pawn.id };
  render();
}

function selectApStack(coord: Coord, stack: ApStack): void {
  if (!canActNow()) return;
  if (stack.owner !== game.currentPlayer) {
    showToast(`That AP stack belongs to ${playerLabel(stack.owner)}.`, { kind: "error" });
    return;
  }
  if (game.shiftsLeft <= 0) {
    showToast("You already shifted an AP stack this turn.", { kind: "info" });
    return;
  }
  if (
    mode?.kind === "apShift" &&
    mode.from.row === coord.row &&
    mode.from.col === coord.col
  ) {
    cancelMode();
    return;
  }
  hideTurnBanner();
  closePopover();
  mode = { kind: "apShift", from: coord };
  render();
}

function handleBoardClick(event: MouseEvent): void {
  const target = event.target;
  if (
    !(target instanceof Element) ||
    modalOpen ||
    scoringActive ||
    game.winner !== null ||
    spendState !== null
  ) {
    return;
  }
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
  const clickedStack = getApStackAt(game, coord);

  if (mode) {
    const view = buildModeView(mode);
    switch (mode.kind) {
      case "pawn": {
        if (view.targetCells.has(key)) {
          performMove({ kind: "move", pawnId: mode.pawnId, to: coord });
          return;
        }
        if (view.apCells.has(key) && !clickedStack) {
          showToast("There is no AP in that track cell.", { kind: "info" });
          return;
        }
        if (clickedPawn) {
          if (clickedPawn.owner !== game.currentPlayer) {
            showToast(`That pawn belongs to ${playerLabel(clickedPawn.owner)}.`, { kind: "error" });
            return;
          }
          selectPawn(clickedPawn);
          return;
        }
        if (clickedStack) {
          if (clickedStack.owner !== game.currentPlayer) {
            showToast(`That AP stack belongs to ${playerLabel(clickedStack.owner)}.`, {
              kind: "error",
            });
            return;
          }
          selectApStack(coord, clickedStack);
          return;
        }
        cancelMode();
        return;
      }
      case "apShift": {
        if (view.targetCells.has(key)) {
          performMove({ kind: "shift", from: mode.from, to: coord });
          return;
        }
        if (view.blockedCells.has(key)) {
          showToast(
            `That cell cannot hold the stack (max ${CONFIG.rules.apStackCap} AP).`,
            { kind: "error" },
          );
          return;
        }
        if (clickedStack) {
          selectApStack(coord, clickedStack);
          return;
        }
        cancelMode();
        return;
      }
      case "attackTarget": {
        if (
          clickedPawn &&
          clickedPawn.owner !== game.currentPlayer &&
          view.targetCells.has(key)
        ) {
          startSpend({
            action: "attack",
            pawnId: mode.pawnId,
            targetPawnId: clickedPawn.id,
          });
          return;
        }
        if (clickedPawn && clickedPawn.owner === game.currentPlayer) {
          selectPawn(clickedPawn);
          return;
        }
        rejectTarget();
        return;
      }
      case "splitTarget": {
        if (view.targetCells.has(key)) {
          startSpend({ action: "split", pawnId: mode.pawnId, to: coord });
          return;
        }
        if (clickedPawn && clickedPawn.owner === game.currentPlayer) {
          selectPawn(clickedPawn);
          return;
        }
        rejectTarget();
        return;
      }
    }
  }

  if (clickedPawn) {
    if (clickedPawn.owner !== game.currentPlayer) {
      showToast(`That pawn belongs to ${playerLabel(clickedPawn.owner)}.`, { kind: "error" });
      return;
    }
    selectPawn(clickedPawn);
    return;
  }

  if (clickedStack) {
    if (clickedStack.owner !== game.currentPlayer) {
      showToast(`That AP stack belongs to ${playerLabel(clickedStack.owner)}.`, {
        kind: "error",
      });
      return;
    }
    selectApStack(coord, clickedStack);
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
    if (modalOpen || scoringActive || spendState !== null) return;
    undoLast();
  });
  resetBtn.addEventListener("click", () => {
    if (modalOpen || scoringActive || spendState !== null) return;
    openResetConfirm();
  });
  leaveMatchBtn.addEventListener("click", () => {
    if (modalOpen || scoringActive || spendState !== null) return;
    if (playContext.kind === "local" || playContext.kind === "solo") openLocalLeaveConfirm();
    else openLeaveConfirm();
  });
  cancelBtn.addEventListener("click", cancelMode);
  endTurnBtn.addEventListener("click", () => {
    if (!canActNow()) return;
    hideTurnBanner();
    performMove({ kind: "endTurn" });
  });
  board.addEventListener("click", handleBoardClick);
  document.addEventListener("pointerdown", (event) => {
    if (!popoverOpen) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (popover.contains(target)) return;
    // The spend panel stays open while its inline AP selectors are used.
    if (spendState !== null) return;
    if (target instanceof Element && target.closest(".cell")) {
      closePopover();
      return;
    }
    if (mode?.kind === "pawn" && !modalOpen && spendState === null) {
      mode = null;
      render();
      return;
    }
    closePopover();
  });
  modalLayer.addEventListener("click", (event) => {
    if (event.target === modalLayer && modalDismissible) closeModal();
  });
  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (spendState !== null) {
      cancelSpend();
    } else if (modalOpen) {
      if (modalDismissible) closeModal();
    } else if (mode !== null || popoverOpen) {
      cancelMode();
    }
  });
  window.addEventListener("resize", () => {
    closePopover();
    scheduleFit();
    if (spendState !== null) {
      requestAnimationFrame(() => {
        if (spendState !== null) syncSpendPopover();
      });
    }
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
  moveIndicatorIcon.innerHTML = ICONS.step;
  shiftIndicatorIcon.innerHTML = ICONS.swap;
  actionIndicatorIcon.innerHTML = ACTION_ICONS.attack;
  topScoreLabel.textContent = playerLabel("top");
  bottomScoreLabel.textContent = playerLabel("bottom");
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
