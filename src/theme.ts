import type { GameConfig } from "./types.ts";
import { PLAYER_IDS } from "./types.ts";

/** Copies config colours and timing values onto CSS custom properties. */
export function applyTheme(config: GameConfig): void {
  const root = document.documentElement;
  const set = (name: string, value: string): void => {
    root.style.setProperty(name, value);
  };

  set("--bg", config.theme.background);
  set("--on-color", config.theme.onColor);
  set("--surface", config.theme.surface);
  set("--surface-raised", config.theme.surfaceRaised);
  set("--border", config.theme.border);
  set("--text", config.theme.text);
  set("--text-muted", config.theme.textMuted);
  set("--text-faint", config.theme.textFaint);
  set("--cell", config.theme.cell);
  set("--cell-ink", config.theme.cellInk);
  set("--highlight", config.theme.highlight);
  set("--highlight-ink", config.theme.highlightInk);
  set("--changed", config.theme.changedCharge);
  set("--danger", config.theme.danger);
  set("--overlay", config.theme.overlay);
  set("--shadow", config.theme.shadow);
  set("--turn-banner-ms", `${config.ui.turnBannerMs}ms`);
  set("--computer-move-ms", `${config.ui.computerMoveHighlightMs}ms`);
  set("--kill-bonus-pop-ms", `${config.ui.killBonusPopMs}ms`);
  set("--scoring-value-change-ms", `${config.ui.scoringValueChangeMs}ms`);
  set("--ap-shift-ms", `${config.ui.apShiftSlideMs}ms`);
  set("--ap-expire-ms", `${config.ui.apExpireFadeMs}ms`);
  set("--ap-spawn-ms", `${config.ui.apSpawnPopMs}ms`);

  for (const player of PLAYER_IDS) {
    const palette = config.players[player];
    set(`--${player}`, palette.color);
    set(`--${player}-strong`, palette.strongColor);
    set(`--${player}-deep`, palette.deepColor);
    set(`--${player}-light`, palette.lightColor);
    set(`--${player}-action`, palette.actionColor);
    set(`--${player}-action-ink`, palette.actionInk);
  }

  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = config.theme.background;
}
