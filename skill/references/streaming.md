# Realtime Out-of-Range Alerting

Replace polling with a push stream. The instant the current tick / active bin crosses a
stored position bound, fire an out-of-range alert. Default to the free path
(`accountSubscribe` over WS); upgrade to Yellowstone gRPC / Helius LaserStream when the
account fan-out or latency demands it.

`watcher.ts` exports `startWatcher(opts)` and uses a RECONNECTING stream.

## What to watch

Subscribe to the POOL state account (carries the live tick / sqrt-price / active bin), not
each position. Positions are static between txs; the pool's current price is what moves.
Keep stored bounds (`tickLower`/`tickUpper` per `LpPosition`) in memory; on each pool
update decode the current tick and compare.

| Venue    | Account to watch | Field to decode                |
|----------|------------------|--------------------------------|
| Orca     | whirlpool        | `tickCurrentIndex`             |
| Raydium  | CLMM pool state  | `tickCurrent`                  |
| Meteora  | lbPair           | `activeId` (active bin)        |
| Kamino   | strategy         | derive price -> in/out of range|

## Free path: accountSubscribe (WS)

```ts
import type { Address } from "@solana/kit";
import type { LpPosition } from "./types";

export interface WatchOpts {
  wsUrl: string;                       // wss endpoint
  positions: LpPosition[];             // from adapters; bounds + venue + pool
  decodeTick: (poolAddr: string, dataB64: string) => number; // venue decoder
  onAlert: (p: LpPosition, currentTick: number) => void;
  debounceMs?: number;                 // default 5000
}

export function startWatcher(opts: WatchOpts): () => void {
  const debounceMs = opts.debounceMs ?? 5000;
  const lastFired = new Map<string, number>();   // pool -> ts
  const lastState = new Map<string, boolean>();  // pool -> wasInRange
  let ws: WebSocket | null = null;
  let closed = false;
  let backoff = 1000;

  const byPool = new Map<string, LpPosition[]>();
  for (const p of opts.positions) {
    (byPool.get(p.pool) ?? byPool.set(p.pool, []).get(p.pool)!).push(p);
  }

  const connect = () => {
    ws = new WebSocket(opts.wsUrl);
    ws.onopen = () => {
      backoff = 1000;
      let id = 1;
      for (const pool of byPool.keys()) {
        ws!.send(JSON.stringify({
          jsonrpc: "2.0", id: id++, method: "accountSubscribe",
          params: [pool, { encoding: "base64", commitment: "confirmed" }],
        }));
      }
    };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data as string);
      if (msg.method !== "accountNotification") return;
      const ctx = msg.params.result;
      const pool = ctx.value?.owner ?? ctx.subId; // map via your subId->pool table in practice
      handle(pool, ctx.value.data[0]);
    };
    ws.onclose = () => { if (!closed) reconnect(); };
    ws.onerror = () => { try { ws?.close(); } catch {} };
  };

  const reconnect = () => {
    backoff = Math.min(backoff * 2, 30000);
    setTimeout(connect, backoff);
  };

  const handle = (pool: string, dataB64: string) => {
    const cur = opts.decodeTick(pool, dataB64);
    for (const p of byPool.get(pool) ?? []) {
      const nowIn = cur >= p.tickLower && cur < p.tickUpper;
      const was = lastState.get(p.pool + p.tickLower);
      lastState.set(p.pool + p.tickLower, nowIn);
      if (nowIn || was === nowIn) continue;        // only on in->out transition
      const t = Date.now();
      if (t - (lastFired.get(p.pool) ?? 0) < debounceMs) continue;
      lastFired.set(p.pool, t);
      opts.onAlert({ ...p, inRange: false }, cur);
    }
  };

  connect();
  return () => { closed = true; try { ws?.close(); } catch {} };
}
```

Note: map subscription ids -> pool addresses from each `accountSubscribe` reply
(`{ id, result }`) instead of guessing from the notification; the snippet shows the shape.

## Decoders (venue-aware, see templates/decoders.ts)

Decode the watched account's raw data to a tick / active bin. The tick lives in a
DIFFERENT account at a DIFFERENT offset per venue, so NEVER use one hardcoded offset for
all venues. `templates/decoders.ts` exports `decodeCurrentTick(venue, data)`: it prefers
the venue SDK's account decoder (lazy import) and falls back to a VERIFIED raw offset only
if the SDK is absent. The watcher keys the decode off `LpPosition.venue`.

```ts
// orca decoder, lazy (preferred path inside decoders.ts). getWhirlpoolDecoder lives
// in the @orca-so/whirlpools-CLIENT subpackage in v8, NOT the high-level package.
export async function makeOrcaDecoder() {
  const { getWhirlpoolDecoder } = await import("@orca-so/whirlpools-client");
  return (b64: string) => getWhirlpoolDecoder()
    .decode(Buffer.from(b64, "base64")).tickCurrentIndex;
}
```

Verified raw fallback offsets (i32 LE), last-verified 2026-06:

| Venue   | Account   | Field              | Offset |
|---------|-----------|--------------------|--------|
| Orca    | whirlpool | `tickCurrentIndex` | 81     |
| Raydium | pool state| `tickCurrent`      | 269    |
| Meteora | lbPair    | `activeId`         | 76 (SDK decoder strongly preferred) |

(The legacy "offset 261 for everything" was wrong: 261 is past the Orca tick, and one
offset cannot serve three different account layouts.) Meteora: decode `lbPair.activeId`;
the bin span is inclusive (`activeId <= upperBinId`), so the watcher uses an inclusive
`nowIn` comparison for meteora positions and half-open for CLMM venues. Kamino vaults have
no single pool tick - poll the strategy via `adapters/kamino.ts` instead of streaming a
single account.

## Upgrade path: Yellowstone gRPC / LaserStream

For many accounts or sub-100ms latency, swap the WS layer for `@triton-one/yellowstone-grpc`
(account subscription with filters) or Helius LaserStream. Same `handle()` logic; only the
transport and decode entrypoint change.

```ts
import Client from "@triton-one/yellowstone-grpc";
const client = new Client(process.env.GRPC_URL!, process.env.GRPC_TOKEN, undefined);
const stream = await client.subscribe();
stream.write({ accounts: { pools: { account: [...poolAddrs], owner: [], filters: [] } },
  commitment: 1 /* confirmed */ });
stream.on("data", (d) => {
  if (!d.account) return;
  // decode via decodeCurrentTick(venue, data) keyed off the position's venue.
  handle(d.account.account.pubkey, Buffer.from(d.account.account.data).toString("base64"));
});
```

gRPC streams need their own keepalive/reconnect (ping the channel; re-`subscribe` on
`error`/`end`). Reuse the same debounce + `in->out transition` gate so alerts stay quiet
when price oscillates around a bound.

## Alert hygiene

- Fire ONLY on transition (in-range -> out-of-range), not every update while out.
- Debounce per pool (default 5s) to absorb price wobble at the boundary.
- Reconnect with exponential backoff capped at 30s; on reconnect, re-subscribe all pools.
- An alert is informational. It NEVER triggers an automatic rebalance. Acting on it goes
  through `rebalancing.md`'s simulate-first, typed-human-confirm gate.
