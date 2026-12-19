import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_HALL_OF_FAME_CONFIG } from "./hall-of-fame.ts";
import type { AdjudicationMode } from "./match.ts";
import { TrainingRun, trainingDerived } from "./training.ts";
import type { RunSnapshot, TrainingConfig } from "./training.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..", "..");
const DEFAULT_PORT = 4317;
const DEFAULT_HOST = "127.0.0.1";
const BROADCAST_INTERVAL_MS = 100;
const HEARTBEAT_INTERVAL_MS = 15_000;

const MIME = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  svg: "image/svg+xml",
  json: "application/json; charset=utf-8",
};

interface CliOptions {
  host: string;
  port: number;
  open: boolean;
  config: TrainingConfig;
}

interface CliState {
  host: string;
  port: number;
  open: boolean;
  populationSize: number;
  replicas: number;
  generations: number;
  maxMoves: number;
  workers: number;
  depth: number;
  temperature: number;
  mutationRate: number;
  mutationSigma: number;
  crossoverRate: number;
  eliteCount: number;
  adjudicate: AdjudicationMode;
  seed: string | null;
  eliteGiven: boolean;
  performanceArchiveSize: number;
  diversityArchiveSize: number;
  similarityThreshold: number;
  benchmarkScoreKey: string;
}

const USAGE = [
  "WarGame AI training — genetic search over the computer opponent's evaluation weights.",
  "",
  "Usage:",
  "  ./dev/ai-training/run.sh [options]",
  "  node dev/ai-training/server.ts [options]",
  "",
  "Server:",
  "  --host <host>            Bind address (default: 127.0.0.1)",
  "  --port <port>            Dashboard port; 0 chooses any free port (default: 4317)",
  "  --open                   Open the dashboard in the default browser",
  "  --no-open                Do not open a browser (overrides --open)",
  "",
  "Training:",
  "  --population <n>         Genomes per generation (default: 8)",
  "  --replicas <n>           Games per pairing (default: 2; even gives perfect color balance)",
  "  --generations <n>        Generations to run; 0 runs forever (default: 20)",
  "  --workers <n>            Match worker threads (default: available CPU threads)",
  "  --depth <plies>          Fixed search depth, at least 4 = one full round (default: 4)",
  "  --max-moves <plies>      Match cap in individual manoeuvres (default: 50)",
  "  --temperature <points>   Fixed softmax temperature used in every match (default: 1)",
  "  --mutation-rate <0..1>   Per-gene mutation probability (default: 0.2)",
  "  --mutation-sigma <x>     Log-space mutation step size (default: 0.25)",
  "  --crossover-rate <0..1>  Uniform crossover probability (default: 0.8)",
  "  --elite <n>              Genomes copied unchanged (default: 2, capped at population - 1)",
  "  --performance-archive-size <n>  Performance Archive slots (default: 10)",
  "  --diversity-archive-size <n>    Diversity Archive slots (default: 20)",
  "  --similarity-threshold <x>      Cosine similarity redundancy threshold (default: 0.98)",
  "  --benchmark-score-key <key>     Individual field holding the fixed benchmark score",
  "  --adjudicate <mode>      material | draw for games that reach the cap (default: material)",
  "  --seed <text>            Reproducible random seed (default: random)",
  "  --help, -h               Show this help",
  "",
  "Every generation is a full round-robin tournament. Fitness = wins - losses",
  "(+1 per win, -1 per loss, 0 per draw). Depth below 4 is rejected because one",
  "round is four manoeuvres. Capped games are decided by score, then material",
  "(more pawns, then more charges) unless --adjudicate draw is used.",
  "Results are written to dev/ai-training/runs/<run-id>/; the dashboard is live.",
].join("\n");

function parseInteger(flag: string, text: string): number {
  const value = Number(text);
  if (!Number.isInteger(value)) throw new Error(`${flag} must be an integer.`);
  return value;
}

function parseNumber(flag: string, text: string): number {
  const value = Number(text);
  if (!Number.isFinite(value)) throw new Error(`${flag} must be a finite number.`);
  return value;
}

function parseCli(argv: string[]): CliOptions | null {
  const state: CliState = {
    host: DEFAULT_HOST,
    port: DEFAULT_PORT,
    open: false,
    populationSize: 8,
    replicas: 2,
    generations: 20,
    maxMoves: 50,
    workers: Math.max(1, availableParallelism()),
    depth: 4,
    temperature: 1,
    mutationRate: 0.2,
    mutationSigma: 0.25,
    crossoverRate: 0.8,
    eliteCount: 2,
    adjudicate: "material",
    seed: null,
    eliteGiven: false,
    performanceArchiveSize: DEFAULT_HALL_OF_FAME_CONFIG.performanceArchiveSize,
    diversityArchiveSize: DEFAULT_HALL_OF_FAME_CONFIG.diversityArchiveSize,
    similarityThreshold: DEFAULT_HALL_OF_FAME_CONFIG.similarityThreshold,
    benchmarkScoreKey: DEFAULT_HALL_OF_FAME_CONFIG.benchmarkScoreKey,
  };

  for (let index = 0; index < argv.length; index += 1) {
    let flag = argv[index] ?? "";
    let inline: string | null = null;
    if (flag.startsWith("--") && flag.includes("=")) {
      const equals = flag.indexOf("=");
      inline = flag.slice(equals + 1);
      flag = flag.slice(0, equals);
    }

    const valueFor = (name: string): string => {
      if (inline !== null) return inline;
      const value = argv[index + 1];
      if (value === undefined) throw new Error(`${name} needs a value.`);
      index += 1;
      return value;
    };
    const noValueFor = (name: string): void => {
      if (inline !== null) throw new Error(`${name} does not take a value.`);
    };

    switch (flag) {
      case "-h":
      case "--help":
        noValueFor(flag);
        return null;
      case "--open":
        noValueFor(flag);
        state.open = true;
        break;
      case "--no-open":
        noValueFor(flag);
        state.open = false;
        break;
      case "--host":
        state.host = valueFor(flag);
        break;
      case "--port":
        state.port = parseInteger(flag, valueFor(flag));
        break;
      case "--population":
        state.populationSize = parseInteger(flag, valueFor(flag));
        break;
      case "--replicas":
        state.replicas = parseInteger(flag, valueFor(flag));
        break;
      case "--generations":
        state.generations = parseInteger(flag, valueFor(flag));
        break;
      case "--depth":
        state.depth = parseInteger(flag, valueFor(flag));
        break;
      case "--max-moves":
        state.maxMoves = parseInteger(flag, valueFor(flag));
        break;
      case "--workers":
        state.workers = parseInteger(flag, valueFor(flag));
        break;
      case "--temperature":
        state.temperature = parseNumber(flag, valueFor(flag));
        break;
      case "--mutation-rate":
        state.mutationRate = parseNumber(flag, valueFor(flag));
        break;
      case "--mutation-sigma":
        state.mutationSigma = parseNumber(flag, valueFor(flag));
        break;
      case "--crossover-rate":
        state.crossoverRate = parseNumber(flag, valueFor(flag));
        break;
      case "--elite":
        state.eliteCount = parseInteger(flag, valueFor(flag));
        state.eliteGiven = true;
        break;
      case "--performance-archive-size":
        state.performanceArchiveSize = parseInteger(flag, valueFor(flag));
        break;
      case "--diversity-archive-size":
        state.diversityArchiveSize = parseInteger(flag, valueFor(flag));
        break;
      case "--similarity-threshold":
        state.similarityThreshold = parseNumber(flag, valueFor(flag));
        break;
      case "--benchmark-score-key":
        state.benchmarkScoreKey = valueFor(flag);
        break;
      case "--adjudicate": {
        const mode = valueFor(flag);
        if (mode !== "material" && mode !== "draw") {
          throw new Error("--adjudicate must be either \"material\" or \"draw\".");
        }
        state.adjudicate = mode;
        break;
      }
      case "--seed":
        state.seed = valueFor(flag);
        break;
      default:
        throw new Error(`Unknown option: ${flag}`);
    }
  }

  if (state.host.trim() === "") throw new Error("--host must not be empty.");
  if (state.port < 0 || state.port > 65_535) throw new Error("--port must be between 0 and 65535.");
  if (state.populationSize < 2) throw new Error("--population must be at least 2.");
  if (state.replicas < 1) throw new Error("--replicas must be at least 1.");
  if (state.generations < 0) throw new Error("--generations must be 0 or more.");
  if (state.maxMoves < 1) throw new Error("--max-moves must be at least 1.");
  if (state.workers < 1) throw new Error("--workers must be at least 1.");
  if (state.depth < 4) {
    throw new Error("--depth must be at least 4 (one full round: 2 turns, 4 manoeuvres).");
  }
  if (state.temperature < 0) throw new Error("--temperature must be 0 or more.");
  if (state.mutationRate < 0 || state.mutationRate > 1) {
    throw new Error("--mutation-rate must be between 0 and 1.");
  }
  if (state.mutationSigma < 0) throw new Error("--mutation-sigma must be 0 or more.");
  if (state.crossoverRate < 0 || state.crossoverRate > 1) {
    throw new Error("--crossover-rate must be between 0 and 1.");
  }
  if (!state.eliteGiven) state.eliteCount = Math.min(2, state.populationSize - 1);
  if (state.eliteCount < 0 || state.eliteCount >= state.populationSize) {
    throw new Error("--elite must be at least 0 and less than --population.");
  }
  if (state.performanceArchiveSize < 0) {
    throw new Error("--performance-archive-size must be 0 or more.");
  }
  if (state.diversityArchiveSize < 0) {
    throw new Error("--diversity-archive-size must be 0 or more.");
  }
  if (state.similarityThreshold < -1 || state.similarityThreshold > 1) {
    throw new Error("--similarity-threshold must be between -1 and 1.");
  }
  if (state.benchmarkScoreKey.trim() === "") {
    throw new Error("--benchmark-score-key must not be empty.");
  }

  const seed = state.seed ?? randomBytes(4).toString("hex");
  if (seed === "") throw new Error("--seed must not be empty.");

  return {
    host: state.host,
    port: state.port,
    open: state.open,
    config: {
      populationSize: state.populationSize,
      replicas: state.replicas,
      generations: state.generations,
      maxMoves: state.maxMoves,
      workers: state.workers,
      depth: state.depth,
      temperature: state.temperature,
      mutationRate: state.mutationRate,
      mutationSigma: state.mutationSigma,
      crossoverRate: state.crossoverRate,
      eliteCount: state.eliteCount,
      adjudicate: state.adjudicate,
      seed,
      performanceArchiveSize: state.performanceArchiveSize,
      diversityArchiveSize: state.diversityArchiveSize,
      similarityThreshold: state.similarityThreshold,
      benchmarkScoreKey: state.benchmarkScoreKey,
    },
  };
}

function browserHost(host: string): string {
  const normalized = host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;
  if (normalized.includes(":") && !normalized.startsWith("[")) return `[${normalized}]`;
  return normalized;
}

function openBrowser(url: string): void {
  let command: string;
  let args: string[];
  if (process.platform === "darwin") {
    command = "open";
    args = [url];
  } else if (process.platform === "win32") {
    command = "cmd";
    args = ["/c", "start", "", url];
  } else {
    command = "xdg-open";
    args = [url];
  }

  try {
    const child = spawn(command, args, { detached: true, stdio: "ignore" });
    child.on("error", () => {
      console.warn(`Could not open the browser automatically. Open ${url}`);
    });
    child.unref();
  } catch {
    console.warn(`Could not open the browser automatically. Open ${url}`);
  }
}

class DashboardHub {
  private readonly getSnapshot: () => RunSnapshot | null;
  private readonly clients = new Set<ServerResponse>();
  private readonly heartbeats = new Map<ServerResponse, ReturnType<typeof setInterval>>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastSentAt = 0;
  private dirty = false;

  constructor(getSnapshot: () => RunSnapshot | null) {
    this.getSnapshot = getSnapshot;
  }

  schedule(): void {
    this.dirty = true;
    if (this.clients.size === 0 || this.timer !== null) return;
    const delay = Math.max(0, BROADCAST_INTERVAL_MS - (Date.now() - this.lastSentAt));
    this.timer = setTimeout(() => this.flush(), delay);
  }

  private flush(): void {
    this.timer = null;
    if (!this.dirty || this.clients.size === 0) return;
    this.dirty = false;
    const snapshot = this.getSnapshot();
    if (!snapshot) return;
    const payload = `data: ${JSON.stringify(snapshot)}\n\n`;
    for (const client of this.clients) {
      if (!client.writableEnded) client.write(payload);
    }
    this.lastSentAt = Date.now();
  }

  addClient(req: IncomingMessage, res: ServerResponse): void {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.write("retry: 1000\n\n");
    const initial = this.getSnapshot();
    if (initial) res.write(`data: ${JSON.stringify(initial)}\n\n`);
    this.clients.add(res);

    const cleanup = (): void => {
      this.clients.delete(res);
      const heartbeat = this.heartbeats.get(res);
      if (heartbeat) clearInterval(heartbeat);
      this.heartbeats.delete(res);
    };
    const heartbeat = setInterval(() => {
      if (!res.writableEnded) res.write(": keep-alive\n\n");
    }, HEARTBEAT_INTERVAL_MS);
    this.heartbeats.set(res, heartbeat);
    req.on("close", cleanup);
    res.on("close", cleanup);
    res.on("error", cleanup);
  }
}

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": MIME.json,
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

async function serveFile(
  res: ServerResponse,
  filePath: string,
  contentType: string,
): Promise<void> {
  const body = await readFile(filePath);
  res.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "Content-Length": body.byteLength,
  });
  res.end(body);
}

function attachRoutes(
  server: Server,
  hub: DashboardHub,
  getSnapshot: () => RunSnapshot | null,
): void {
  server.on("request", (req, res) => {
    void (async () => {
      if ((req.method ?? "GET") !== "GET") {
        res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Method not allowed");
        return;
      }

      let pathname: string;
      try {
        pathname = new URL(req.url ?? "/", "http://localhost").pathname;
      } catch {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Bad request");
        return;
      }

      if (pathname === "/events") {
        hub.addClient(req, res);
        return;
      }
      if (pathname === "/api/state") {
        const snapshot = getSnapshot();
        if (!snapshot) {
          sendJson(res, 503, { error: "Training has not started yet." });
          return;
        }
        sendJson(res, 200, snapshot);
        return;
      }

      const staticFiles: Record<string, { path: string; type: string }> = {
        "/": { path: join(HERE, "dashboard.html"), type: MIME.html },
        "/dashboard.html": { path: join(HERE, "dashboard.html"), type: MIME.html },
        "/dashboard.css": { path: join(HERE, "dashboard.css"), type: MIME.css },
        "/dashboard.js": { path: join(HERE, "dashboard.js"), type: MIME.js },
        "/favicon.svg": { path: join(REPO_ROOT, "favicon.svg"), type: MIME.svg },
        "/assets/fonts/space-grotesk.css": {
          path: join(REPO_ROOT, "assets", "fonts", "space-grotesk.css"),
          type: MIME.css,
        },
      };
      const asset = staticFiles[pathname];
      if (!asset) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not found");
        return;
      }
      await serveFile(res, asset.path, asset.type);
    })().catch((caught: unknown) => {
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      }
      if (!res.writableEnded) {
        const message = caught instanceof Error ? caught.message : String(caught);
        res.end(`Server error: ${message}`);
      }
    });
  });
}

function listen(server: Server, port: number, host: string): Promise<void> {
  return new Promise((resolveListen, rejectListen) => {
    const onError = (error: Error): void => {
      server.off("listening", onListening);
      rejectListen(error);
    };
    const onListening = (): void => {
      server.off("error", onError);
      resolveListen();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, host);
  });
}

async function main(): Promise<void> {
  let options: CliOptions | null;
  try {
    options = parseCli(process.argv.slice(2));
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught);
    console.error(`Argument error: ${message}\n`);
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }
  if (!options) {
    console.log(USAGE);
    return;
  }

  const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomBytes(2).toString("hex")}`;
  const runDir = join(HERE, "runs", runId);
  let trainer: TrainingRun | null = null;
  const getSnapshot = (): RunSnapshot | null => trainer?.snapshot() ?? null;
  const hub = new DashboardHub(getSnapshot);
  const server = createServer();
  attachRoutes(server, hub, getSnapshot);

  try {
    await listen(server, options.port, options.host);
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught);
    console.error(`Could not start the dashboard on ${options.host}:${options.port}: ${message}`);
    console.error("Try a different port with --port <port>.");
    process.exitCode = 1;
    return;
  }

  const address = server.address();
  const port = address && typeof address === "object" ? address.port : options.port;
  const url = `http://${browserHost(options.host)}:${port}/`;

  trainer = new TrainingRun({
    config: options.config,
    runId,
    runDir,
    onUpdate: () => hub.schedule(),
    onLog: (line) => console.log(line),
  });
  const derived = trainingDerived(options.config);
  const config = options.config;
  const generationLimit = config.generations > 0 ? `${config.generations}` : "∞";

  console.log("");
  console.log("WarGame AI training");
  console.log(`  Dashboard  ${url}`);
  console.log(`  Results    ${runDir}`);
  console.log(
    `  Tournament ${config.populationSize} genomes · ${derived.pairingsPerGeneration} pairings × ${config.replicas} games · ${derived.gamesPerGeneration} games/generation · ${generationLimit} generations`,
  );
  console.log(
    `  Matches    ${config.maxMoves}-move cap · depth ${config.depth} · softmax T=${config.temperature} · ${config.adjudicate} adjudication`,
  );
  console.log(`  Parallelism ${config.workers} match worker thread${config.workers === 1 ? "" : "s"}`);
  console.log(
    `  Evolution  mutation ${config.mutationRate} rate / ${config.mutationSigma} sigma · crossover ${config.crossoverRate} · ${config.eliteCount} elites · seed ${config.seed}`,
  );
  console.log(
    `  Hall of Fame  performance ${config.performanceArchiveSize} slots · diversity ${config.diversityArchiveSize} slots · similarity threshold ${config.similarityThreshold}`,
  );
  console.log("  Press Ctrl+C to stop. Results are saved after every generation.");
  console.log("");

  process.once("SIGINT", () => {
    console.log("\nStopping AI training.");
    server.close();
    process.exit(0);
  });

  void trainer.start();
  if (options.open) openBrowser(url);
}

void main().catch((caught: unknown) => {
  console.error(caught instanceof Error ? caught.message : caught);
  process.exit(1);
});
