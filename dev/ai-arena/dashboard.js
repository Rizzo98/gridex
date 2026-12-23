(() => {
  "use strict";

  const PARTICIPANTS = ["A", "B"];
  const WEIGHT_KEYS = ["charge", "pawn", "advancement", "centerColumn", "score", "zoneControl", "zoneCharge", "ap"];
  const STATUS_LABELS = {
    idle: "Idle",
    running: "Running",
    stopping: "Stopping",
    complete: "Complete",
    stopped: "Stopped",
    error: "Error",
  };
  const TERMINATION_LABELS = {
    score: "Reached win score",
    elimination: "Elimination",
    adjudicated: "Cap · score/material",
    "engine-draw": "Engine draw",
    "cap-draw": "Cap · draw",
    "no-moves": "No legal move",
  };

  let bootstrap = null;
  let currentSnapshot = null;
  let bannerIsRunError = false;
  let dismissedRunError = null;
  let starting = false;
  let eventSource = null;

  const byId = (id) => document.getElementById(id);
  const query = (selector, root = document) => root.querySelector(selector);
  const queryAll = (selector, root = document) => [...root.querySelectorAll(selector)];
  const fragment = () => document.createDocumentFragment();

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function clear(node) {
    node.replaceChildren();
  }

  function getPath(object, path) {
    return path.split(".").reduce((value, key) => {
      if (value === null || value === undefined) return undefined;
      return value[key];
    }, object);
  }

  function setPath(object, path, value) {
    const keys = path.split(".");
    let target = object;
    for (let index = 0; index < keys.length - 1; index += 1) {
      const key = keys[index];
      if (target[key] === null || typeof target[key] !== "object") target[key] = {};
      target = target[key];
    }
    target[keys[keys.length - 1]] = value;
  }

  function inputNumber(input) {
    if (!input) return Number.NaN;
    const raw = input.value.trim();
    return raw === "" ? Number.NaN : Number(raw);
  }

  function formatPercent(value, digits = 1) {
    if (!Number.isFinite(value)) return "—";
    return `${(value * 100).toFixed(digits)}%`;
  }

  function formatNumber(value, digits = 1) {
    if (!Number.isFinite(value)) return "—";
    return value.toFixed(digits);
  }

  function formatDuration(ms) {
    if (!Number.isFinite(ms) || ms < 0) return "—";
    if (ms < 1000) return `${Math.round(ms)} ms`;
    if (ms < 10_000) return `${(ms / 1000).toFixed(1)} s`;
    if (ms < 60_000) return `${Math.round(ms / 1000)} s`;
    const minutes = Math.floor(ms / 60_000);
    const seconds = Math.round((ms % 60_000) / 1000);
    return `${minutes}m ${seconds}s`;
  }

  function participantStats(stats, participant) {
    return stats?.participants?.find((entry) => entry.participant === participant) ?? null;
  }

  function cardFor(participant) {
    return query(`.ai-card[data-participant="${participant}"]`);
  }

  function selectedProfile(participant) {
    const card = cardFor(participant);
    if (!card || !bootstrap) return null;
    const id = query('[data-role="preset"]', card)?.value;
    return bootstrap.roster.find((profile) => profile.id === id) ?? null;
  }

  // ── setup: AI cards ─────────────────────────────────────────────────────

  function renderWeightFields(participant) {
    const card = cardFor(participant);
    if (!card || !bootstrap) return;
    const container = query('[data-role="weights"]', card);
    if (container.childElementCount > 0) return;
    for (const field of bootstrap.fields.weights) {
      const label = element("label", "field");
      label.title = field.hint;
      label.appendChild(element("span", undefined, field.label));
      const input = document.createElement("input");
      input.type = "number";
      input.step = "any";
      input.dataset.weightKey = field.key;
      input.title = field.hint;
      label.appendChild(input);
      container.appendChild(label);
    }
  }

  function populatePresetOptions(participant) {
    const card = cardFor(participant);
    if (!card || !bootstrap) return;
    const select = query('[data-role="preset"]', card);
    clear(select);
    for (const profile of bootstrap.roster) {
      const option = document.createElement("option");
      option.value = profile.id;
      option.textContent =
        profile.source === "trained" ? `${profile.name} · trained` : profile.name;
      option.title = profile.description;
      select.appendChild(option);
    }
  }

  function fillAiCard(participant, values) {
    const card = cardFor(participant);
    if (!card) return;
    query('[data-role="name"]', card).value = values.name ?? "";
    query('[data-role="maxDepth"]', card).value = String(values.maxDepth ?? "");

    const unlimited = values.timeBudgetMs === null || values.timeBudgetMs === undefined;
    const timeUnlimited = query('[data-role="timeUnlimited"]', card);
    const timeBudget = query('[data-role="timeBudget"]', card);
    timeUnlimited.checked = unlimited;
    timeBudget.disabled = unlimited;
    timeBudget.value = unlimited ? timeBudget.value || "0" : String(values.timeBudgetMs);

    const uniform = values.temperature === null || values.temperature === undefined;
    const temperatureUniform = query('[data-role="temperatureUniform"]', card);
    const temperature = query('[data-role="temperature"]', card);
    temperatureUniform.checked = uniform;
    temperature.disabled = uniform;
    temperature.value = uniform ? temperature.value || "0" : String(values.temperature);

    for (const input of queryAll("[data-weight-key]", card)) {
      const key = input.dataset.weightKey;
      input.value = String(values.weights?.[key] ?? "");
    }
  }

  function applyProfile(participant, profile, { setName = true } = {}) {
    if (!profile) return;
    const card = cardFor(participant);
    if (!card) return;
    const currentName = query('[data-role="name"]', card).value;
    fillAiCard(participant, {
      ...profile,
      name: setName ? profile.name : currentName,
    });
    updateAiDescription(participant);
    updateCustomTag(participant);
  }

  function updateAiDescription(participant) {
    const card = cardFor(participant);
    if (!card) return;
    const profile = selectedProfile(participant);
    query('[data-role="description"]', card).textContent = profile?.description ?? "";
  }

  function weightsEqual(a, b) {
    for (const key of WEIGHT_KEYS) {
      if (a?.[key] !== b?.[key]) return false;
    }
    return true;
  }

  function effectiveAi(card) {
    const timeUnlimited = query('[data-role="timeUnlimited"]', card).checked;
    const temperatureUniform = query('[data-role="temperatureUniform"]', card).checked;
    const weights = {};
    for (const input of queryAll("[data-weight-key]", card)) {
      weights[input.dataset.weightKey] = inputNumber(input);
    }
    return {
      name: query('[data-role="name"]', card).value.trim(),
      preset: query('[data-role="preset"]', card).value || null,
      maxDepth: inputNumber(query('[data-role="maxDepth"]', card)),
      timeBudgetMs: timeUnlimited ? null : inputNumber(query('[data-role="timeBudget"]', card)),
      temperature: temperatureUniform ? null : inputNumber(query('[data-role="temperature"]', card)),
      weights,
    };
  }

  function updateCustomTag(participant) {
    const card = cardFor(participant);
    if (!card) return;
    const tag = query('[data-role="custom-tag"]', card);
    tag.hidden = !isAiCustomized(participant);
  }

  function isAiCustomized(participant) {
    const card = cardFor(participant);
    const profile = selectedProfile(participant);
    if (!card || !profile) return false;
    const current = effectiveAi(card);
    return (
      current.maxDepth !== profile.maxDepth ||
      current.timeBudgetMs !== profile.timeBudgetMs ||
      current.temperature !== profile.temperature ||
      !weightsEqual(current.weights, profile.weights)
    );
  }

  function attachAiListeners(participant) {
    const card = cardFor(participant);
    if (!card) return;
    query('[data-role="preset"]', card).addEventListener("change", () => {
      const profile = selectedProfile(participant);
      applyProfile(participant, profile, { setName: true });
    });
    card.addEventListener("input", (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.matches('[data-role="timeUnlimited"]')) {
        query('[data-role="timeBudget"]', card).disabled = target.checked;
      }
      if (target.matches('[data-role="temperatureUniform"]')) {
        query('[data-role="temperature"]', card).disabled = target.checked;
      }
      updateCustomTag(participant);
    });
    query('[data-role="reset-ai"]', card).addEventListener("click", () => {
      const profile = selectedProfile(participant);
      applyProfile(participant, profile, { setName: true });
    });
  }

  // ── setup: game configuration ───────────────────────────────────────────

  function renderSchemaFields(container, fields, source, pathPrefix = "") {
    clear(container);
    for (const field of fields) {
      const label = element("label", "field");
      label.title = field.hint ?? "";
      label.appendChild(element("span", undefined, field.label));
      let control;
      if (field.kind === "select") {
        control = document.createElement("select");
        for (const optionValue of field.options ?? []) {
          const option = document.createElement("option");
          option.value = optionValue;
          option.textContent = optionValue;
          control.appendChild(option);
        }
        control.value = String(getPath(source, field.path) ?? "");
      } else {
        control = document.createElement("input");
        control.type = "number";
        control.step = String(field.step ?? (field.integer ? 1 : "any"));
        if (field.min !== undefined) control.min = String(field.min);
        if (field.max !== undefined) control.max = String(field.max);
        if (field.integer) control.inputMode = "numeric";
        const value = getPath(source, field.path);
        control.value = typeof value === "number" ? String(value) : "";
      }
      control.dataset.gamePath = pathPrefix ? `${pathPrefix}.${field.path}` : field.path;
      if (field.redrawZones) control.dataset.redrawZones = "true";
      control.title = field.hint ?? "";
      label.appendChild(control);
      container.appendChild(label);
    }
  }

  function zoneGridSize(boardSize, zoneSize) {
    if (!Number.isInteger(boardSize) || !Number.isInteger(zoneSize)) return 0;
    if (boardSize < 1 || zoneSize < 1) return 0;
    return Math.max(1, Math.ceil(boardSize / zoneSize));
  }

  function renderZoneGrid(values) {
    const container = byId("zoneValues");
    if (!container) return;
    let size = values.length;
    for (const row of values) size = Math.max(size, Array.isArray(row) ? row.length : 0);
    size = Math.max(1, size);
    container.style.setProperty("--cols", String(size));
    const next = fragment();
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.step = "1";
        input.value = String(values[row]?.[col] ?? 0);
        input.dataset.zoneRow = String(row);
        input.dataset.zoneCol = String(col);
        input.title = `Zone (${row + 1}, ${col + 1})`;
        input.setAttribute("aria-label", `Zone value row ${row + 1}, column ${col + 1}`);
        next.appendChild(input);
      }
    }
    container.replaceChildren(next);
    updateZoneGridHint();
  }

  function readZoneGrid() {
    const inputs = queryAll("#zoneValues input");
    let size = 0;
    for (const input of inputs) {
      size = Math.max(size, Number(input.dataset.zoneRow) + 1, Number(input.dataset.zoneCol) + 1);
    }
    if (size === 0) return [];
    const grid = Array.from({ length: size }, () => new Array(size).fill(0));
    for (const input of inputs) {
      const row = Number(input.dataset.zoneRow);
      const col = Number(input.dataset.zoneCol);
      if (!Number.isInteger(row) || !Number.isInteger(col)) continue;
      grid[row][col] = inputNumber(input);
    }
    return grid;
  }

  function readGameNumber(path) {
    const input = query(`#runForm [data-game-path="${path}"]`);
    return inputNumber(input);
  }

  function updateZoneGridHint() {
    const hint = byId("zoneGridHint");
    if (!hint) return;
    const boardSize = readGameNumber("boardSize");
    const zoneSize = readGameNumber("zones.size");
    const grid = zoneGridSize(boardSize, zoneSize);
    if (!grid) {
      hint.textContent = "Enter a board size and zone size to size the zone grid.";
      return;
    }
    hint.textContent = `${grid} × ${grid} grid for board size ${boardSize} and zone size ${zoneSize}.`;
    const zoneSizeInput = query('#runForm [data-game-path="zones.size"]');
    if (zoneSizeInput && Number.isInteger(boardSize)) {
      zoneSizeInput.max = String(Math.max(1, boardSize));
    }
  }

  function updatePawnBounds() {
    const boardSize = readGameNumber("boardSize");
    if (!Number.isInteger(boardSize) || boardSize < 1) return;
    for (const input of queryAll(".pawn-row input")) {
      if (input.dataset.pawnField === "row" || input.dataset.pawnField === "col") {
        input.max = String(boardSize - 1);
      }
    }
  }

  function resizeZoneGrid() {
    if (!bootstrap) return;
    const boardSize = readGameNumber("boardSize");
    const zoneSize = readGameNumber("zones.size");
    const grid = zoneGridSize(boardSize, zoneSize);
    if (!grid) {
      updateZoneGridHint();
      return;
    }
    const current = readZoneGrid();
    const next = Array.from({ length: grid }, (_, row) =>
      Array.from({ length: grid }, (_, col) => current[row]?.[col] ?? 0),
    );
    renderZoneGrid(next);
    updateZoneGridHint();
    updatePawnBounds();
  }

  function renderPawns(owner, pawns) {
    const container = byId(owner === "top" ? "topPawns" : "bottomPawns");
    if (!container) return;
    const boardSize = readGameNumber("boardSize");
    const maxCoord = Number.isInteger(boardSize) && boardSize > 0 ? boardSize - 1 : undefined;
    const next = fragment();
    pawns.forEach((pawn, index) => {
      const row = element("div", "pawn-row");
      for (const fieldName of ["row", "col", "charges"]) {
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.step = "1";
        input.inputMode = "numeric";
        input.value = String(pawn[fieldName] ?? 0);
        input.dataset.pawnOwner = owner;
        input.dataset.pawnField = fieldName;
        input.setAttribute("aria-label", `${owner} pawn ${index + 1} ${fieldName}`);
        if ((fieldName === "row" || fieldName === "col") && maxCoord !== undefined) {
          input.max = String(maxCoord);
        }
        row.appendChild(input);
      }
      const remove = element("button", "icon-btn", "×");
      remove.type = "button";
      remove.disabled = pawns.length <= 1;
      remove.setAttribute("aria-label", `Remove ${owner} pawn ${index + 1}`);
      remove.addEventListener("click", () => {
        const current = readPawns(owner);
        current.splice(index, 1);
        if (current.length > 0) renderPawns(owner, current);
      });
      row.appendChild(remove);
      next.appendChild(row);
    });
    container.replaceChildren(next);
  }

  function readPawns(owner) {
    const container = byId(owner === "top" ? "topPawns" : "bottomPawns");
    if (!container) return [];
    return queryAll(".pawn-row", container).map((row) => ({
      row: inputNumber(query('[data-pawn-field="row"]', row)),
      col: inputNumber(query('[data-pawn-field="col"]', row)),
      charges: inputNumber(query('[data-pawn-field="charges"]', row)),
    }));
  }

  function addPawn(owner) {
    const current = readPawns(owner);
    const boardSize = readGameNumber("boardSize");
    const occupied = new Set();
    for (const pawn of [...readPawns("top"), ...readPawns("bottom")]) {
      occupied.add(`${pawn.row},${pawn.col}`);
    }
    let chosen = { row: 0, col: 0 };
    if (Number.isInteger(boardSize) && boardSize > 0) {
      outer: for (let row = 0; row < boardSize; row += 1) {
        for (let col = 0; col < boardSize; col += 1) {
          if (!occupied.has(`${row},${col}`)) {
            chosen = { row, col };
            break outer;
          }
        }
      }
    }
    current.push({ row: chosen.row, col: chosen.col, charges: 2 });
    renderPawns(owner, current);
  }

  function readGameFromForm() {
    const game = {
      startingPlayer: "",
      boardSize: 0,
      players: {
        top: { pawns: readPawns("top") },
        bottom: { pawns: readPawns("bottom") },
      },
      rules: {},
      zones: {
        size: 0,
        values: readZoneGrid(),
        killBonusCap: 0,
        winScore: 0,
      },
    };
    for (const control of queryAll("#runForm [data-game-path]")) {
      const path = control.dataset.gamePath;
      const value =
        control instanceof HTMLSelectElement ? control.value : inputNumber(control);
      setPath(game, path, value);
    }
    return game;
  }

  function readRunSettings() {
    const form = byId("runForm");
    const seedRaw = byId("seedInput").value.trim();
    const participants = {};
    for (const participant of PARTICIPANTS) {
      const card = cardFor(participant);
      const settings = effectiveAi(card);
      if (isAiCustomized(participant)) settings.preset = null;
      participants[participant] = settings;
    }
    return {
      matches: inputNumber(query("#matchesInput")),
      workers: inputNumber(query("#workersInput")),
      maxMoves: inputNumber(query("#maxMovesInput")),
      adjudicate: byId("adjudicateInput").value,
      swapSides: byId("swapSidesInput").checked,
      seed: seedRaw === "" ? null : seedRaw,
      participants,
      game: readGameFromForm(),
    };
  }

  function updateStartLabel() {
    const count = inputNumber(byId("matchesInput"));
    const label =
      Number.isInteger(count) && count >= 1
        ? `Run ${count} match${count === 1 ? "" : "es"}`
        : "Run matches";
    for (const id of ["startBtn", "headerStartBtn"]) {
      const button = byId(id);
      if (button) button.textContent = label;
    }
  }

  function populateForm() {
    const defaults = bootstrap.defaults;
    byId("matchesInput").value = String(defaults.matches);
    byId("maxMovesInput").value = String(defaults.maxMoves);
    byId("adjudicateInput").value = defaults.adjudicate;
    byId("workersInput").value = String(defaults.workers);
    byId("seedInput").value = defaults.seed ?? "";
    byId("swapSidesInput").checked = defaults.swapSides;
    byId("matchesInput").max = String(bootstrap.limits.maxMatches);
    byId("workersInput").max = String(bootstrap.limits.maxWorkers);
    byId("workersTag").textContent = `server default ${bootstrap.server.workers} worker${
      bootstrap.server.workers === 1 ? "" : "s"
    }`;
    byId("footerMeta").textContent = `${bootstrap.roster.length} AIs available · local server`;

    for (const participant of PARTICIPANTS) {
      const card = cardFor(participant);
      renderWeightFields(participant);
      populatePresetOptions(participant);
      const select = query('[data-role="preset"]', card);
      const preferred = defaults.participants[participant].preset;
      if (preferred && bootstrap.roster.some((profile) => profile.id === preferred)) {
        select.value = preferred;
      } else if (select.options.length > 0) {
        select.value = select.options[0].value;
      }
      fillAiCard(participant, defaults.participants[participant]);
      updateAiDescription(participant);
      attachAiListeners(participant);
      updateCustomTag(participant);
    }

    renderSchemaFields(byId("boardFields"), bootstrap.fields.board, defaults.game);
    renderSchemaFields(byId("rulesFields"), bootstrap.fields.rules, defaults.game.rules, "rules");
    renderZoneGrid(defaults.game.zones.values);
    renderPawns("top", defaults.game.players.top.pawns);
    renderPawns("bottom", defaults.game.players.bottom.pawns);
    updateZoneGridHint();
    updatePawnBounds();
    updateStartLabel();
  }

  function resetForm() {
    if (!bootstrap) return;
    const defaults = bootstrap.defaults;
    byId("matchesInput").value = String(defaults.matches);
    byId("maxMovesInput").value = String(defaults.maxMoves);
    byId("adjudicateInput").value = defaults.adjudicate;
    byId("workersInput").value = String(defaults.workers);
    byId("seedInput").value = defaults.seed ?? "";
    byId("swapSidesInput").checked = defaults.swapSides;
    for (const participant of PARTICIPANTS) {
      const card = cardFor(participant);
      const select = query('[data-role="preset"]', card);
      const preferred = defaults.participants[participant].preset;
      if (preferred && bootstrap.roster.some((profile) => profile.id === preferred)) {
        select.value = preferred;
      } else if (select.options.length > 0) {
        select.value = select.options[0].value;
      }
      fillAiCard(participant, defaults.participants[participant]);
      updateAiDescription(participant);
      updateCustomTag(participant);
    }
    renderSchemaFields(byId("boardFields"), bootstrap.fields.board, defaults.game);
    renderSchemaFields(byId("rulesFields"), bootstrap.fields.rules, defaults.game.rules, "rules");
    renderZoneGrid(defaults.game.zones.values);
    renderPawns("top", defaults.game.players.top.pawns);
    renderPawns("bottom", defaults.game.players.bottom.pawns);
    updateZoneGridHint();
    updatePawnBounds();
    updateStartLabel();
  }

  // ── results ─────────────────────────────────────────────────────────────

  function setText(id, text) {
    const node = byId(id);
    if (node) node.textContent = text;
  }

  function createAiName(participant, name) {
    const wrapper = element("span", "ai-name");
    wrapper.title = `AI ${participant}: ${name}`;
    wrapper.appendChild(element("span", "mini-badge", participant));
    wrapper.appendChild(element("span", undefined, name));
    return wrapper;
  }

  function participantLabel(settings, participant) {
    return `${participant} · ${settings.participants[participant].name}`;
  }

  function renderBarChart(container, bins) {
    if (!container) return;
    clear(container);
    const total = bins.reduce((sum, bin) => sum + bin.count, 0);
    if (total === 0) {
      container.appendChild(element("div", "bar-empty", "No completed matches yet."));
      return;
    }
    const max = Math.max(...bins.map((bin) => bin.count), 0);
    const next = fragment();
    for (const bin of bins) {
      const row = element("div", "bar-row");
      const label = element("span", "bar-label", bin.label);
      label.title = bin.label;
      const track = element("div", "bar-track");
      const fill = element("span", "bar-fill");
      fill.style.width = `${max > 0 ? (bin.count / max) * 100 : 0}%`;
      track.appendChild(fill);
      const value = element(
        "span",
        "bar-value",
        `${bin.count} · ${total > 0 ? Math.round((bin.count / total) * 100) : 0}%`,
      );
      row.append(label, track, value);
      next.appendChild(row);
    }
    container.appendChild(next);
  }

  function renderSummary(snapshot) {
    const { stats, settings } = snapshot;
    if (!stats || !settings) return;
    setText("cardProgress", `${snapshot.completed} / ${snapshot.total}`);
    const progress = snapshot.total > 0 ? (snapshot.completed / snapshot.total) * 100 : 0;
    byId("cardProgressBar").style.width = `${Math.min(100, progress)}%`;

    const a = participantStats(stats, "A");
    const b = participantStats(stats, "B");

    setText("cardAiA", stats.matches > 0 ? formatPercent(stats.winRates.A) : "—");
    setText(
      "cardAiASub",
      a ? `${a.name} · ${a.wins}W ${a.losses}L ${a.draws}D` : "—",
    );
    setText("cardAiB", stats.matches > 0 ? formatPercent(stats.winRates.B) : "—");
    setText(
      "cardAiBSub",
      b ? `${b.name} · ${b.wins}W ${b.losses}L ${b.draws}D` : "—",
    );

    if (stats.matches > 0) {
      setText("cardSide", `Top ${formatPercent(stats.sideRates.top)}`);
      setText(
        "cardSideSub",
        `Bottom ${formatPercent(stats.sideRates.bottom)} · Draw ${formatPercent(stats.sideRates.draw)}`,
      );
      setText("cardGap", `${formatNumber(stats.scores.averageAbsoluteGap, 1)} pts`);
      setText(
        "cardGapSub",
        `median ${formatNumber(stats.scores.medianAbsoluteGap, 1)} · max ${formatNumber(stats.scores.maxAbsoluteGap, 1)}`,
      );
      setText("cardLength", `${formatNumber(stats.matchLength.average, 1)} moves`);
      setText(
        "cardLengthSub",
        `${formatNumber(stats.turns.averagePerMatch, 1)} turns · range ${stats.matchLength.min}–${stats.matchLength.max}`,
      );
      setText("cardTurn", `${formatNumber(stats.turns.averagePlies, 1)} moves`);
      setText(
        "cardTurnSub",
        `${formatDuration(stats.turns.averageWallMs)} wall · ${formatDuration(stats.turns.averageThinkMs)} think`,
      );
      setText("cardTime", formatDuration(stats.time.averageMatchDurationMs));
      setText(
        "cardTimeSub",
        `max ${formatDuration(stats.time.maxMatchDurationMs)} · total ${formatDuration(stats.time.totalMatchDurationMs)}`,
      );
    } else {
      setText("cardSide", "—");
      setText("cardSideSub", "No completed matches yet");
      setText("cardGap", "—");
      setText("cardGapSub", "No completed matches yet");
      setText("cardLength", "—");
      setText("cardLengthSub", "No completed matches yet");
      setText("cardTurn", "—");
      setText("cardTurnSub", "No completed matches yet");
      setText("cardTime", "—");
      setText("cardTimeSub", "No completed matches yet");
    }
  }

  function renderCharts(snapshot) {
    const stats = snapshot.stats;
    const settings = snapshot.settings;
    if (!stats || !settings) return;

    renderBarChart(byId("aiWinChart"), [
      { label: participantLabel(settings, "A"), count: stats.wins.A },
      { label: participantLabel(settings, "B"), count: stats.wins.B },
      { label: "Draws", count: stats.wins.draws },
    ]);
    renderBarChart(byId("sideChart"), [
      { label: "Top wins", count: stats.sides.top },
      { label: "Bottom wins", count: stats.sides.bottom },
      { label: "Draws", count: stats.sides.draws },
    ]);
    renderBarChart(byId("gapChart"), stats.pointGaps);
    renderBarChart(
      byId("terminationChart"),
      stats.terminations.map((entry) => ({
        label: entry.label,
        count: entry.count,
      })),
    );
    renderBarChart(byId("turnLengthChart"), stats.turns.pliesHistogram);
    renderBarChart(byId("turnTimeChart"), stats.turns.timeHistogram);
    renderBarChart(byId("matchLengthChart"), stats.matchLength.histogram);

    setText(
      "gapNote",
      `Average ${formatNumber(stats.scores.averageAbsoluteGap, 1)} · median ${formatNumber(stats.scores.medianAbsoluteGap, 1)} · max ${formatNumber(stats.scores.maxAbsoluteGap, 1)}`,
    );
    setText(
      "turnLengthNote",
      `${stats.turns.total} turns · avg ${formatNumber(stats.turns.averagePlies, 1)} moves (${formatNumber(stats.turns.averageActions, 1)} actions plus end-turn)`,
    );
    setText(
      "turnTimeNote",
      `avg ${formatDuration(stats.turns.averageWallMs)} wall · ${formatDuration(stats.turns.averageThinkMs)} in search`,
    );
    setText(
      "matchLengthNote",
      `avg ${formatNumber(stats.matchLength.average, 1)} · median ${formatNumber(stats.matchLength.median, 1)} · range ${stats.matchLength.min}–${stats.matchLength.max}`,
    );
  }

  function renderAiRecords(snapshot) {
    const body = byId("aiRecordsBody");
    if (!body) return;
    clear(body);
    if (!snapshot.stats) return;
    for (const entry of snapshot.stats.participants) {
      const row = document.createElement("tr");
      const nameCell = document.createElement("td");
      nameCell.appendChild(createAiName(entry.participant, entry.name));
      row.appendChild(nameCell);
      for (const value of [
        entry.games,
        entry.wins,
        entry.losses,
        entry.draws,
        formatPercent(entry.winRate),
        `${formatNumber(entry.averageScore, 1)} (${entry.averageScoreDiff >= 0 ? "+" : ""}${formatNumber(entry.averageScoreDiff, 1)})`,
        formatDuration(entry.averageThinkMsPerTurn),
      ]) {
        const cell = element("td", "num", String(value));
        row.appendChild(cell);
      }
      body.appendChild(row);
    }
  }

  function renderRecentMatches(snapshot) {
    const body = byId("matchesBody");
    if (!body) return;
    clear(body);
    const rows = snapshot.recent.slice(-50).reverse();
    setText("recentCount", `${snapshot.completed} played`);
    if (rows.length === 0) {
      const row = document.createElement("tr");
      row.className = "empty-row";
      const cell = element("td", undefined, "No matches completed yet.");
      cell.colSpan = 9;
      row.appendChild(cell);
      body.appendChild(row);
      return;
    }
    for (const match of rows) {
      const row = document.createElement("tr");
      row.appendChild(element("td", "num", String(match.index + 1)));

      const topCell = document.createElement("td");
      topCell.appendChild(createAiName(match.top.participant, match.top.name));
      row.appendChild(topCell);

      const bottomCell = document.createElement("td");
      bottomCell.appendChild(createAiName(match.bottom.participant, match.bottom.name));
      row.appendChild(bottomCell);

      const winnerCell = document.createElement("td");
      if (match.winner) {
        winnerCell.appendChild(createAiName(match.winner.participant, match.winner.name));
        winnerCell.appendChild(
          element("span", "muted", ` · ${match.winner.side === "top" ? "top" : "bottom"}`),
        );
      } else {
        winnerCell.textContent = "Draw";
      }
      row.appendChild(winnerCell);

      row.appendChild(
        element(
          "td",
          undefined,
          `${match.scores.top}–${match.scores.bottom}`,
        ),
      );
      row.appendChild(element("td", "num", String(match.plies)));
      row.appendChild(element("td", "num", String(match.turns)));
      row.appendChild(
        element("td", undefined, TERMINATION_LABELS[match.termination] ?? match.termination),
      );
      row.appendChild(element("td", "num", formatDuration(match.durationMs)));
      body.appendChild(row);
    }
  }

  function configItem(label, value) {
    const item = element("div", "config-item");
    item.appendChild(element("dt", undefined, label));
    item.appendChild(element("dd", undefined, value));
    return item;
  }

  function renderRunConfig(snapshot) {
    const container = byId("runConfig");
    const settings = snapshot.settings;
    if (!container || !settings) return;
    clear(container);

    setText("runConfigSub", `${snapshot.runId ?? "—"} · ${STATUS_LABELS[snapshot.status] ?? snapshot.status}`);

    const configGrid = element("dl", "config-grid");
    const game = settings.game;
    configGrid.append(
      configItem("Seed", settings.seed),
      configItem("Matches", `${snapshot.completed} / ${snapshot.total}`),
      configItem("Move cap", String(settings.maxMoves)),
      configItem(
        "Cap result",
        settings.adjudicate === "material" ? "score, then material" : "draw",
      ),
      configItem("Alternate sides", settings.swapSides ? "yes" : "no"),
      configItem("Workers", String(settings.workers)),
      configItem(
        "Board",
        `${game.boardSize} × ${game.boardSize} · starts ${game.startingPlayer}`,
      ),
      configItem(
        "Zones",
        `${game.zones.size} × ${game.zones.size} cells · win at ${game.zones.winScore} · kill bonus ${game.zones.killBonusCap}`,
      ),
    );
    container.appendChild(configGrid);

    const aiGrid = element("div", "ai-config-grid");
    for (const participant of PARTICIPANTS) {
      const ai = settings.participants[participant];
      const card = element("div", "ai-config-card");
      const heading = element("h4");
      heading.appendChild(element("span", "mini-badge", participant));
      heading.appendChild(element("span", undefined, ai.name));
      card.appendChild(heading);
      card.appendChild(element("p", undefined, `preset: ${ai.preset ?? "custom"}`));
      card.appendChild(
        element(
          "p",
          undefined,
          `depth ${ai.maxDepth} · budget ${
            ai.timeBudgetMs === null ? "unlimited" : `${ai.timeBudgetMs} ms`
          } · temperature ${
            ai.temperature === null ? "uniform (∞)" : ai.temperature
          }`,
        ),
      );
      aiGrid.appendChild(card);
    }
    container.appendChild(aiGrid);

    const json = JSON.stringify(settings, null, 2);
    byId("runConfigJson").textContent = json;
  }

  function updateClock() {
    const snapshot = currentSnapshot;
    if (!snapshot || snapshot.status === "idle" || snapshot.startedAt === null) return;
    const end = snapshot.finishedAt ?? Date.now();
    const elapsed = Math.max(0, end - snapshot.startedAt);
    const status = STATUS_LABELS[snapshot.status] ?? snapshot.status;
    let text = `${status} · ${formatDuration(elapsed)} elapsed`;
    if (snapshot.status === "running") {
      const remaining = snapshot.total - snapshot.completed;
      if (snapshot.completed > 0 && remaining > 0) {
        const eta = (elapsed / snapshot.completed) * remaining;
        text += ` · ETA ~${formatDuration(eta)}`;
      } else if (snapshot.completed === 0) {
        text += " · starting workers";
      }
    } else if (snapshot.status === "stopping") {
      text = `Stopping · ${formatDuration(elapsed)} elapsed`;
    }
    setText("cardProgressSub", text);
  }

  function renderSnapshot(snapshot) {
    if (
      currentSnapshot &&
      Number.isFinite(snapshot.updatedAt) &&
      Number.isFinite(currentSnapshot.updatedAt) &&
      snapshot.updatedAt < currentSnapshot.updatedAt
    ) {
      return;
    }
    const previous = currentSnapshot;
    currentSnapshot = snapshot;
    if (
      snapshot.status === "running" &&
      previous &&
      previous.status !== "running" &&
      previous.status !== "stopping"
    ) {
      dismissedRunError = null;
    }

    const status = snapshot.status;
    const active = status === "running" || status === "stopping";
    setText("statusPill", STATUS_LABELS[status] ?? status);
    byId("statusPill").dataset.status = status;
    const runId = byId("runId");
    if (snapshot.runId) {
      runId.hidden = false;
      runId.textContent = snapshot.runId;
      runId.title = snapshot.runId;
    } else {
      runId.hidden = true;
      runId.textContent = "—";
      runId.removeAttribute("title");
    }

    const meta = byId("runMeta");
    if (snapshot.settings) {
      meta.textContent = `seed ${snapshot.settings.seed} · ${snapshot.settings.matches} matches · ${snapshot.settings.workers} worker${
        snapshot.settings.workers === 1 ? "" : "s"
      }`;
    } else {
      meta.textContent = "No run yet";
    }

    byId("startBtn").disabled = active || starting;
    byId("stopBtn").hidden = !active;
    byId("stopBtn").disabled = status === "stopping" || starting;
    byId("headerStartBtn").disabled = active || starting;
    byId("headerStopBtn").hidden = !active;
    byId("headerStopBtn").disabled = status === "stopping" || starting;
    byId("clearBtn").disabled = active;
    byId("downloadResults").hidden = snapshot.runId === null;

    const empty = byId("emptyState");
    const results = byId("resultsContent");
    if (status === "idle") {
      empty.hidden = false;
      results.hidden = true;
    } else {
      empty.hidden = true;
      results.hidden = false;
      renderSummary(snapshot);
      renderCharts(snapshot);
      renderAiRecords(snapshot);
      renderRecentMatches(snapshot);
      renderRunConfig(snapshot);
    }
    updateStartLabel();
    updateClock();

    if (status === "error" && snapshot.error) {
      if (snapshot.error !== dismissedRunError) showError(snapshot.error, true);
      else if (bannerIsRunError) hideError();
    } else if (bannerIsRunError) {
      hideError();
    }
  }

  // ── error banner and actions ─────────────────────────────────────────────

  function showError(message, runError = false) {
    byId("errorText").textContent = message;
    byId("errorBanner").hidden = false;
    bannerIsRunError = runError;
  }

  function hideError() {
    byId("errorBanner").hidden = true;
    byId("errorText").textContent = "";
    bannerIsRunError = false;
  }

  async function startRun(event) {
    event.preventDefault();
    if (!bootstrap || starting) return;
    if (currentSnapshot && (currentSnapshot.status === "running" || currentSnapshot.status === "stopping")) {
      showError("A run is already in progress. Stop it before starting another.");
      return;
    }
    starting = true;
    byId("startBtn").disabled = true;
    byId("headerStartBtn").disabled = true;
    try {
      const response = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(readRunSettings()),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        showError(payload?.error ?? `The server rejected the run (HTTP ${response.status}).`);
        return;
      }
      hideError();
      dismissedRunError = null;
      if (payload) renderSnapshot(payload);
    } catch (error) {
      showError(error instanceof Error ? error.message : String(error));
    } finally {
      starting = false;
      if (currentSnapshot) {
        const active =
          currentSnapshot.status === "running" || currentSnapshot.status === "stopping";
        byId("startBtn").disabled = active;
        byId("headerStartBtn").disabled = active;
      } else {
        byId("startBtn").disabled = false;
        byId("headerStartBtn").disabled = false;
      }
    }
  }

  async function stopRun() {
    byId("stopBtn").disabled = true;
    byId("headerStopBtn").disabled = true;
    try {
      const response = await fetch("/api/stop", {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        showError(payload?.error ?? `Could not stop the run (HTTP ${response.status}).`);
        return;
      }
      if (payload) renderSnapshot(payload);
    } catch (error) {
      showError(error instanceof Error ? error.message : String(error));
    } finally {
      if (currentSnapshot) {
        byId("stopBtn").disabled = currentSnapshot.status === "stopping";
        byId("headerStopBtn").disabled = currentSnapshot.status === "stopping";
      }
    }
  }

  async function clearResults() {
    try {
      const response = await fetch("/api/clear", {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        showError(payload?.error ?? `Could not clear the results (HTTP ${response.status}).`);
        return;
      }
      hideError();
      if (payload) renderSnapshot(payload);
    } catch (error) {
      showError(error instanceof Error ? error.message : String(error));
    }
  }

  function setConnection(state) {
    const node = byId("connection");
    const label = byId("connectionLabel");
    if (!node || !label) return;
    node.dataset.state = state;
    label.textContent = state === "live" ? "Live" : state === "down" ? "Disconnected" : "Connecting…";
  }

  function connectEvents() {
    if (eventSource) eventSource.close();
    eventSource = new EventSource("/events");
    eventSource.onopen = () => setConnection("live");
    eventSource.onerror = () => setConnection("down");
    eventSource.onmessage = (event) => {
      setConnection("live");
      try {
        renderSnapshot(JSON.parse(event.data));
      } catch {
        showError("Could not read a live update from the server.");
      }
    };
  }

  function bindFormEvents() {
    byId("runForm").addEventListener("submit", startRun);
    byId("stopBtn").addEventListener("click", stopRun);
    byId("headerStopBtn").addEventListener("click", stopRun);
    byId("clearBtn").addEventListener("click", clearResults);
    byId("resetSettingsBtn").addEventListener("click", () => {
      resetForm();
      hideError();
    });
    byId("dismissError").addEventListener("click", () => {
      if (bannerIsRunError && currentSnapshot?.error) dismissedRunError = currentSnapshot.error;
      hideError();
    });
    byId("matchesInput").addEventListener("input", updateStartLabel);
    byId("boardFields").addEventListener("input", (event) => {
      const target = event.target;
      if (target instanceof HTMLInputElement && target.dataset.redrawZones === "true") {
        resizeZoneGrid();
      }
    });
    for (const owner of ["top", "bottom"]) {
      const addButton = query(`[data-add-pawn="${owner}"]`);
      if (addButton) addButton.addEventListener("click", () => addPawn(owner));
    }
  }

  async function init() {
    bindFormEvents();
    try {
      const response = await fetch("/api/bootstrap", { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(`Could not load the defaults (HTTP ${response.status}).`);
      bootstrap = await response.json();
      WEIGHT_KEYS.splice(0, WEIGHT_KEYS.length, ...bootstrap.fields.weights.map((field) => field.key));
      populateForm();
    } catch (error) {
      showError(error instanceof Error ? error.message : String(error));
    }
    connectEvents();
    window.setInterval(updateClock, 1000);
    updateClock();
  }

  void init();
})();
