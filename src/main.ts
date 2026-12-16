import { CONFIG, otherPlayer } from "./config.ts";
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
  getEmpowerBonus,
  getPawnAt,
  getPlacementCells,
  getRegularMoveTargets,
  getSwapTargets,
  getTokenAt,
  getTokenStepTargets,
  getTokenZone,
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
  | { kind: "tokenMoveLine"; pawnId: string; tokenId: string }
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

type PlayContext = { kind: "home" } | { kind: "local" } | OnlineContext;

interface PendingAttempt {
  token: number;
  controller: AbortController;
}

const HOST_SIDE: PlayerId = "bottom";
const GUEST_SIDE: PlayerId = "top";

let game: GameState = createInitialState(CONFIG);
let mode: Mode | null = null;
let history: GameState[] = [];
let popoverOpen = false;
let modalOpen = false;
let modalDismissible = false;
let bannerTimer: number | undefined;
let toastTimer: number | undefined;
let fitFrame = 0;

/** Where the current screen belongs: the menu, local pass-and-play, or an online match. */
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
      hint: "Step: choose a highlighted cell.",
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
    hint:
      activeMode.kind === "tokenSplit"
        ? `Split: choose a highlighted adjacent cell in ${line}.`
        : `Movement: choose any highlighted cell in ${line}.`,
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
  if (token.consumed) tokenEl.classList.add("is-consumed");
  else if (definition.passive) tokenEl.classList.add("is-passive");
  tokenEl.setAttribute("aria-hidden", "true");
  tokenEl.innerHTML = TOKEN_ICONS[token.type];
  return tokenEl;
}

function renderBoard(view: ModeView | null): void {
  const size = CONFIG.boardSize;
  const fragment = document.createDocumentFragment();

  for (let gridRow = 0; gridRow < size + 2; gridRow += 1) {
    for (let gridCol = 0; gridCol < size + 2; gridCol += 1) {
      const onTopOrBottomEdge = gridRow === 0 || gridRow === size + 1;
      const onLeftOrRightEdge = gridCol === 0 || gridCol === size + 1;

      if (onTopOrBottomEdge && onLeftOrRightEdge) {
        const corner = make("div", "corner-cell");
        corner.setAttribute("aria-hidden", "true");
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
      fragment.appendChild(cell);
    }
  }

  board.replaceChildren(fragment);
}

function idleHintText(): string {
  if (guestIsWaiting()) return "Waiting for the host…";
  if (playContext.kind === "online" && playContext.side !== game.currentPlayer) {
    return `Waiting for ${playerLabel(game.currentPlayer)}…`;
  }
  if (playContext.kind === "online") return "Your turn — tap a pawn, token, or hand token.";
  return "Tap a pawn, token, or hand token.";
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

  if (game.winner !== null) {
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

  undoBtn.disabled = !hasUndoAvailable() || guestIsWaiting();
  resetBtn.disabled = guestIsWaiting();
}

function renderHand(player: PlayerId): void {
  const section = player === "top" ? topHandSection : bottomHandSection;
  const list = player === "top" ? topHand : bottomHand;
  const isActivePlayer = game.winner === null && game.currentPlayer === player;
  const canPick = isActivePlayer && (playContext.kind !== "online" || (playContext.side === player && !guestIsWaiting()));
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
      detail = `Gain +${CONFIG.rules.chargeTokenGain} charges`;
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
      if (preview.effect === "movement") {
        if (preview.cells.length === 0) {
          disabled = true;
          detail = `Blocked on ${line}`;
        } else {
          detail = `Move along ${line} until blocked`;
        }
      } else if (pawn.charges < CONFIG.rules.splitMinCharges) {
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
        } else if (preview.effect === "movement") {
          mode = { kind: "tokenMoveLine", pawnId: pawn.id, tokenId: token.id };
          render();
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

  const stepCost = CONFIG.rules.pawnMoveChargeCost;
  const stepTargets = getRegularMoveTargets(game, pawn.id, CONFIG);
  const minCharges = stepCost + (CONFIG.rules.allowLastChargeMove ? 0 : 1);
  let stepDetail: string;
  let stepDisabled = false;

  if (stepTargets.length === 0) {
    stepDisabled = true;
    stepDetail =
      pawn.charges < minCharges ? `Needs ${minCharges}+ charges` : "No free adjacent cell";
  } else if (CONFIG.rules.allowLastChargeMove && pawn.charges - stepCost <= 0) {
    stepDetail = "Spends last charge · pawn is removed";
  } else {
    stepDetail = `Costs ${stepCost} ${pluralize(stepCost, "charge")} · adjacent cell`;
  }

  items.push({
    icon: ICONS.step,
    label: "Step 1 cell",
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

  const titleText = isDraw ? "Stalemate" : `${playerLabel(winner)} wins`;
  const kickerText = isDraw ? "Draw" : "Game over";
  const title = make("h2", `modal-title${isDraw ? "" : ` player-${winner}`}`, titleText);
  const text = isDraw
    ? `No legal manoeuvre remains for ${playerLabel(otherPlayer(game.currentPlayer))}.`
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
    ? "Draw — stalemate"
    : `Game over — ${playerLabel(winner)} wins`;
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
      "Play locally on one phone, or start an online match and send the code to a friend.",
    ),
  );

  if (options.notice) {
    content.appendChild(make("p", "home-notice is-error", options.notice));
  }

  const actions = make("div", "home-actions");
  actions.appendChild(
    makeButton("btn btn-primary", "Create online match", () => {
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
  clearInviteQuery();
  render();
  showTurnBanner(game.currentPlayer);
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
  closePopover();
  closeModal();
  clearToast();
  hideTurnBanner();
  mode = null;
  waitingForHost = false;
  onlineCanUndo = false;
  history = [];
  game = createInitialState(CONFIG);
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
  closePopover();
  closeModal();
  clearToast();
  hideTurnBanner();
  mode = null;
  waitingForHost = false;
  history = [];
  onlineCanUndo = welcome.canUndo;
  game = welcome.state;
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
  if (modalOpen || playContext.kind !== "local") return;
  const content = make("div", "modal-content");
  content.append(
    make("span", "modal-kicker", "Local mode"),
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
    closePopover();
    closeModal();
    clearToast();
    hideTurnBanner();
    mode = null;
    game = message.state;
    render();
    handleResult({ state: game, events: effect.events, combat: effect.combat });
    return;
  }

  game = message.state;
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

function handleResult(result: Pick<SuccessfulActionResult, "state" | "events" | "combat">): void {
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

  if (result.combat) {
    showCombatToast(result.combat);
  } else if (autoPassed) {
    showToast(
      `${playerLabel(autoPassed.player)} has no legal manoeuvres left — turn skipped.`,
      { kind: "info", durationMs: CONFIG.ui.toastMs + 500 },
    );
  }

  if (turnStarted) showTurnBanner(turnStarted.player);
}

function performAction(action: Manoeuvre, options: { fromRemote?: boolean } = {}): void {
  const fromRemote = options.fromRemote === true;
  const context = playContext;

  if (!fromRemote) {
    if (modalOpen || game.winner !== null) return;
    if (context.kind === "online" && context.side !== game.currentPlayer) {
      showToast(`Waiting for ${playerLabel(game.currentPlayer)}…`, { kind: "info" });
      return;
    }
    if (context.kind === "online" && waitingForHost) return;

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
    } else {
      showToast(result.error, { kind: "error" });
    }
    return;
  }

  closePopover();
  if (fromRemote) closeModal();
  clearToast();
  hideTurnBanner();
  mode = null;
  waitingForHost = false;
  game = result.state;
  history.push(before);
  if (history.length > CONFIG.ui.historyLimit) {
    history.splice(0, history.length - CONFIG.ui.historyLimit);
  }

  render();
  handleResult(result);
  broadcastHostState({ kind: "action", events: result.events, combat: result.combat });
}

function resetGame(): void {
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

  closePopover();
  closeModal();
  clearToast();
  hideTurnBanner();
  mode = null;
  waitingForHost = false;
  onlineCanUndo = false;
  history = [];
  game = createInitialState(CONFIG);
  render();
  showTurnBanner(game.currentPlayer);
  broadcastHostState({ kind: "reset" });
}

function undoLast(): void {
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

  const previous = history.pop();
  if (!previous) return;
  closePopover();
  closeModal();
  clearToast();
  hideTurnBanner();
  mode = null;
  game = previous;
  render();
  showToast("Manoeuvre undone.", { kind: "info" });
  broadcastHostState({ kind: "undo" });
}

function cancelMode(): void {
  if (mode === null) return;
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
  if (modalOpen || game.winner !== null) return;
  if (playContext.kind === "online" && (playContext.side !== game.currentPlayer || waitingForHost)) {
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
  if (!(target instanceof Element) || modalOpen || game.winner !== null) return;
  if (playContext.kind === "online" && (playContext.side !== game.currentPlayer || waitingForHost)) {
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
  if (!(target instanceof Element) || modalOpen || game.winner !== null) return;
  if (playContext.kind === "online") {
    if (playContext.side !== game.currentPlayer) {
      showToast(`Waiting for ${playerLabel(game.currentPlayer)}…`, { kind: "info" });
      return;
    }
    if (waitingForHost) return;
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
      case "tokenMoveLine":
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
    if (modalOpen || popoverOpen) return;
    undoLast();
  });
  resetBtn.addEventListener("click", () => {
    if (modalOpen || popoverOpen) return;
    openResetConfirm();
  });
  leaveMatchBtn.addEventListener("click", () => {
    if (modalOpen || popoverOpen) return;
    if (playContext.kind === "local") openLocalLeaveConfirm();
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
