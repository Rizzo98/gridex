import { parentPort } from "node:worker_threads";
import { playArenaMatch } from "./match.ts";
import type { ArenaMatchJob, ArenaWorkerReply } from "./pool.ts";

if (!parentPort) throw new Error("The arena match worker must run inside a worker thread.");
const port = parentPort;

port.on("message", (job: ArenaMatchJob) => {
  let reply: ArenaWorkerReply;
  try {
    reply = { type: "result", jobId: job.jobId, result: playArenaMatch(job.match) };
  } catch (caught) {
    reply = {
      type: "error",
      jobId: job.jobId,
      message: caught instanceof Error ? caught.message : String(caught),
    };
  }
  port.postMessage(reply);
});

const ready: ArenaWorkerReply = { type: "ready" };
port.postMessage(ready);
