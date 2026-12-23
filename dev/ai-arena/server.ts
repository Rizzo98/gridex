import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ArenaRun, idleRunSnapshot, resolveRunSettings } from "./arena.ts";
import { ARENA_LIMITS, defaultRunSettings } from "./defaults.ts";
import { builtinRoster, loadRoster } from "./roster.ts";
import { BOARD_FIELDS, RULE_FIELDS, WEIGHT_FIELDS } from "./schema.ts";
import type {
  ArenaAiProfile,
  ArenaBootstrap,
  ArenaRunSettings,
  ArenaRunSnapshot,
} from "./types.ts";
import { ArenaValidationError, parseRunSettings } from "./validation.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..", "..");
const TRAINING_RUNS_DIR = resolve(REPO_ROOT, "dev", "ai-training", "runs");
const DEFAULT_PORT = 4318;
const DEFAULT_HOST = "127.0.0.1";
const BROADCAST_INTERVAL_MS = 100;
const HEARTBEAT_INTERVAL_MS = 15_000;
const BODY_LIMIT_BYTES = 2_000_000;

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
  workers: number;
}

const USAGE = [
  "WarGame AI arena — tune, run and inspect AI-vs-AI matches.",
  "",
  "Usage:",
  "  ./dev/ai-arena/run.sh [options]",
  "  node dev/ai-arena/server.ts [options]",
  "",
  "Server:",
  "  --host <host>       Bind address (default: 127.0.0.1)",
  "  --port <port>       Dashboard port; 0 chooses any free port (default: 4318)",
  "  --workers <n>       Default match worker threads (default: available CPU threads)",
  "  --open              Open the dashboard in the default browser",
  "  --no-open           Do not open a browser (overrides --open)",
  "  --help, -h          Show this help",
  "",
  "Everything else — match count, AIs, search parameters, evaluation weights,",
  "rules, starting pawns and scoring zones — is tuned in the dashboard.",
].join("\n");

function parseInteger(flag: string, text: string): number {
  const value = Number(text);
  if (!Number.isInteger(value)) throw new Error(`${flag} must be an integer.`);
  return value;
}

function parseCli(argv: string[]): CliOptions | null {
  const state: CliOptions = {
    host: DEFAULT_HOST,
    port: DEFAULT_PORT,
    open: false,
    workers: Math.min(ARENA_LIMITS.maxWorkers, Math.max(1, availableParallelism())),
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
      case "--host":
        state.host = valueFor(flag);
        break;
      case "--port":
        state.port = parseInteger(flag, valueFor(flag));
        break;
      case "--workers":
        state.workers = parseInteger(flag, valueFor(flag));
        break;
      case "--open":
        noValueFor(flag);
        state.open = true;
        break;
      case "--no-open":
        noValueFor(flag);
        state.open = false;
        break;
      default:
        throw new Error(`Unknown option: ${flag}`);
    }
  }

  if (state.host.trim() === "") throw new Error("--host must not be empty.");
  if (state.port < 0 || state.port > 65_535) throw new Error("--port must be between 0 and 65535.");
  if (state.workers < 1 || state.workers > ARENA_LIMITS.maxWorkers) {
    throw new Error(`--workers must be between 1 and ${ARENA_LIMITS.maxWorkers}.`);
  }
  return state;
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

class ArenaHub {
  private readonly getSnapshot: () => ArenaRunSnapshot;
  private readonly clients = new Set<ServerResponse>();
  private readonly heartbeats = new Map<ServerResponse, ReturnType<typeof setInterval>>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastSentAt = 0;
  private dirty = false;

  constructor(getSnapshot: () => ArenaRunSnapshot) {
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
    const payload = `data: ${JSON.stringify(this.getSnapshot())}\n\n`;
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
    res.write(`data: ${JSON.stringify(this.getSnapshot())}\n\n`);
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

function sendText(res: ServerResponse, status: number, text: string): void {
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(text);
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

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer | string) => {
      const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      size += buffer.byteLength;
      if (size > BODY_LIMIT_BYTES) {
        rejectBody(new Error(`Request body is larger than ${BODY_LIMIT_BYTES} bytes.`));
        req.destroy();
        return;
      }
      chunks.push(buffer);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8").trim();
        resolveBody(text === "" ? null : (JSON.parse(text) as unknown));
      } catch {
        rejectBody(new Error("Request body is not valid JSON."));
      }
    });
    req.on("error", (error) => rejectBody(error));
  });
}

interface ServerContext {
  workers: number;
  activeRun: ArenaRun | null;
  getSnapshot: () => ArenaRunSnapshot;
}

async function buildBootstrap(context: ServerContext): Promise<ArenaBootstrap> {
  let roster: ArenaAiProfile[];
  try {
    roster = await loadRoster(TRAINING_RUNS_DIR);
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught);
    console.warn(`Could not read trained AIs from ${TRAINING_RUNS_DIR}: ${message}`);
    roster = builtinRoster();
  }
  return {
    roster,
    defaults: defaultRunSettings(context.workers),
    fields: {
      board: [...BOARD_FIELDS],
      rules: [...RULE_FIELDS],
      weights: [...WEIGHT_FIELDS],
    },
    limits: {
      maxMatches: ARENA_LIMITS.maxMatches,
      maxWorkers: ARENA_LIMITS.maxWorkers,
    },
    server: { workers: context.workers },
  };
}

function newRunId(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `${stamp}-${randomBytes(2).toString("hex")}`;
}

function isActive(status: string): boolean {
  return status === "running" || status === "stopping";
}

async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  context: ServerContext,
  hub: ArenaHub,
): Promise<void> {
  const method = req.method ?? "GET";
  let pathname: string;
  try {
    pathname = new URL(req.url ?? "/", "http://localhost").pathname;
  } catch {
    sendText(res, 400, "Bad request");
    return;
  }

  if (pathname === "/events") {
    if (method !== "GET") {
      sendText(res, 405, "Method not allowed");
      return;
    }
    hub.addClient(req, res);
    return;
  }

  if (pathname === "/api/bootstrap") {
    if (method !== "GET") {
      sendText(res, 405, "Method not allowed");
      return;
    }
    sendJson(res, 200, await buildBootstrap(context));
    return;
  }

  if (pathname === "/api/state") {
    if (method !== "GET") {
      sendText(res, 405, "Method not allowed");
      return;
    }
    sendJson(res, 200, context.getSnapshot());
    return;
  }

  if (pathname === "/api/results") {
    if (method !== "GET") {
      sendText(res, 405, "Method not allowed");
      return;
    }
    const run = context.activeRun;
    if (!run) {
      sendJson(res, 404, { error: "No arena run has been started yet." });
      return;
    }
    sendJson(res, 200, {
      runId: run.runId,
      status: run.currentStatus,
      settings: run.settings,
      matches: run.allMatches(),
    });
    return;
  }

  if (pathname === "/api/run") {
    if (method !== "POST") {
      sendText(res, 405, "Method not allowed");
      return;
    }
    let body: unknown;
    try {
      body = await readJsonBody(req);
    } catch (caught) {
      sendJson(res, 400, { error: caught instanceof Error ? caught.message : String(caught) });
      return;
    }
    let settings: ArenaRunSettings;
    try {
      settings = parseRunSettings(body);
    } catch (caught) {
      if (caught instanceof ArenaValidationError) {
        sendJson(res, 400, { error: caught.message });
        return;
      }
      throw caught;
    }
    const current = context.activeRun;
    if (current && isActive(current.currentStatus)) {
      sendJson(res, 409, {
        error: "A run is already in progress. Stop it or wait for it to finish.",
      });
      return;
    }
    const run = new ArenaRun({
      settings: resolveRunSettings(settings),
      runId: newRunId(),
      onUpdate: () => hub.schedule(),
      onLog: (line) => console.log(line),
    });
    context.activeRun = run;
    run.start();
    sendJson(res, 200, run.snapshot());
    return;
  }

  if (pathname === "/api/stop") {
    if (method !== "POST") {
      sendText(res, 405, "Method not allowed");
      return;
    }
    const run = context.activeRun;
    if (run && isActive(run.currentStatus)) await run.stop();
    sendJson(res, 200, context.getSnapshot());
    return;
  }

  if (pathname === "/api/clear") {
    if (method !== "POST") {
      sendText(res, 405, "Method not allowed");
      return;
    }
    const run = context.activeRun;
    if (run && isActive(run.currentStatus)) {
      sendJson(res, 409, { error: "Stop the current run before clearing its results." });
      return;
    }
    context.activeRun = null;
    hub.schedule();
    sendJson(res, 200, idleRunSnapshot());
    return;
  }

  if (method !== "GET") {
    sendText(res, 405, "Method not allowed");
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
    sendText(res, 404, "Not found");
    return;
  }
  await serveFile(res, asset.path, asset.type);
}

function attachRoutes(
  server: Server,
  context: ServerContext,
  hub: ArenaHub,
): void {
  server.on("request", (req, res) => {
    void handleRequest(req, res, context, hub).catch((caught: unknown) => {
      const message = caught instanceof Error ? caught.message : String(caught);
      console.error(message);
      if (!res.headersSent) {
        sendJson(res, 500, { error: message });
      } else if (!res.writableEnded) {
        res.end();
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

  const context: ServerContext = {
    workers: options.workers,
    activeRun: null,
    getSnapshot: () => context.activeRun?.snapshot() ?? idleRunSnapshot(),
  };
  const hub = new ArenaHub(context.getSnapshot);
  const server = createServer();
  attachRoutes(server, context, hub);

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
  console.log("");
  console.log("WarGame AI arena");
  console.log(`  Dashboard  ${url}`);
  console.log(`  Workers    default ${options.workers} match worker thread${options.workers === 1 ? "" : "s"}`);
  console.log("  Press Ctrl+C to stop.");
  console.log("");

  let shuttingDown = false;
  const shutdown = async (): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log("\nStopping AI arena.");
    if (context.activeRun) {
      try {
        await context.activeRun.stop();
      } catch {
        // The workers were already gone.
      }
    }
    server.close();
    process.exit(0);
  };
  process.once("SIGINT", () => {
    void shutdown();
  });
  process.once("SIGTERM", () => {
    void shutdown();
  });

  if (options.open) openBrowser(url);
}

void main().catch((caught: unknown) => {
  console.error(caught instanceof Error ? caught.message : caught);
  process.exit(1);
});
