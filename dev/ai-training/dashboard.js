"use strict";

(() => {
  const $ = (id) => document.getElementById(id);

  const SCOPE_LABELS = {
    position: "Position",
    tokenInHand: "In hand",
    tokenActive: "Active on board",
    tokenConsumed: "Consumed",
  };

  const state = {
    snapshot: null,
    chartKey: null,
    historyKey: null,
    bestKey: null,
    recentKey: null,
    configKey: null,
    flashTimers: new WeakMap(),
    chartObserver: null,
  };

  const numberFormatters = new Map();

  function formatNumber(value, digits = 2) {
    if (!Number.isFinite(value)) return "—";
    let formatter = numberFormatters.get(digits);
    if (!formatter) {
      formatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: digits });
      numberFormatters.set(digits, formatter);
    }
    return formatter.format(value);
  }

  function formatSigned(value) {
    if (!Number.isFinite(value)) return "—";
    if (value > 0) return `+${formatNumber(value, 2)}`;
    if (value < 0) return `−${formatNumber(Math.abs(value), 2)}`;
    return "0";
  }

  function formatDuration(ms) {
    if (!Number.isFinite(ms)) return "—";
    if (ms < 1000) return `${Math.round(ms)} ms`;
    const seconds = ms / 1000;
    if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)}s`;
    const minutes = Math.floor(seconds / 60);
    const rest = Math.round(seconds - minutes * 60);
    return `${minutes}m ${rest}s`;
  }

  function formatElapsed(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    const mm = String(minutes).padStart(2, "0");
    const ss = String(seconds).padStart(2, "0");
    return hours > 0 ? `${hours}h ${mm}m ${ss}s` : `${mm}m ${ss}s`;
  }

  function formatClock(timestamp) {
    if (!Number.isFinite(timestamp)) return "—";
    return new Date(timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fieldValue(weights, field) {
    if (field.scope === "position") return weights[field.id] ?? 0;
    return weights[field.scope]?.[field.token] ?? 0;
  }

  function terminationLabel(termination) {
    switch (termination) {
      case "elimination":
        return "last pawn eliminated";
      case "score":
        return "score limit reached";
      case "adjudicated":
        return "score/material adjudication";
      case "cap-draw":
        return "draw at the cap";
      case "engine-draw":
        return "engine draw";
      case "no-moves":
        return "no legal move";
      default:
        return termination;
    }
  }

  function phaseLabel(phase) {
    switch (phase) {
      case "starting":
        return "Starting";
      case "playing":
        return "Training";
      case "evolving":
        return "Breeding";
      case "complete":
        return "Complete";
      case "error":
        return "Error";
      default:
        return phase;
    }
  }

  function renderProgressBar(element, ratio) {
    const value = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
    element.style.width = `${(value * 100).toFixed(1)}%`;
  }

  function setText(id, text) {
    $(id).textContent = text;
  }

  function setConnection(kind) {
    const connection = $("connection");
    connection.dataset.state = kind;
    setText("connectionLabel", kind === "live" ? "Live" : kind === "down" ? "Reconnecting…" : "Connecting…");
  }

  function updateInnerHtml(scrollElement, contentElement, html) {
    const top = scrollElement.scrollTop;
    const left = scrollElement.scrollLeft;
    contentElement.innerHTML = html;
    scrollElement.scrollTop = top;
    scrollElement.scrollLeft = left;
  }

  function updateElapsed() {
    const snapshot = state.snapshot;
    if (!snapshot) return;
    const end = snapshot.finishedAt ?? Date.now();
    setText("elapsed", formatElapsed(end - snapshot.startedAt));
  }

  function render() {
    const snapshot = state.snapshot;
    if (!snapshot) return;
    renderHeader(snapshot);
    renderBanners(snapshot);
    renderStats(snapshot);
    renderChart(snapshot);
    renderBest(snapshot);
    renderStandings(snapshot);
    renderRecent(snapshot);
    renderHistory(snapshot);
    renderConfig(snapshot);
    renderFooter(snapshot);
    updateElapsed();
    if (snapshot.status === "complete") {
      document.title = "Training complete · WarGame AI training";
    } else if (snapshot.status === "error") {
      document.title = "Training error · WarGame AI training";
    } else {
      document.title = `Generation ${snapshot.generation} · WarGame AI training`;
    }
  }

  function renderHeader(snapshot) {
    const pill = $("statusPill");
    const label = snapshot.status === "complete" ? "Complete" : phaseLabel(snapshot.phase);
    pill.textContent = label;
    pill.dataset.status =
      snapshot.status === "error" ? "error" : snapshot.status === "complete" ? "complete" : "running";
    const runId = $("runId");
    runId.textContent = snapshot.runId;
    runId.title = snapshot.runId;
    const config = snapshot.config;
    setText(
      "runMeta",
      `${config.populationSize} genomes · ${config.replicas} replicas · depth ${config.depth} · T=${config.temperature}`,
    );
  }

  function renderBanners(snapshot) {
    const errorBanner = $("errorBanner");
    const completeBanner = $("completeBanner");
    if (snapshot.status === "error") {
      errorBanner.hidden = false;
      setText("errorText", snapshot.error ?? "The training run stopped unexpectedly.");
    } else {
      errorBanner.hidden = true;
    }
    if (snapshot.status === "complete") {
      completeBanner.hidden = false;
      const best = snapshot.bestEver;
      setText(
        "completeText",
        best
          ? `Best weights: ${best.label} from generation ${best.generation}, fitness ${formatSigned(best.stats.fitness)}.`
          : "The run finished without a completed tournament.",
      );
    } else {
      completeBanner.hidden = true;
    }
  }

  function renderStats(snapshot) {
    const config = snapshot.config;
    const tournament = snapshot.tournament;
    setText(
      "statGeneration",
      `${snapshot.generation} / ${config.generations === 0 ? "∞" : config.generations}`,
    );
    setText("statGenerationSub", `${snapshot.generationsCompleted} completed`);
    const generationProgress = $("statGenerationBar").parentElement;
    if (config.generations === 0) {
      generationProgress.hidden = true;
    } else {
      generationProgress.hidden = false;
      renderProgressBar($("statGenerationBar"), snapshot.generationsCompleted / config.generations);
    }

    setText("statTournament", `${tournament.gamesCompleted} / ${tournament.gamesTotal}`);
    setText(
      "statTournamentSub",
      `${tournament.pairingsCompleted} / ${tournament.pairingsTotal} pairings · ${config.replicas} replica${config.replicas === 1 ? "" : "s"} each`,
    );
    renderProgressBar(
      $("statTournamentBar"),
      tournament.gamesTotal === 0 ? 0 : tournament.gamesCompleted / tournament.gamesTotal,
    );

    const leader = snapshot.standings[0];
    if (leader) {
      setText("statLeader", formatSigned(leader.stats.fitness));
      setText(
        "statLeaderSub",
        `${leader.label} · ${leader.stats.wins}W ${leader.stats.losses}L ${leader.stats.draws}D` ,
      );
    } else {
      setText("statLeader", "—");
      setText("statLeaderSub", "Waiting for the population");
    }

    const best = snapshot.bestEver;
    if (best) {
      setText("statBest", formatSigned(best.stats.fitness));
      setText("statBestSub", `${best.label} · generation ${best.generation}`);
    } else {
      setText("statBest", "—");
      setText("statBestSub", "No completed generation yet");
    }

    setText("statGames", formatNumber(snapshot.totals.gamesPlayed, 0));
    setText(
      "statGamesSub",
      `${snapshot.totals.adjudicated} cap win${snapshot.totals.adjudicated === 1 ? "" : "s"} · ${snapshot.totals.draws} draw${snapshot.totals.draws === 1 ? "" : "s"}`,
    );
  }

  function renderChart(snapshot) {
    const history = snapshot.history;
    const config = snapshot.config;
    const last = history[history.length - 1];
    const chart = $("fitnessChart");
    const chartWrap = $("chartWrap");
    const width = Math.max(280, Math.round(chartWrap.clientWidth));
    const height = Math.max(220, Math.round(chartWrap.clientHeight));
    const key = `${history.length}|${snapshot.generationsCompleted}|${last?.completedAt ?? 0}|${config.maxFitness}|${width}x${height}`;
    if (state.chartKey === key) return;
    state.chartKey = key;

    const empty = $("chartEmpty");
    chart.setAttribute("viewBox", `0 0 ${width} ${height}`);
    if (history.length === 0) {
      chart.innerHTML = "";
      empty.hidden = false;
      setText("chartNote", "Fitness is relative to the other genomes in the same tournament.");
      return;
    }

    empty.hidden = true;
    const data = history.slice(-120);
    const margin = { left: 48, right: 16, top: 16, bottom: 34 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const yMin = -config.maxFitness;
    const yMax = config.maxFitness;

    const xFor = (index) =>
      data.length === 1
        ? margin.left + plotWidth / 2
        : margin.left + (index / (data.length - 1)) * plotWidth;
    const yFor = (value) =>
      margin.top + (1 - (value - yMin) / (yMax - yMin)) * plotHeight;

    const parts = [];
    parts.push('<title>Fitness by generation</title>');
    parts.push('<desc>Best and median tournament points per generation.</desc>');

    for (let tick = 0; tick <= 4; tick += 1) {
      const value = yMin + ((yMax - yMin) * tick) / 4;
      const y = yFor(value);
      parts.push(
        `<line class="chart-grid-line" x1="${margin.left}" y1="${y}" x2="${width - margin.right}" y2="${y}"></line>`,
      );
      parts.push(
        `<text class="chart-axis-label" x="${margin.left - 9}" y="${y + 4}" text-anchor="end">${formatSigned(value)}</text>`,
      );
    }

    if (yMin < 0 && yMax > 0) {
      const zeroY = yFor(0);
      parts.push(
        `<line class="chart-zero" x1="${margin.left}" y1="${zeroY}" x2="${width - margin.right}" y2="${zeroY}"></line>`,
      );
    }

    const labelCount = Math.min(4, data.length);
    const labelIndices = new Set();
    for (let index = 0; index < labelCount; index += 1) {
      const position = labelCount === 1 ? 0 : Math.round((index * (data.length - 1)) / (labelCount - 1));
      labelIndices.add(position);
    }
    for (const index of [...labelIndices].sort((a, b) => a - b)) {
      const record = data[index];
      if (!record) continue;
      const anchor = data.length === 1 ? "middle" : index === 0 ? "start" : index === data.length - 1 ? "end" : "middle";
      parts.push(
        `<text class="chart-axis-label" x="${xFor(index)}" y="${height - 9}" text-anchor="${anchor}">Gen ${record.generation}</text>`,
      );
    }

    const pathFor = (getter) =>
      data
        .map((record, index) => `${index === 0 ? "M" : "L"} ${xFor(index).toFixed(2)} ${yFor(getter(record)).toFixed(2)}`)
        .join(" ");
    if (data.length > 1) {
      parts.push(`<path class="chart-path-median" d="${pathFor((record) => record.medianFitness)}"></path>`);
      parts.push(`<path class="chart-path-best" d="${pathFor((record) => record.bestFitness)}"></path>`);
    }

    for (const [series, getY, className] of [
      ["best", (record) => record.bestFitness, "chart-dot-best"],
      ["median", (record) => record.medianFitness, "chart-dot-median"],
    ]) {
      data.forEach((record, index) => {
        const value = getY(record);
        parts.push(
          `<circle class="${className}" cx="${xFor(index).toFixed(2)}" cy="${yFor(value).toFixed(2)}" r="2.8"><title>Generation ${record.generation} · ${series} ${formatSigned(value)}</title></circle>`,
        );
      });
    }

    chart.innerHTML = parts.join("");
    const windowNote = history.length > data.length ? ` Showing the last ${data.length} generations.` : "";
    setText(
      "chartNote",
      `Max possible fitness: +${config.maxFitness}. Mean is always 0 with +1/−1 scoring.${windowNote}`,
    );
  }

  function renderBest(snapshot) {
    const best = snapshot.bestEver;
    const key = best ? `${best.id}|${best.generation}|${best.stats.fitness}` : "none";
    if (state.bestKey === key) return;
    state.bestKey = key;

    const container = $("bestWeights");
    const tag = $("bestGenerationTag");
    const copyButton = $("copyBestBtn");
    const downloadButton = $("downloadBestBtn");
    const meta = $("bestMeta");

    if (!best) {
      meta.textContent = "Waiting for the first completed tournament.";
      container.innerHTML = `<div class="empty-state">No completed tournament yet.</div>`;
      tag.hidden = true;
      copyButton.disabled = true;
      downloadButton.disabled = true;
      setText("bestNote", "");
      return;
    }

    const config = snapshot.config;
    const fields = config.fields;
    const fieldIndex = new Map(fields.map((field, index) => [field.id, index]));
    const groups = ["position", "tokenInHand", "tokenActive", "tokenConsumed"]
      .map((scope) => {
        const groupFields = fields.filter((field) => field.scope === scope);
        if (groupFields.length === 0) return "";
        const rows = groupFields
          .map((field) => {
            const value = fieldValue(best.weights, field);
            const multiplier = best.genome[fieldIndex.get(field.id) ?? -1] ?? 1;
            const hint = `Default ${formatNumber(field.baseline, 2)}; multiplier ×${formatNumber(multiplier, 2)}`;
            return `<div class="weight-item" title="${escapeHtml(hint)}"><span class="weight-name">${escapeHtml(field.label)}</span><span class="weight-figure"><strong>${formatNumber(value, 1)}</strong><small>×${formatNumber(multiplier, 2)}</small></span></div>`;
          })
          .join("");
        return `<div class="weight-group"><h3>${escapeHtml(SCOPE_LABELS[scope] ?? scope)}</h3>${rows}</div>`;
      })
      .join("");

    container.innerHTML = groups;
    meta.textContent = `${best.label} · generation ${best.generation} · fitness ${formatSigned(best.stats.fitness)} / max +${config.maxFitness} · ${best.stats.wins}W ${best.stats.losses}L ${best.stats.draws}D · ${best.origin}`;
    tag.hidden = false;
    tag.textContent = `generation ${best.generation}`;
    copyButton.disabled = false;
    downloadButton.disabled = false;
    setText(
      "bestNote",
      "Saved to best.json after every generation. Values are the actual evaluation weights; multipliers are relative to the defaults.",
    );
  }

  function renderStandings(snapshot) {
    const config = snapshot.config;
    const tournament = snapshot.tournament;
    setText(
      "standingsSub",
      `Tournament ${tournament.generation} · ${config.populationSize} genomes · ${config.replicas} replica${config.replicas === 1 ? "" : "s"} per pairing · points = wins − losses`,
    );
    setText("standingsProgressText", `${tournament.gamesCompleted} / ${tournament.gamesTotal} games`);
    renderProgressBar(
      $("standingsProgressBar"),
      tournament.gamesTotal === 0 ? 0 : tournament.gamesCompleted / tournament.gamesTotal,
    );

    const rows = snapshot.standings
      .map((individual, index) => {
        const stats = individual.stats;
        const fitClass = stats.fitness > 0 ? "positive" : stats.fitness < 0 ? "negative" : "zero";
        const meterWidth =
          config.maxFitness > 0 ? Math.min(100, (Math.abs(stats.fitness) / config.maxFitness) * 100) : 0;
        const isLeader = index === 0 && stats.games > 0;
        return `<tr class="${isLeader ? "is-leader" : ""}">
          <td class="num">${index + 1}</td>
          <td><div class="name-cell"><strong>${escapeHtml(individual.label)}</strong><span class="origin-chip origin-${escapeHtml(individual.origin)}">${escapeHtml(individual.origin)}</span></div></td>
          <td class="num"><div class="fitness-cell"><span class="fitness-number ${fitClass}">${formatSigned(stats.fitness)}</span><span class="fitness-meter" aria-hidden="true"><span class="${stats.fitness < 0 ? "negative" : ""}" style="width:${meterWidth.toFixed(1)}%"></span></span></div></td>
          <td class="num">${stats.wins}</td>
          <td class="num">${stats.losses}</td>
          <td class="num">${stats.draws}</td>
          <td class="num">${stats.games}</td>
        </tr>`;
      })
      .join("");
    $("standingsBody").innerHTML =
      rows || `<tr><td colspan="7"><div class="empty-state">Waiting for the population…</div></td></tr>`;
  }

  function renderRecent(snapshot) {
    const games = snapshot.recentGames;
    const key = `${games.length}|${games[0]?.game ?? 0}`;
    if (state.recentKey === key) return;
    state.recentKey = key;
    setText("recentCount", String(games.length));
    const feed = $("recentGames");
    if (games.length === 0) {
      feed.innerHTML = `<li class="empty-state">Waiting for the first match…</li>`;
      return;
    }

    const maxMoves = snapshot.config.maxMoves;
    const rows = games
      .slice(0, 24)
      .map((game) => {
        const material = game.material;
        const scores = game.scores;
        const capped = game.termination === "adjudicated" || game.termination === "cap-draw";
        const materialText = capped
          ? `<span>${material.bottom.pawns}–${material.top.pawns} pawns · ${material.bottom.charges}–${material.top.charges} charges</span>`
          : "";
        const scoreText = scores
          ? `<span>score ${scores.bottom}–${scores.top}</span>`
          : "";
        const result = game.winnerLabel
          ? `<span class="feed-result win">${escapeHtml(game.winnerLabel)} wins</span>`
          : `<span class="feed-result draw">Draw</span>`;
        const title = `Generation ${game.generation} · pairing ${game.pairingIndex + 1} · replica ${game.replicaIndex + 1}`;
        return `<li class="feed-item" title="${escapeHtml(title)}">
          <span class="feed-game">#${game.game}</span>
          <div>
            <div class="fixture">
              <span class="side-tag bottom">Bottom</span><strong>${escapeHtml(game.bottomLabel)}</strong>
              <span class="vs">vs</span>
              <span class="side-tag top">Top</span><strong>${escapeHtml(game.topLabel)}</strong>
            </div>
            <div class="feed-meta">
              ${result}
              <span>${game.plies}/${maxMoves} moves</span>
              <span>${escapeHtml(terminationLabel(game.termination))}</span>
              <span>${formatDuration(game.durationMs)}</span>
              ${scoreText}
              ${materialText}
            </div>
          </div>
        </li>`;
      })
      .join("");
    updateInnerHtml(feed, feed, rows);
  }

  function renderHistory(snapshot) {
    const history = snapshot.history;
    const last = history[history.length - 1];
    const key = `${history.length}|${snapshot.generationsCompleted}|${last?.completedAt ?? 0}`;
    if (state.historyKey === key) return;
    state.historyKey = key;
    setText(
      "historySub",
      `${snapshot.generationsCompleted} completed · ${snapshot.config.gamesPerGeneration} games each · newest first`,
    );

    const tbody = $("historyBody");
    const wrap = tbody.closest(".history-wrap");
    const rows = history
      .slice(-30)
      .reverse()
      .map((record) => {
        const star = record.newAllTimeBest
          ? `<span class="new-best-star" title="New all-time best">★</span>`
          : "";
        return `<tr>
          <td class="num">${record.generation}</td>
          <td><div class="best-cell"><strong>${formatSigned(record.bestFitness)}${star}</strong><small>${escapeHtml(record.bestLabel)} · ${record.bestStats.wins}W ${record.bestStats.losses}L ${record.bestStats.draws}D</small></div></td>
          <td class="num">${formatSigned(record.medianFitness)}</td>
          <td class="num">${record.eliminations}</td>
          <td class="num">${record.adjudicated}</td>
          <td class="num">${record.draws}</td>
          <td class="num">${formatDuration(record.durationMs)}</td>
        </tr>`;
      })
      .join("");
    const html =
      rows ||
      `<tr><td colspan="7"><div class="empty-state">No completed generations yet.</div></td></tr>`;
    if (wrap) updateInnerHtml(wrap, tbody, html);
    else tbody.innerHTML = html;
  }

  function configItem(label, value, mono = false) {
    return `<div class="config-item"><dt>${escapeHtml(label)}</dt><dd${mono ? ' class="mono"' : ""}>${escapeHtml(value)}</dd></div>`;
  }

  function renderConfig(snapshot) {
    if (state.configKey === snapshot.runId) return;
    state.configKey = snapshot.runId;
    const config = snapshot.config;
    setText("runDir", `Results · ${snapshot.runDir}`);
    const items = [
      configItem("Population", String(config.populationSize)),
      configItem("Replicas per pairing", String(config.replicas)),
      configItem("Pairings per generation", String(config.pairingsPerGeneration)),
      configItem("Games per generation", String(config.gamesPerGeneration)),
      configItem("Generations", config.generations === 0 ? "Until stopped" : String(config.generations)),
      configItem("Move cap", `${config.maxMoves} manoeuvres`),
      configItem("Search depth", `${config.depth} plies`),
      configItem("Match workers", String(config.workers)),
      configItem("Softmax temperature", String(config.temperature)),
      configItem("Mutation rate", String(config.mutationRate)),
      configItem("Mutation sigma", String(config.mutationSigma)),
      configItem("Crossover rate", String(config.crossoverRate)),
      configItem("Elites", String(config.eliteCount)),
      configItem(
        "Hall of Fame",
        `${config.performanceArchiveSize} performance · ${config.diversityArchiveSize} diversity · similarity ≥ ${config.similarityThreshold}`,
      ),
      configItem("Cap adjudication", config.adjudicate === "material" ? "Material (pawns → charges)" : "Draw"),
      configItem("Maximum fitness", `+${config.maxFitness}`),
      configItem("Genome", `${config.geneCount} weights · ${config.geneMin}× to ${config.geneMax}× default`),
      configItem("Seed", config.seed, true),
    ].join("");
    $("configGrid").innerHTML = items;
  }

  function renderFooter(snapshot) {
    setText("footerUpdated", `Last update ${formatClock(snapshot.updatedAt)}`);
  }

  function flashButton(button, text, success = true) {
    if (!button.dataset.label) button.dataset.label = button.textContent ?? "";
    button.textContent = text;
    button.classList.toggle("is-success", success);
    const existing = state.flashTimers.get(button);
    if (existing) window.clearTimeout(existing);
    const timer = window.setTimeout(() => {
      button.textContent = button.dataset.label ?? "";
      button.classList.remove("is-success");
      state.flashTimers.delete(button);
    }, 1500);
    state.flashTimers.set(button, timer);
  }

  function fallbackCopy(text) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(textarea);
    if (!copied) throw new Error("Copy command was rejected");
  }

  async function copyBestWeights() {
    const snapshot = state.snapshot;
    const best = snapshot?.bestEver;
    if (!snapshot || !best) return;
    const text = JSON.stringify(best.weights, null, 2);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        fallbackCopy(text);
      }
      flashButton($("copyBestBtn"), "Copied!");
    } catch {
      try {
        fallbackCopy(text);
        flashButton($("copyBestBtn"), "Copied!");
      } catch {
        flashButton($("copyBestBtn"), "Copy failed", false);
      }
    }
  }

  function downloadBestWeights() {
    const snapshot = state.snapshot;
    const best = snapshot?.bestEver;
    if (!snapshot || !best) return;
    const payload = {
      runId: snapshot.runId,
      generation: best.generation,
      label: best.label,
      origin: best.origin,
      fitness: best.stats.fitness,
      maxFitness: snapshot.config.maxFitness,
      stats: best.stats,
      genome: best.genome,
      weights: best.weights,
    };
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `wargame-ai-best-gen${best.generation}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    flashButton($("downloadBestBtn"), "Downloaded");
  }

  function connect() {
    const source = new EventSource("/events");
    source.onopen = () => {
      setConnection("live");
    };
    source.onmessage = (event) => {
      try {
        const snapshot = JSON.parse(event.data);
        state.snapshot = snapshot;
        setConnection("live");
        render();
      } catch (error) {
        console.error("Could not read the training snapshot.", error);
      }
    };
    source.onerror = () => {
      setConnection("down");
    };
  }

  function init() {
    $("copyBestBtn").addEventListener("click", () => { void copyBestWeights(); });
    $("downloadBestBtn").addEventListener("click", downloadBestWeights);
    connect();
    window.setInterval(updateElapsed, 1000);
    if (typeof ResizeObserver !== "undefined") {
      state.chartObserver = new ResizeObserver(() => {
        if (state.snapshot) renderChart(state.snapshot);
      });
      state.chartObserver.observe($("chartWrap"));
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
