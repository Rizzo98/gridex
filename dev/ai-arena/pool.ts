import { Worker } from "node:worker_threads";
import type { ArenaMatchRequest, ArenaMatchResult } from "./types.ts";

export interface ArenaMatchJob {
  jobId: number;
  match: ArenaMatchRequest;
}

export type ArenaWorkerReply =
  | { type: "ready" }
  | { type: "result"; jobId: number; result: ArenaMatchResult }
  | { type: "error"; jobId: number; message: string };

interface ActiveJob {
  job: ArenaMatchJob;
  resolve: (result: ArenaMatchResult) => void;
  reject: (error: Error) => void;
}

interface WorkerSlot {
  worker: Worker;
  ready: boolean;
  active: ActiveJob | null;
}

function asError(caught: unknown): Error {
  return caught instanceof Error ? caught : new Error(String(caught));
}

/**
 * A fixed-size worker-thread pool. Each worker plays one complete match at a
 * time, so the HTTP server and dashboard stay responsive and matches use more
 * than one CPU core.
 */
export class ArenaWorkerPool {
  private readonly slots: WorkerSlot[] = [];
  private readonly queue: ActiveJob[] = [];
  private nextJobId = 1;
  private closed = false;
  private failure: Error | null = null;

  constructor(workerCount: number) {
    if (!Number.isInteger(workerCount) || workerCount < 1) {
      throw new Error("ArenaWorkerPool needs at least one worker thread.");
    }
    for (let index = 0; index < workerCount; index += 1) {
      this.slots.push(this.spawn());
    }
  }

  private spawn(): WorkerSlot {
    const worker = new Worker(new URL("./worker.ts", import.meta.url));
    const slot: WorkerSlot = { worker, ready: false, active: null };

    worker.on("message", (reply: ArenaWorkerReply) => {
      if (this.closed || this.failure) return;
      if (reply.type === "ready") {
        slot.ready = true;
        this.pump();
        return;
      }
      const active = slot.active;
      if (!active || active.job.jobId !== reply.jobId) return;
      slot.active = null;
      if (reply.type === "result") active.resolve(reply.result);
      else active.reject(new Error(reply.message));
      this.pump();
    });

    worker.on("error", (error: Error) => {
      this.fail(error);
    });
    worker.on("exit", (code: number) => {
      if (this.closed || this.failure) return;
      this.fail(new Error(`An arena worker exited unexpectedly (exit code ${code}).`));
    });

    return slot;
  }

  /** Queue one match. Results may resolve out of order while several workers are busy. */
  run(match: ArenaMatchRequest): Promise<ArenaMatchResult> {
    if (this.failure) return Promise.reject(this.failure);
    if (this.closed) return Promise.reject(new Error("Arena worker pool is closed."));
    const job: ArenaMatchJob = { jobId: this.nextJobId, match };
    this.nextJobId += 1;
    return new Promise<ArenaMatchResult>((resolve, reject) => {
      this.queue.push({ job, resolve, reject });
      this.pump();
    });
  }

  private pump(): void {
    if (this.closed || this.failure) return;
    for (const slot of this.slots) {
      if (!slot.ready || slot.active) continue;
      const next = this.queue.shift();
      if (!next) break;
      slot.active = next;
      try {
        slot.worker.postMessage(next.job);
      } catch (caught) {
        slot.active = null;
        next.reject(asError(caught));
      }
    }
  }

  /** Stop every worker and reject every match that has not finished. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    const closedError = new Error("The arena stopped before this match finished.");
    for (const slot of this.slots) {
      if (slot.active) {
        slot.active.reject(closedError);
        slot.active = null;
      }
    }
    for (const pending of this.queue.splice(0)) pending.reject(closedError);
    await Promise.all(
      this.slots.map(async (slot) => {
        try {
          await slot.worker.terminate();
        } catch {
          // The worker already exited; nothing else to clean up.
        }
      }),
    );
  }

  private fail(error: Error): void {
    if (this.closed || this.failure) return;
    this.failure = error;
    for (const slot of this.slots) {
      if (slot.active) {
        slot.active.reject(error);
        slot.active = null;
      }
    }
    for (const pending of this.queue.splice(0)) pending.reject(error);
    for (const slot of this.slots) {
      void slot.worker.terminate().catch(() => undefined);
    }
  }
}
