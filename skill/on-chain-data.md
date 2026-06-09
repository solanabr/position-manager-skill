---
description: On-chain data access via Helius, Birdeye, Jupiter, and Solana RPC
---

# Accessing Solana On-Chain Data for Position Management

Reference for fetching, decoding, and caching Solana DeFi position data.

## Helius Enhanced APIs

Helius provides parsed, human-readable transaction data and asset queries.

### getAssetsByOwner
Fetch all token accounts, NFTs, and program-owned accounts for a wallet.

```python
import requests

HELIUS_API_KEY="***"
HELIUS_URL = f"https://mainnet.helius-rpc.com/?api-key={HELIUS_API_KEY}"

def get_assets_by_owner(owner: str) -> list[dict]:
    payload = {
        "jsonrpc": "2.0",
        "id": "get-assets",
        "method": "getAssetsByOwner",
        "params": {
            "ownerAddress": owner,
            "page": 1,
            "limit": 1000,
            "displayOptions": {
                "showFungible": True,
                "showNativeBalance": True,
            },
        },
    }
    resp = requests.post(HELIUS_URL, json=payload)
    return resp.json()["result"]["items"]
```

### Enhanced Transaction History
Parsed transactions with decoded instructions, token transfers, and DeFi actions.

```python
def get_parsed_transactions(address: str, limit: int = 100) -> list[dict]:
    url = f"https://api.helius.xyz/v0/addresses/{address}/transactions"
    params = {"api-key": HELIUS_API_KEY, "limit": limit}
    resp = requests.get(url, params=params)
    return resp.json()
```

Transaction types Helius identifies: `SWAP`, `TRANSFER`, `NFT_SALE`, `UNKNOWN`, etc.

### Gotchas
- Free tier: 100 credits/sec, 100k credits/day. `getAssetsByOwner` costs ~2 credits.
- Transaction history limited to recent data on free tier.
- Some DeFi actions may parse as `UNKNOWN` — handle gracefully.

---

## Birdeye API

Token price data, OHLCV candles, and token metadata.

### Token Price
```python
def get_token_price(token_address: str) -> dict:
    url = "https://public-api.birdeye.so/defi/price"
    headers = {"X-API-KEY": BIRDEYE_KEY, "x-chain": "solana"}
    params = {"address": token_address}
    resp = requests.get(url, headers=headers, params=params)
    return resp.json()["data"]  # {"value": 142.5, "updateUnixTime": ..., "liquidity": ...}
```

### OHLCV Candles
```python
def get_ohlcv(token_address: str, timeframe: str = "1H", limit: int = 100) -> list[dict]:
    url = "https://public-api.birdeye.so/defi/ohlcv"
    headers = {"X-API-KEY": BIRDEYE_KEY, "x-chain": "solana"}
    params = {
        "address": token_address,
        "type": timeframe,  # 1m, 5m, 15m, 1H, 4H, 1D
        "limit": limit,
    }
    resp = requests.get(url, headers=headers, params=params)
    return resp.json()["data"]["items"]
```

### Gotchas
- Rate limits: 100 req/sec on paid plans, much lower on free tier.
- Historical data depth depends on plan tier.
- Some tokens have no Birdeye listing — fallback to Jupiter or on-chain.

---

## Jupiter Price API

Real-time pricing for all tokens with liquidity on Solana DEXs.

```python
def get_jupiter_prices(token_ids: list[str]) -> dict:
    """token_ids: list of mint addresses."""
    url = "https://api.jup.ag/price/v2"
    params = {"ids": ",".join(token_ids)}
    resp = requests.get(url, params=params)
    return resp.json()["data"]
    # {"So111...": {"price": "142.50"}, "EPjF...": {"price": "1.00"}}
```

### Swap Quote
```python
def get_swap_quote(input_mint: str, output_mint: str, amount: int) -> dict:
    url = "https://quote-api.jup.ag/v6/quote"
    params = {
        "inputMint": input_mint,
        "outputMint": output_mint,
        "amount": str(amount),
        "slippageBps": 50,
    }
    resp = requests.get(url, params=params)
    return resp.json()
```

### Gotchas
- Jupiter price is last traded price — may lag during volatility.
- No historical price data from this API (use Birdeye for history).
- Rate limits generous but be reasonable (~10 req/sec).

---

## Solana RPC for Position Data

### getAccountInfo
Fetch raw account data for any on-chain account.

```python
from solana.rpc.api import Client
from solders.pubkey import Pubkey

client = Client("https://api.mainnet-beta.solana.com")

def get_account_data(address: str) -> bytes:
    pubkey = Pubkey.from_string(address)
    resp = client.get_account_info(pubkey)
    return resp.value.data if resp.value else None
```

### getProgramAccounts
Fetch all accounts owned by a program that match filters — essential for finding user positions.

```python
def get_user_positions(program_id: str, owner: str) -> list[dict]:
    """Find all position accounts for a given owner within a program."""
    from solana.rpc.types import MemcmpOpts
    resp = client.get_program_accounts(
        Pubkey.from_string(program_id),
        memcmp_opts=[
            MemcmpOpts(offset=32, bytes=owner)  # owner field at offset 32
        ],
    )
    return [
        {"pubkey": str(acc.pubkey), "data": bytes(acc.account.data)}
        for acc in resp.value
    ]
```

### Gotchas
- `getProgramAccounts` is expensive — RPCs may rate-limit or reject it.
- Use Helius `getAssetsByOwner` as a faster alternative when possible.
- Mainnet RPC has strict rate limits — use a paid RPC (Helius, QuickNode, Triton) for production.

---

## Decoding Position Accounts

### Orca Whirlpool Position
```python
import struct

def decode_orca_position(data: bytes) -> dict:
    # Layout: discriminator(8) + whirlpool(32) + position_mint(32) +
    #         liquidity(16) + tick_lower(4) + tick_upper(4) + ...
    offset = 8  # skip discriminator
    whirlpool = data[offset:offset+32]
    offset += 32
    position_mint = data[offset:offset+32]
    offset += 32
    liquidity = int.from_bytes(data[offset:offset+16], "little")
    offset += 16
    tick_lower = struct.unpack_from("<i", data, offset)[0]
    offset += 4
    tick_upper = struct.unpack_from("<i", data, offset)[0]
    return {
        "whirlpool": whirlpool.hex(),
        "liquidity": liquidity,
        "tick_lower": tick_lower,
        "tick_upper": tick_upper,
    }
```

### Raydium CLMM Position
Different layout — check Raydium SDK or IDL for exact offsets. Generally:
- Offset 8: discriminator
- Offset 8+32: pool_id
- Then: owner, tick_lower, tick_upper, liquidity, fee_growth variables

### Meteora DLMM Position
Bin-based layout. Position stores:
- Bin ranges (lower_bin_id, upper_bin_id)
- Per-bin liquidity amounts
- Fee and reward accrual per bin

---

## Transaction Parsing

Identify DeFi actions from transaction data:

```python
SWAP_PROGRAMS = {
    "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc": "orca_whirlpool",
    "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK": "raydium_clmm",
    "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": "raydium_amm",
    "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo": "meteora_dlmm",
    "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4": "jupiter",
}

def identify_swap_program(tx: dict) -> str | None:
    """Check if transaction contains a swap instruction."""
    for ix in tx.get("instructions", []):
        if ix.get("programId") in SWAP_PROGRAMS:
            return SWAP_PROGRAMS[ix["programId"]]
    return None
```

---

## Historical Data

Fetch position history for time-weighted return calculations:

```python
def get_position_snapshots(address: str, helius_key: str, days: int = 30) -> list[dict]:
    """Get daily snapshots of position value over time."""
    txs = get_parsed_transactions(address, limit=1000)
    snapshots = []
    for tx in txs:
        if tx.get("type") in ("SWAP", "TRANSFER"):
            snapshots.append({
                "timestamp": tx["timestamp"],
                "description": tx.get("description", ""),
                "token_transfers": tx.get("tokenTransfers", []),
            })
    return snapshots
```

For continuous tracking, store daily snapshots in a local database or file.

---

## Caching Strategies

### What to Cache
| Data | Cache Duration | Reason |
|------|---------------|--------|
| Token prices | 30-60 seconds | Frequent reads, acceptable staleness |
| Account data | 5-15 seconds | On-chain state changes per slot |
| Token metadata | 24 hours | Rarely changes |
| Transaction history | 1 hour | Expensive to fetch, grows over time |
| OHLCV candles | Cache until next candle | Historical data is immutable |

### Cache Invalidation Patterns
```python
import time

class TTLCache:
    def __init__(self, ttl_seconds: int = 60):
        self._cache = {}
        self._ttl = ttl_seconds

    def get(self, key: str):
        if key in self._cache:
            value, ts = self._cache[key]
            if time.time() - ts < self._ttl:
                return value
        return None

    def set(self, key: str, value):
        self._cache[key] = (value, time.time())
```

---

## Rate Limiting and Batch Requests

```python
import asyncio

async def batch_rpc_calls(calls: list[tuple[str, dict]], rps_limit: int = 10):
    """Execute RPC calls with rate limiting."""
    results = []
    for i in range(0, len(calls), rps_limit):
        batch = calls[i:i+rps_limit]
        batch_results = await asyncio.gather(*[
            make_rpc_call(method, params) for method, params in batch
        ])
        results.extend(batch_results)
        if i + rps_limit < len(calls):
            await asyncio.sleep(1)  # respect rate limit
    return results
```

---

## WebSocket Subscriptions

Monitor accounts in real-time:

```python
import websocket
import json

def subscribe_to_account(ws_url: str, account: str, callback):
    def on_message(ws, message):
        data = json.loads(message)
        callback(data)

    ws = websocket.WebSocketApp(ws_url, on_message=on_message)
    # On connect, send:
    ws.send(json.dumps({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "accountSubscribe",
        "params": [account, {"encoding": "jsonParsed"}],
    }))
```

### Gotchas
- WebSocket connections can drop silently — implement heartbeat/reconnect.
- `accountSubscribe` fires on every slot change — debounce if processing is slow.
- Most public RPCs limit concurrent WebSocket subscriptions (use paid RPCs).