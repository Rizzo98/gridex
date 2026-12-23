// PeerJS/WebRTC transport for online matches.
// The public PeerJS cloud broker is only used for discovery and signalling.
// Game traffic then flows directly between the two browsers over a reliable data channel.

import Peer from "peerjs";
import type { DataConnection } from "peerjs";
import {
  PROTOCOL_VERSION,
  SIDE_TAKEN_ERROR,
  generateMatchCode,
  isHeartbeatMessage,
  isValidMatchCode,
  matchPeerId,
  normalizeMatchCode,
  parseClientMessage,
  parseHostMessage,
  type ClientGameMessage,
  type ClientMessage,
  type HeartbeatMessage,
  type HostGameMessage,
  type HostMessage,
  type WelcomeMessage,
} from "./protocol.ts";
import type { PlayerId } from "./types.ts";

export interface HostEvents {
  /** The guest completed the join handshake. The host should now send a welcome snapshot. */
  onGuestJoined: () => void;
  /** A handshake-complete guest sent a game message. */
  onGuestMessage: (message: ClientGameMessage) => void;
  /** The guest left, stopped responding, or its data channel closed. */
  onGuestLeft: () => void;
}

export interface GuestEvents {
  /** Messages received after welcome (state snapshots and rejections). */
  onMessage: (message: HostGameMessage) => void;
  /** The host left, stopped responding, or the connection dropped. */
  onClosed: (message: string) => void;
}

export interface JoinedMatch {
  link: GuestLink;
  welcome: WelcomeMessage;
}

interface PeerFailure {
  type: string;
  message: string;
}

const HOST_ATTEMPTS = 5;
const JOIN_TIMEOUT_MS = 15_000;

// Liveness: active tabs say "ping" every few seconds. Hiding a tab says "sleep"
// so a player who switches apps is not disconnected; returning says "wake".
const HEARTBEAT_INTERVAL_MS = 3_000;
const HEARTBEAT_TIMEOUT_MS = 20_000;
const HEARTBEAT_GRACE_MS = 2_500;

class LinkLiveness {
  private readonly sendHeartbeat: (message: HeartbeatMessage) => void;
  private readonly onLost: () => void;
  private timer: ReturnType<typeof setInterval> | null = null;
  private started = false;
  private stopped = false;
  private localAwake = true;
  private remoteAwake = true;
  private lastSeen = 0;
  private graceUntil: number | null = null;

  constructor(sendHeartbeat: (message: HeartbeatMessage) => void, onLost: () => void) {
    this.sendHeartbeat = sendHeartbeat;
    this.onLost = onLost;
  }

  start(): void {
    if (this.started || this.stopped) return;
    this.started = true;
    this.localAwake =
      typeof document === "undefined" || document.visibilityState !== "hidden";
    this.lastSeen = Date.now();
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
    }
    if (this.localAwake) {
      this.sendHeartbeat({ t: "ping" });
      this.startTimer();
    } else {
      this.sendHeartbeat({ t: "sleep" });
    }
  }

  receive(message: HeartbeatMessage): void {
    if (this.stopped) return;
    this.remoteAwake = message.t !== "sleep";
    this.lastSeen = Date.now();
    this.graceUntil = null;
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.stopTimer();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
  }

  private readonly handleVisibilityChange = (): void => {
    if (this.stopped) return;
    const awake = document.visibilityState !== "hidden";
    if (awake === this.localAwake) return;
    this.localAwake = awake;
    this.lastSeen = Date.now();
    this.graceUntil = null;
    if (awake) {
      this.sendHeartbeat({ t: "wake" });
      this.sendHeartbeat({ t: "ping" });
      this.startTimer();
    } else {
      this.stopTimer();
      this.sendHeartbeat({ t: "sleep" });
    }
  };

  private readonly tick = (): void => {
    if (this.stopped || !this.localAwake) return;
    this.sendHeartbeat({ t: "ping" });
    if (!this.remoteAwake) return;

    const now = Date.now();
    if (now - this.lastSeen <= HEARTBEAT_TIMEOUT_MS) {
      this.graceUntil = null;
      return;
    }
    if (this.graceUntil === null) {
      this.graceUntil = now + HEARTBEAT_GRACE_MS;
      return;
    }
    if (now >= this.graceUntil) {
      this.stop();
      this.onLost();
    }
  };

  private startTimer(): void {
    if (this.timer !== null || this.stopped) return;
    this.timer = setInterval(this.tick, HEARTBEAT_INTERVAL_MS);
  }

  private stopTimer(): void {
    if (this.timer === null) return;
    clearInterval(this.timer);
    this.timer = null;
  }
}

function cancelledError(): Error {
  const error = new Error("Cancelled.");
  error.name = "AbortError";
  return error;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function describePeerFailure(prefix: string, error: PeerFailure): string {
  switch (error.type) {
    case "browser-incompatible":
      return "This browser can't make online matches. Try a current Chrome, Safari, Firefox or Edge.";
    case "ssl-unavailable":
      return "Online matches need an HTTPS page.";
    case "network":
    case "server-error":
    case "socket-error":
    case "socket-closed":
    case "disconnected":
      return "Couldn't reach the matchmaking service. Check your internet connection and try again.";
    default:
      return prefix;
  }
}

function describeHostFailure(error: PeerFailure): string {
  return describePeerFailure(
    "Couldn't create the match. Check your connection and try again.",
    error,
  );
}

function describeJoinFailure(error: PeerFailure): string {
  if (error.type === "peer-unavailable") {
    return "Match not found. Check the code, or ask the host to create a new one.";
  }
  return describePeerFailure(
    "Couldn't connect to the host. Check the code and your connection, then try again.",
    error,
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Host side
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Reserve a fresh match code and wait for a guest. Retries automatically on the
 * very unlikely event that the generated peer ID is already taken.
 */
export function createHostLink(
  events: HostEvents,
  hostSide: PlayerId,
  signal?: AbortSignal,
): Promise<HostLink> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(cancelledError());
      return;
    }

    let attempts = 0;
    let activePeer: Peer | null = null;
    let finished = false;

    const cleanupSignal = (): void => {
      signal?.removeEventListener("abort", handleAbort);
    };

    function handleAbort(): void {
      if (finished) return;
      finished = true;
      cleanupSignal();
      try {
        activePeer?.destroy();
      } catch {
        // Already gone.
      }
      reject(cancelledError());
    }

    signal?.addEventListener("abort", handleAbort, { once: true });

    const attempt = (): void => {
      attempts += 1;
      const code = generateMatchCode();
      let peer: Peer;
      try {
        peer = new Peer(matchPeerId(code), { debug: 0 });
      } catch {
        finished = true;
        cleanupSignal();
        reject(new Error("Couldn't start the match. Refresh the page and try again."));
        return;
      }
      activePeer = peer;
      let opened = false;
      let attemptSettled = false;

      peer.on("error", (error) => {
        if (opened || attemptSettled) return;
        attemptSettled = true;
        try {
          peer.destroy();
        } catch {
          // Already gone.
        }
        if (finished) return;
        if (error.type === "unavailable-id" && attempts < HOST_ATTEMPTS) {
          attempt();
          return;
        }
        finished = true;
        cleanupSignal();
        reject(new Error(describeHostFailure(error)));
      });

      peer.on("open", () => {
        opened = true;
        if (finished) {
          try {
            peer.destroy();
          } catch {
            // Already gone.
          }
          return;
        }
        finished = true;
        cleanupSignal();
        resolve(new HostLink(peer, code, events, hostSide));
      });
    };

    attempt();
  });
}

export class HostLink {
  readonly code: string;
  private readonly peer: Peer;
  private readonly events: HostEvents;
  private readonly hostSide: PlayerId;
  private guest: DataConnection | null = null;
  private liveness: LinkLiveness | null = null;
  private closed = false;

  constructor(peer: Peer, code: string, events: HostEvents, hostSide: PlayerId) {
    this.peer = peer;
    this.code = code;
    this.events = events;
    this.hostSide = hostSide;
    peer.on("connection", this.handleConnection);
    peer.on("error", this.handlePeerError);
  }

  private readonly handlePeerError = (error: PeerFailure): void => {
    if (this.closed) return;
    // The signalling connection is no longer needed once the data channel is up.
    // A lost data channel is reported through the connection's close event.
    console.warn("Online match signalling warning:", error.type);
  };

  private readonly handleConnection = (conn: DataConnection): void => {
    if (this.closed) {
      try {
        conn.close();
      } catch {
        // Already gone.
      }
      return;
    }
    if (this.guest) {
      this.rejectConnection(conn, "This match already has two players.");
      return;
    }

    let joined = false;

    conn.on("data", (data: unknown) => {
      if (this.closed) return;
      const message = parseClientMessage(data);
      if (!message) {
        if (!joined) this.rejectConnection(conn, "Couldn't read that join request.");
        return;
      }

      if (!joined) {
        if (message.t !== "join") {
          this.rejectConnection(conn, "Start with a join request.");
          return;
        }
        if (message.code !== normalizeMatchCode(this.code)) {
          this.rejectConnection(conn, "That match code doesn't match this room.");
          return;
        }
        if (message.v !== PROTOCOL_VERSION) {
          this.rejectConnection(
            conn,
            "This match is running a different version of the game. Refresh both pages and try again.",
          );
          return;
        }
        if (message.side === this.hostSide) {
          this.rejectConnection(conn, SIDE_TAKEN_ERROR);
          return;
        }
        if (this.guest) {
          this.rejectConnection(conn, "This match already has two players.");
          return;
        }
        joined = true;
        this.guest = conn;
        this.events.onGuestJoined();
        this.startLiveness();
        return;
      }

      if (message.t === "join") return;
      if (isHeartbeatMessage(message)) {
        this.liveness?.receive(message);
        return;
      }
      if (message.t === "leave") {
        joined = false;
        if (this.guest === conn) this.guest = null;
        this.stopLiveness();
        try {
          conn.close({ flush: true });
        } catch {
          // Already gone.
        }
        this.events.onGuestLeft();
        return;
      }
      this.events.onGuestMessage(message);
    });

    conn.on("close", () => {
      if (!joined) return;
      joined = false;
      if (this.guest === conn) {
        this.guest = null;
        this.stopLiveness();
        this.events.onGuestLeft();
      }
    });

    conn.on("error", () => {
      // The close event (or a stale connection's close) drives cleanup.
    });
  };

  private rejectConnection(conn: DataConnection, error: string): void {
    const sendRejection = (): void => {
      try {
        conn.send({ t: "reject", error } satisfies HostMessage);
      } catch {
        // The caller will see the channel close instead.
      }
      setTimeout(() => {
        try {
          conn.close({ flush: true });
        } catch {
          // Already gone.
        }
      }, 250);
    };

    if (conn.open) sendRejection();
    else conn.once("open", sendRejection);
  }

  /** Send a message to the guest, if one is connected. */
  send(message: HostMessage): void {
    if (this.closed) return;
    const conn = this.guest;
    if (!conn || !conn.open) return;
    try {
      conn.send(message);
    } catch {
      console.warn("Could not send a message to the guest.");
    }
  }

  private startLiveness(): void {
    if (this.liveness) return;
    this.liveness = new LinkLiveness(
      (message) => this.send(message),
      () => this.handleLivenessTimeout(),
    );
    this.liveness.start();
  }

  private stopLiveness(): void {
    this.liveness?.stop();
    this.liveness = null;
  }

  private handleLivenessTimeout(): void {
    if (this.closed) return;
    const conn = this.guest;
    this.guest = null;
    this.stopLiveness();
    if (conn) {
      try {
        conn.close();
      } catch {
        // Already gone.
      }
    }
    this.events.onGuestLeft();
  }

  /** End the match and release the match code. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.stopLiveness();
    const conn = this.guest;
    this.guest = null;
    if (conn) {
      try {
        if (conn.open) conn.send({ t: "closed", reason: "host-left" } satisfies HostMessage);
        conn.close({ flush: true });
      } catch {
        // Already gone.
      }
    }
    try {
      this.peer.destroy();
    } catch {
      // Already gone.
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Guest side
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Connect to a match. Resolves once the host has accepted the join request and
 * sent the opening snapshot. Rejects with a readable message otherwise.
 */
export function joinMatch(
  rawCode: string,
  guestSide: PlayerId,
  events: GuestEvents,
  signal?: AbortSignal,
): Promise<JoinedMatch> {
  return new Promise((resolve, reject) => {
    const code = normalizeMatchCode(rawCode);
    if (!isValidMatchCode(code)) {
      reject(new Error("Enter the 6-character match code from the host."));
      return;
    }
    if (signal?.aborted) {
      reject(cancelledError());
      return;
    }

    let peer: Peer;
    try {
      peer = new Peer({ debug: 0 });
    } catch {
      reject(new Error("Couldn't start the connection. Refresh the page and try again."));
      return;
    }

    let conn: DataConnection | null = null;
    let settled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    function cleanup(): void {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      signal?.removeEventListener("abort", handleAbort);
    }

    function destroy(): void {
      cleanup();
      try {
        conn?.close();
      } catch {
        // Already gone.
      }
      try {
        peer.destroy();
      } catch {
        // Already gone.
      }
    }

    function fail(error: Error | string): void {
      if (settled) return;
      settled = true;
      destroy();
      reject(typeof error === "string" ? new Error(error) : error);
    }

    function handleAbort(): void {
      fail(cancelledError());
    }

    const handlePeerError = (error: PeerFailure): void => {
      if (settled) return;
      fail(describeJoinFailure(error));
    };

    const handlePeerOpen = (): void => {
      if (settled) return;
      let connection: DataConnection;
      try {
        connection = peer.connect(matchPeerId(code), {
          reliable: true,
          serialization: "json",
        });
      } catch {
        fail("Couldn't reach the host. Check the code and try again.");
        return;
      }
      conn = connection;

      const handleOpen = (): void => {
        if (settled) return;
        try {
          connection.send({
            t: "join",
            v: PROTOCOL_VERSION,
            code,
            side: guestSide,
          } satisfies ClientMessage);
        } catch {
          fail("Couldn't reach the host. Check the code and try again.");
        }
      };

      const handleData = (data: unknown): void => {
        if (settled) return;
        const message = parseHostMessage(data);
        if (!message) return;

        if (message.t === "reject") {
          fail(message.error);
          return;
        }
        if (message.t !== "welcome") return;
        if (message.v !== PROTOCOL_VERSION) {
          fail(
            "This match is running a different version of the game. Refresh both pages and try again.",
          );
          return;
        }
        if (message.code !== code) {
          fail("The host answered with a different match. Try again.");
          return;
        }

        // Hand the open connection over to the long-lived link.
        settled = true;
        cleanup();
        peer.off("open", handlePeerOpen);
        peer.off("error", handlePeerError);
        connection.off("open", handleOpen);
        connection.off("data", handleData);
        connection.off("close", handleClose);
        connection.off("error", handleError);

        let link: GuestLink;
        try {
          link = new GuestLink(peer, code, connection, events);
        } catch {
          try {
            peer.destroy();
          } catch {
            // Already gone.
          }
          reject(new Error("Couldn't finish connecting to the host. Try again."));
          return;
        }
        resolve({ link, welcome: message });
      };

      const handleClose = (): void => {
        if (!settled) fail("The connection closed before the match started. Try again.");
      };

      const handleError = (): void => {
        if (!settled) fail("Couldn't connect to the host. Try again.");
      };

      connection.on("open", handleOpen);
      connection.on("data", handleData);
      connection.on("close", handleClose);
      connection.on("error", handleError);
    };

    timeoutId = setTimeout(() => {
      fail("The host didn't respond. Check the code and try again.");
    }, JOIN_TIMEOUT_MS);

    signal?.addEventListener("abort", handleAbort, { once: true });
    peer.on("open", handlePeerOpen);
    peer.on("error", handlePeerError);
  });
}

export class GuestLink {
  readonly code: string;
  private readonly peer: Peer;
  private readonly conn: DataConnection;
  private readonly events: GuestEvents;
  private liveness: LinkLiveness | null = null;
  private finished = false;

  constructor(peer: Peer, code: string, conn: DataConnection, events: GuestEvents) {
    this.peer = peer;
    this.code = code;
    this.conn = conn;
    this.events = events;
    conn.on("data", this.handleData);
    conn.on("close", this.handleConnectionClosed);
    conn.on("error", this.handleConnectionError);
    peer.on("error", this.handlePeerError);
    this.liveness = new LinkLiveness(
      (message) => this.send(message),
      () => this.handleLost("Connection to the host timed out."),
    );
    this.liveness.start();
  }

  private readonly handleData = (data: unknown): void => {
    if (this.finished) return;
    const message = parseHostMessage(data);
    if (!message) return;
    if (isHeartbeatMessage(message)) {
      this.liveness?.receive(message);
      return;
    }
    if (message.t === "welcome") return;
    if (message.t === "closed") {
      this.handleLost("The host left the match.");
      return;
    }
    this.events.onMessage(message);
  };

  private readonly handleConnectionClosed = (): void => {
    this.handleLost("Connection to the host was lost.");
  };

  private readonly handleConnectionError = (): void => {
    this.handleLost("Connection to the host was lost.");
  };

  private readonly handlePeerError = (error: PeerFailure): void => {
    if (this.finished) return;
    // Only the data channel matters after the match has started.
    console.warn("Online match signalling warning:", error.type);
  };

  private handleLost(message: string): void {
    if (this.finished) return;
    this.finished = true;
    this.liveness?.stop();
    this.liveness = null;
    try {
      this.peer.destroy();
    } catch {
      // Already gone.
    }
    this.events.onClosed(message);
  }

  /** Send a game message to the host. */
  send(message: ClientMessage): void {
    if (this.finished) return;
    if (!this.conn.open) {
      this.handleLost("Connection to the host was lost.");
      return;
    }
    try {
      this.conn.send(message);
    } catch {
      this.handleLost("Connection to the host was lost.");
    }
  }

  /** Leave the match deliberately without firing the "host left" callback. */
  close(): void {
    if (this.finished) return;
    this.finished = true;
    this.liveness?.stop();
    this.liveness = null;
    try {
      if (this.conn.open) this.conn.send({ t: "leave" } satisfies ClientMessage);
      this.conn.close({ flush: true });
    } catch {
      // Already gone.
    }
    try {
      this.peer.destroy();
    } catch {
      // Already gone.
    }
  }
}
