import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { EvalWeights } from "../../src/ai.ts";
import { AI_CONFIG } from "../../src/config.ts";
import { cloneWeights } from "./defaults.ts";
import { WEIGHT_KEYS } from "./schema.ts";
import type { ArenaAiProfile } from "./types.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteOrNull(value: number): number | null {
  return Number.isFinite(value) ? value : null;
}

function readWeights(value: unknown): EvalWeights | null {
  if (!isRecord(value)) return null;
  const weights = {} as Record<keyof EvalWeights, number>;
  for (const key of WEIGHT_KEYS) {
    const entry = value[key];
    if (typeof entry !== "number" || !Number.isFinite(entry)) return null;
    weights[key] = entry;
  }
  return weights;
}

export function profileSignature(
  profile: Pick<ArenaAiProfile, "maxDepth" | "timeBudgetMs" | "temperature" | "weights">,
): string {
  const weights = WEIGHT_KEYS.map((key) => profile.weights[key]).join(",");
  return [
    weights,
    profile.maxDepth,
    profile.timeBudgetMs === null ? "unlimited" : profile.timeBudgetMs,
    profile.temperature === null ? "uniform" : profile.temperature,
  ].join("|");
}

function builtinProfile(
  id: string,
  name: string,
  description: string,
  settings: Pick<ArenaAiProfile, "maxDepth" | "timeBudgetMs" | "temperature">,
): ArenaAiProfile {
  return {
    id,
    name,
    description,
    source: "builtin",
    maxDepth: settings.maxDepth,
    timeBudgetMs: settings.timeBudgetMs,
    temperature: settings.temperature,
    weights: cloneWeights(AI_CONFIG.weights),
  };
}

/** The built-in roster: the shipped AI plus cheap comparison baselines. */
export function builtinRoster(): ArenaAiProfile[] {
  const label = AI_CONFIG.label;
  const budget = finiteOrNull(AI_CONFIG.timeBudgetMs);
  const temperature = finiteOrNull(AI_CONFIG.temperature);
  const quickBudget = budget === null ? null : Math.max(50, Math.round(budget / 3));
  const cheapBudget = budget === null ? null : Math.max(50, Math.round(budget / 4));
  return [
    builtinProfile(
      "computer",
      label,
      "Shipped AI from src/config.ts: current evaluation weights, search depth, time budget and temperature.",
      { maxDepth: AI_CONFIG.maxDepth, timeBudgetMs: budget, temperature },
    ),
    builtinProfile(
      "quick",
      `${label} (quick)`,
      "Same evaluation weights with a shallower search and smaller time budget.",
      {
        maxDepth: Math.max(1, Math.floor(AI_CONFIG.maxDepth / 2)),
        timeBudgetMs: quickBudget,
        temperature,
      },
    ),
    builtinProfile(
      "greedy",
      `${label} (greedy)`,
      "One-ply greedy move choice against the shipped evaluation weights.",
      { maxDepth: 1, timeBudgetMs: cheapBudget, temperature: 0 },
    ),
    builtinProfile(
      "random",
      "Random moves",
      "Samples legal moves uniformly. The evaluation weights and search depth do not affect the choice.",
      { maxDepth: 1, timeBudgetMs: cheapBudget, temperature: null },
    ),
  ];
}

function formatRunLabel(runId: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})/.exec(runId);
  if (!match) return runId;
  const [, year, month, day, hour, minute] = match;
  return `${year}-${month}-${day} ${hour}:${minute}`;
}

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as unknown;
  } catch {
    return null;
  }
}

interface RunSearchSettings {
  maxDepth: number;
  timeBudgetMs: number | null;
  temperature: number | null;
}

function searchSettingsFromConfig(value: unknown): RunSearchSettings {
  const config = isRecord(value) ? value : {};
  const depthCandidate = config.maxDepth ?? config.depth;
  const maxDepth =
    typeof depthCandidate === "number" && Number.isInteger(depthCandidate) && depthCandidate >= 1
      ? depthCandidate
      : AI_CONFIG.maxDepth;
  const budgetCandidate = config.timeBudgetMs;
  const timeBudgetMs =
    typeof budgetCandidate === "number" && Number.isFinite(budgetCandidate) && budgetCandidate >= 0
      ? budgetCandidate
      : finiteOrNull(AI_CONFIG.timeBudgetMs);
  const temperatureCandidate = config.temperature;
  const temperature =
    typeof temperatureCandidate === "number" &&
    Number.isFinite(temperatureCandidate) &&
    temperatureCandidate >= 0
      ? temperatureCandidate
      : finiteOrNull(AI_CONFIG.temperature);
  return { maxDepth, timeBudgetMs, temperature };
}

function trainedProfile(
  id: string,
  name: string,
  description: string,
  weights: EvalWeights,
  settings: RunSearchSettings,
  extra: { runId: string; generation?: number; benchmarkScore?: number },
): ArenaAiProfile {
  return {
    id,
    name,
    description,
    source: "trained",
    runId: extra.runId,
    ...(extra.generation === undefined ? {} : { generation: extra.generation }),
    ...(extra.benchmarkScore === undefined ? {} : { benchmarkScore: extra.benchmarkScore }),
    maxDepth: settings.maxDepth,
    timeBudgetMs: settings.timeBudgetMs,
    temperature: settings.temperature,
    weights: cloneWeights(weights),
  };
}

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * Discover complete, current-ruleset AIs written by dev/ai-training. Older
 * weight vectors with retired fields are ignored. Files are read-only here;
 * the training lab remains the only writer.
 */
export async function loadTrainedRoster(
  runsDir: string,
  exclude: ReadonlySet<string> = new Set(),
): Promise<ArenaAiProfile[]> {
  let entries;
  try {
    entries = await readdir(runsDir, { withFileTypes: true });
  } catch (caught) {
    if ((caught as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw caught;
  }

  const profiles: ArenaAiProfile[] = [];
  const seen = new Set(exclude);
  const directories = entries
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => b.name.localeCompare(a.name));

  for (const directory of directories) {
    const runDir = join(runsDir, directory.name);
    const [configDoc, bestDoc, hallDoc] = await Promise.all([
      readJson(join(runDir, "config.json")),
      readJson(join(runDir, "best.json")),
      readJson(join(runDir, "hall-of-fame.json")),
    ]);
    const configRecord = isRecord(configDoc) ? configDoc : {};
    const bestRecord = isRecord(bestDoc) ? bestDoc : {};
    const runId =
      (typeof configRecord.runId === "string" && configRecord.runId) ||
      (typeof bestRecord.runId === "string" && bestRecord.runId) ||
      directory.name;
    const runLabel = formatRunLabel(runId);
    const runSettings = searchSettingsFromConfig(
      isRecord(configRecord.config) ? configRecord.config : configRecord,
    );

    const add = (profile: ArenaAiProfile): void => {
      const signature = profileSignature(profile);
      if (seen.has(signature)) return;
      seen.add(signature);
      profiles.push(profile);
    };

    const bestWeights = readWeights(bestRecord.weights);
    if (bestWeights) {
      const generation = numberOrUndefined(bestRecord.generation);
      const settings = isRecord(bestRecord.config)
        ? searchSettingsFromConfig(bestRecord.config)
        : runSettings;
      const benchmarkScore = numberOrUndefined(bestRecord.benchmarkScore);
      add(
        trainedProfile(
          `trained:${runId}:best`,
          `Training best · ${runLabel}`,
          `Best genome from AI training run ${runId}${generation === undefined ? "" : ` (generation ${generation})`}.`,
          bestWeights,
          settings,
          { runId, generation, benchmarkScore },
        ),
      );
    }

    if (isRecord(hallDoc)) {
      const sections = [
        { key: "performance", label: "Performance archive" },
        { key: "diversity", label: "Diversity archive" },
      ] as const;
      for (const section of sections) {
        const entriesValue = hallDoc[section.key];
        if (!Array.isArray(entriesValue)) continue;
        entriesValue.forEach((entry, index) => {
          if (!isRecord(entry) || !isRecord(entry.individual)) return;
          const individual = entry.individual;
          const weights = readWeights(individual.weights);
          if (!weights) return;
          const generation = numberOrUndefined(individual.generation);
          const benchmarkScore = numberOrUndefined(entry.benchmarkScore);
          add(
            trainedProfile(
              `trained:${runId}:${section.key}:${index + 1}`,
              `${section.label} · ${runLabel} #${index + 1}`,
              `Genome from AI training run ${runId}${generation === undefined ? "" : `, generation ${generation}`}${benchmarkScore === undefined ? "" : `, benchmark ${benchmarkScore}`}.`,
              weights,
              runSettings,
              { runId, generation, benchmarkScore },
            ),
          );
        });
      }
    }
  }

  return profiles;
}

export async function loadRoster(runsDir: string): Promise<ArenaAiProfile[]> {
  const builtins = builtinRoster();
  const seen = new Set(builtins.map((profile) => profileSignature(profile)));
  const trained = await loadTrainedRoster(runsDir, seen);
  return [...builtins, ...trained];
}
