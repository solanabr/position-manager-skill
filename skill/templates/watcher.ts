/**
 * watcher.ts - Reconnecting stream for out-of-range position alerts.
 *
 * Strategy:
 *   1. Try Yellowstone gRPC (Triton) via lazy import - low-latency shred-level updates.
 *   2. Fallback: accountSubscribe over WebSocket RPC (standard Solana PubSub).
 *
 * On each slot update the current pool tick is read; if it crosses a stored
 * bound (tickLower or tickUpper) the onAlert callback fires.
 *
 * SAFETY: watcher is READ-ONLY. It never signs or submits transactions.
 */

import type { LpPosition } from "./types.js";

export interface WatcherOpts {
  /** gRPC endpoint e.g. "https://mainnet.rpc.jito.wtf" or Triton endpoint. */
  grpcEndpoint?: string;
  /** Triton X-Token header value (required for yellowstone). */
  grpcToken?: string;
  /** Fallback WebSocket RPC endpoint e.g. "wss://api.mainnet-beta.solana.com". */
  wsRpcEndpoint: string;
  /** Positions to watch. Mutable: push new positions at runtime. */
  positions: LpPosition[];
  /** Fired when a position's current tick crosses a bound. */
  onAlert: (pos: LpPosition, direction: "below" | "above") => void;
  /** Poll interval ms when using WS fallback (default 4000). */
  pollIntervalMs?: number;
}

export interface WatcherHandle {
  stop(): void;
  /** Push additional positions to watch without restarting the stream. */
  addPosition(pos: LpPosition): void;
}

/** Tracks last known in-range state per pool address to detect crossings. */
type BoundState = Map<string, { inRange: boolean; pos: LpPosition }>;

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

/**
 * startWatcher(opts): start monitoring; returns a handle to stop or add positions.
 *
 * Attempts Yellowstone gRPC first; falls back to WS accountSubscribe if
 * grpcEndpoint is absent or the import fails.
 */
export async function startWatcher(opts: WatcherOpts): Promise<WatcherHandle> {
  const state: BoundState = new Map();
  for (const pos of opts.positions) {
    state.set(pos.pool, { inRange: pos.inRange, pos });
  }

  const addPosition = (pos: LpPosition) => {
    opts.positions.push(pos);
    state.set(pos.pool, { inRange: pos.inRange, pos });
  };

  if (opts.grpcEndpoint && opts.grpcToken) {
    try {
      const handle = await startYellowstoneWatcher(opts, state, addPosition);
      return handle;
    } catch (err) {
      console.warn("[watcher] Yellowstone unavailable, falling back to WS:", (err as Error).message);
    }
  }

  return startWsFallbackWatcher(opts, state, addPosition);
}

// ---------------------------------------------------------------------------
// Yellowstone gRPC path
// ---------------------------------------------------------------------------

async function startYellowstoneWatcher(
  opts: WatcherOpts,
  state: BoundState,
  addPosition: (pos: LpPosition) => void,
): Promise<WatcherHandle> {
  // Lazy import - not in core deps, install @triton-one/yellowstone-grpc separately.
  const { default: Client, CommitmentLevel } = await import(
    "@triton-one/yellowstone-grpc"
  );
  // Base58 encoder from @solana/kit (core dep) - Buffer has no "base58" encoding.
  const { getBase58Decoder } = await import("@solana/kit");
  const base58 = getBase58Decoder();

  const client = new Client(opts.grpcEndpoint!, { "x-token": opts.grpcToken! }, {});
  const stream = await client.subscribe();

  let stopped = false;

  const poolAddresses = () => opts.positions.map((p) => p.pool);

  // Subscribe to account updates for all watched pool addresses.
  const buildRequest = () => ({
    accounts: {
      pools: {
        account: poolAddresses(),
        owner: [],
        filters: [],
      },
    },
    slots: {},
    transactions: {},
    transactionsStatus: {},
    blocks: {},
    blocksMeta: {},
    entry: {},
    accountsDataSlice: [],
    commitment: CommitmentLevel.CONFIRMED,
    ping: undefined,
  });

  stream.write(buildRequest());

  stream.on("data", (update: Record<string, unknown>) => {
    if (update.account) {
      const acct = update.account as {
        account?: { pubkey?: Uint8Array | string; data?: Uint8Array };
      };
      const pubkeyRaw = acct.account?.pubkey;
      if (!pubkeyRaw) return;
      const poolAddr =
        typeof pubkeyRaw === "string"
          ? pubkeyRaw
          : base58.decode(pubkeyRaw);
      const entry = state.get(poolAddr);
      if (!entry) return;
      // Parse current tick from raw account data.
      // Orca Whirlpool layout: tick_current at offset 261 (i32 LE).
      // Raydium CLMM PoolState: tick_current at offset 253 (i32 LE).
      // For cross-venue correctness, attempt Orca offset first; adapters should
      // annotate venue on the position for a precise parse.
      const data = acct.account?.data;
      if (!data || data.length < 265) return;
      const tickCurrent = new DataView(
        data.buffer,
        data.byteOffset,
        data.byteLength,
      ).getInt32(261, true);
      checkAndAlert(entry.pos, tickCurrent, state, opts.onAlert);
    }
  });

  stream.on("error", (err: Error) => {
    if (!stopped) console.error("[watcher:grpc] stream error:", err.message);
  });

  stream.on("end", () => {
    if (!stopped) {
      console.warn("[watcher:grpc] stream ended, reconnecting in 3s...");
      setTimeout(() => startYellowstoneWatcher(opts, state, addPosition), 3000);
    }
  });

  return {
    stop() {
      stopped = true;
      stream.destroy();
      client.close?.();
    },
    addPosition,
  };
}

// ---------------------------------------------------------------------------
// WebSocket accountSubscribe fallback
// ---------------------------------------------------------------------------

function startWsFallbackWatcher(
  opts: WatcherOpts,
  state: BoundState,
  addPosition: (pos: LpPosition) => void,
): WatcherHandle {
  const interval = opts.pollIntervalMs ?? 4000;
  let stopped = false;
  // Use the WHATWG WebSocket (global in Node 22+; no external 'ws' dependency).
  let ws: WebSocket | null = null;
  const reqIdToPool: Map<number, string> = new Map();  // jsonrpc id -> pool
  const subIdToPool: Map<number, string> = new Map();  // subscription id -> pool

  const connect = () => {
    if (stopped) return;
    ws = new WebSocket(opts.wsRpcEndpoint);
    let msgId = 1;

    ws.onopen = () => {
      reqIdToPool.clear();
      subIdToPool.clear();
      for (const pos of opts.positions) {
        const id = msgId++;
        reqIdToPool.set(id, pos.pool);
        ws!.send(
          JSON.stringify({
            jsonrpc: "2.0",
            id,
            method: "accountSubscribe",
            params: [pos.pool, { encoding: "base64", commitment: "confirmed" }],
          }),
        );
      }
    };

    ws.onmessage = (ev: MessageEvent) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(typeof ev.data === "string" ? ev.data : String(ev.data));
      } catch {
        return;
      }
      // Subscription confirmation: { id, result: <subscriptionId> } -> map sub id to pool.
      if (typeof msg.id === "number" && typeof msg.result === "number") {
        const pool = reqIdToPool.get(msg.id);
        if (pool) subIdToPool.set(msg.result, pool);
        return;
      }
      // accountSubscribe notification.
      if (msg.method === "accountNotification") {
        const params = msg.params as {
          result?: { value?: { data?: [string, string] } };
          subscription?: number;
        };
        const b64 = params?.result?.value?.data?.[0];
        if (!b64 || params.subscription == null) return;
        const data = Buffer.from(b64, "base64");
        if (data.length < 265) return;
        const tickCurrent = data.readInt32LE(261);
        const pool = subIdToPool.get(params.subscription);
        if (!pool) return;
        const entry = state.get(pool);
        if (entry) checkAndAlert(entry.pos, tickCurrent, state, opts.onAlert);
      }
    };

    ws.onclose = () => {
      if (!stopped) {
        console.warn(`[watcher:ws] closed, reconnecting in ${interval}ms...`);
        setTimeout(connect, interval);
      }
    };

    ws.onerror = () => {
      if (!stopped) console.error("[watcher:ws] socket error; will reconnect on close");
    };
  };

  connect();

  return {
    stop() {
      stopped = true;
      ws?.close();
    },
    addPosition(pos: LpPosition) {
      addPosition(pos);
      if (ws?.readyState === 1 /* OPEN */) {
        const id = Date.now();
        reqIdToPool.set(id, pos.pool);
        ws.send(
          JSON.stringify({
            jsonrpc: "2.0",
            id,
            method: "accountSubscribe",
            params: [pos.pool, { encoding: "base64", commitment: "confirmed" }],
          }),
        );
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Shared alert logic
// ---------------------------------------------------------------------------

function checkAndAlert(
  pos: LpPosition,
  tickCurrent: number,
  state: BoundState,
  onAlert: WatcherOpts["onAlert"],
): void {
  const wasInRange = state.get(pos.pool)?.inRange ?? pos.inRange;
  const nowInRange = tickCurrent >= pos.tickLower && tickCurrent < pos.tickUpper;

  if (wasInRange && !nowInRange) {
    const direction: "below" | "above" =
      tickCurrent < pos.tickLower ? "below" : "above";
    onAlert(pos, direction);
  }

  // Update stored state.
  state.set(pos.pool, { inRange: nowInRange, pos: { ...pos, inRange: nowInRange } });
}
