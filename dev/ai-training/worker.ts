import { parentPort } from "node:worker_threads";
import { mulberry32 } from "./ga.ts";
import { playMatch } from "./match.ts";
import type { MatchJob, MatchWorkerReply } from "./pool.ts";

if (!parentPort) throw new Error("The training match worker must run inside a worker thread.");
const port = parentPort;

port.on("message", (job: MatchJob) => {
  let reply: MatchWorkerReply;
  try {
    const { match } = job;
    const result = playMatch({
      topWeights: match.topWeights,
      bottomWeights: match.bottomWeights,
      rng: mulberry32(match.seed),
      depth: match.depth,
      temperature: match.temperature,
      maxMoves: match.maxMoves,
      adjudicate: match.adjudicate,
    });
    reply = { type: "result", jobId: job.jobId, result };
  } catch (caught) {
    reply = {
      type: "error",
      jobId: job.jobId,
      message: caught instanceof Error ? caught.message : String(caught),
    };
  }
  port.postMessage(reply);
});

const ready: MatchWorkerReply = { type: "ready" };
port.postMessage(ready);
