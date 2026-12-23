import { randomBytes } from "node:crypto";
import { buildGameConfig } from "./defaults.ts";
import { ArenaWorkerPool } from "./pool.ts";
import { seedFromParts } from "./random.ts";
import { ArenaStatsAccumulator } from "./stats.ts";
import type {
  AiSearchSettings,
  ArenaAiSettings,
  ArenaMatchRequest,
  ArenaMatchResult,
  ArenaMatchSummary,
  ArenaRunSettings,
  ArenaRunSnapshot,
  ParticipantId,
  ResolvedArenaRunSettings,
  RunStatus,
} from "./types.ts";

export const RECENT_MATCH_LIMIT = 100;

export interface ArenaRunOptions {
  settings: ResolvedArenaRunSettings;
  runId: string;
  onUpdate?: () => void;
  onLog?: (line: string) => void;
}

function asError(caught: unknown): Error {
  return caught instanceof Error ? caught : new Error(String(caught));
}

function searchSettings(ai: ArenaAiSettings): AiSearchSettings {
  return {
    maxDepth: ai.maxDepth,
    timeBudgetMs: ai.timeBudgetMs,
    temperature: ai.temperature,
    weights: ai.weights,
  };
}

/** Fill in a random seed when the request did not provide one. */
export function resolveRunSettings(settings: ArenaRunSettings): ResolvedArenaRunSettings {
  return {
    ...settings,
    seed: settings.seed ?? randomBytes(4).toString("hex"),
  };
}

export function idleRunSnapshot(): ArenaRunSnapshot {
  return {
    status: "idle",
    runId: null,
    startedAt: null,
    finishedAt: null,
    error: null,
    settings: null,
    completed: 0,
    total: 0,
    stats: null,
    recent: [],
    updatedAt: Date.now(),
  };
}

export class ArenaRun {
  readonly settings: ResolvedArenaRunSettings;
  readonly runId: string;
  private readonly onUpdate: (() => void) | undefined;
  private readonly onLog: ((line: string) => void) | undefined;
  private readonly requests: ArenaMatchRequest[];
  private readonly accumulator: ArenaStatsAccumulator;
  private readonly summaries: ArenaMatchSummary[] = [];
  private status: RunStatus = "idle";
  private startedAt: number | null = null;
  private finishedAt: number | null = null;
  private updatedAt = Date.now();
  private completed = 0;
  private error: string | null = null;
  private pool: ArenaWorkerPool | null = null;
  private cancelled = false;
  private failure: Error | null = null;
  private done: Promise<void> | null = null;

  constructor(options: ArenaRunOptions) {
    this.settings = options.settings;
    this.runId = options.runId;
    this.onUpdate = options.onUpdate;
    this.onLog = options.onLog;
    this.accumulator = new ArenaStatsAccumulator({
      A: options.settings.participants.A.name,
      B: options.settings.participants.B.name,
    });
    const game = buildGameConfig(options.settings.game);
    const aiA = searchSettings(options.settings.participants.A);
    const aiB = searchSettings(options.settings.participants.B);
    this.requests = Array.from({ length: options.settings.matches }, (_, index) => {
      const swap = options.settings.swapSides && index % 2 === 1;
      const topParticipant: ParticipantId = swap ? "B" : "A";
      const bottomParticipant: ParticipantId = swap ? "A" : "B";
      return {
        index,
        seed: seedFromParts(options.settings.seed, "match", index),
        topParticipant,
        bottomParticipant,
        topAi: topParticipant === "A" ? aiA : aiB,
        bottomAi: topParticipant === "A" ? aiB : aiA,
        game,
        maxMoves: options.settings.maxMoves,
        adjudicate: options.settings.adjudicate,
      };
    });
  }

  get currentStatus(): RunStatus {
    return this.status;
  }

  start(): void {
    if (this.status !== "idle") throw new Error("This arena run has already started.");
    this.status = "running";
    this.startedAt = Date.now();
    this.updatedAt = this.startedAt;
    let pool: ArenaWorkerPool;
    try {
      pool = new ArenaWorkerPool(Math.min(this.settings.workers, this.settings.matches));
    } catch (caught) {
      this.fail(asError(caught));
      return;
    }
    this.pool = pool;
    this.onUpdate?.();
    this.done = this.execute(pool);
  }

  async stop(): Promise<void> {
    if (this.status === "running") {
      this.cancelled = true;
      this.status = "stopping";
      this.updatedAt = Date.now();
      this.onUpdate?.();
      if (this.pool) await this.pool.close();
    }
    if (this.done) await this.done;
  }

  waitForCompletion(): Promise<void> {
    return this.done ?? Promise.resolve();
  }

  /** All completed match summaries, in completion order. */
  allMatches(): ArenaMatchSummary[] {
    return this.summaries.slice();
  }

  snapshot(): ArenaRunSnapshot {
    return {
      status: this.status,
      runId: this.runId,
      startedAt: this.startedAt,
      finishedAt: this.finishedAt,
      error: this.error,
      settings: this.settings,
      completed: this.completed,
      total: this.settings.matches,
      stats: this.accumulator.snapshot(),
      recent: this.summaries.slice(-RECENT_MATCH_LIMIT),
      updatedAt: this.updatedAt,
    };
  }

  private async execute(pool: ArenaWorkerPool): Promise<void> {
    try {
      const tasks = this.requests.map((request) =>
        pool.run(request).then(
          (result) => {
            if (!this.cancelled && !this.failure) this.record(result);
          },
          (caught: unknown) => {
            if (!this.cancelled && !this.failure) {
              this.failure = asError(caught);
              this.status = "stopping";
              this.updatedAt = Date.now();
              this.onUpdate?.();
              void pool.close();
            }
            throw caught;
          },
        ),
      );

      const settled = await Promise.allSettled(tasks);
      await pool.close();

      if (this.cancelled) {
        this.status = this.completed >= this.settings.matches ? "complete" : "stopped";
      } else if (this.failure) {
        this.status = "error";
        this.error = this.failure.message;
      } else {
        const rejected = settled.find(
          (entry): entry is PromiseRejectedResult => entry.status === "rejected",
        );
        if (rejected) {
          this.status = "error";
          this.failure = asError(rejected.reason);
          this.error = this.failure.message;
        } else {
          this.status = "complete";
        }
      }
      this.onLog?.(
        `Arena ${this.status}: ${this.completed}/${this.settings.matches} matches`,
      );
    } catch (caught) {
      if (!this.cancelled) {
        this.failure = asError(caught);
        this.status = "error";
        this.error = this.failure.message;
        this.onLog?.(`Arena error: ${this.error}`);
      } else {
        this.status = "stopped";
      }
    } finally {
      this.finishedAt = Date.now();
      this.updatedAt = this.finishedAt;
      this.pool = null;
      try {
        await pool.close();
      } catch {
        // The workers already exited; there is nothing left to close.
      }
      this.onUpdate?.();
    }
  }

  private record(result: ArenaMatchResult): void {
    this.accumulator.add(result);
    this.summaries.push(this.summaryOf(result));
    this.completed += 1;
    this.updatedAt = Date.now();
    this.onUpdate?.();
  }

  private summaryOf(result: ArenaMatchResult): ArenaMatchSummary {
    const top = {
      participant: result.topParticipant,
      name: this.settings.participants[result.topParticipant].name,
    };
    const bottom = {
      participant: result.bottomParticipant,
      name: this.settings.participants[result.bottomParticipant].name,
    };
    const winner =
      result.winnerParticipant === null || result.winner === null
        ? null
        : {
            participant: result.winnerParticipant,
            name: this.settings.participants[result.winnerParticipant].name,
            side: result.winner,
          };
    return {
      index: result.index,
      seed: result.seed,
      top,
      bottom,
      winner,
      termination: result.termination,
      plies: result.plies,
      rounds: result.rounds,
      scores: { top: result.scores.top, bottom: result.scores.bottom },
      durationMs: result.durationMs,
      turns: result.turns.length,
      topPawns: result.material.top.pawns,
      bottomPawns: result.material.bottom.pawns,
    };
  }

  private fail(error: Error): void {
    this.failure = error;
    this.error = error.message;
    this.status = "error";
    this.finishedAt = Date.now();
    this.updatedAt = this.finishedAt;
    this.onLog?.(`Arena error: ${error.message}`);
    this.onUpdate?.();
  }
}
