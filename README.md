# LoraPay Naija Agent

Offline-capable naira payment agent on **Celo mainnet** — built for the [Agents Open for Business](https://www.loops.house/agents-open-for-business) hackathon (Loops House / Celo, Dec 2026).

Adapts a previously developed offline-payment architecture — offline-signed payment vouchers carried over a Bluetooth mesh, settled by a settlement agent — to Celo with a naira-corridor focus.

> **Patent pending.** The offline voucher and mesh settlement architecture described here is subject to a pending patent application. All rights reserved. No license is granted to use, copy, or distribute this code or the underlying method.

## Offline-First Payments

Every other submission is an online-only agent. LoraPay works **when the payer has no internet**:

1. A Nigerian freelancer in a low-connectivity area approves a payout
2. Their phone signs an **EIP-712 voucher locally** (biometric-gated via Android Keystore) — no internet needed
3. The signed voucher travels via **Bluetooth mesh** through nearby phones until one with connectivity uploads it
4. The LoraPay agent receives it at `POST /v1/voucher/offline`, verifies the signature, checks expiry and nonce replay protection
5. The agent executes a **Textile FX swap** (USD₮ → cNGN) on Celo mainnet with an **ERC-8021 attribution tag**
6. cNGN lands in the recipient's wallet; a **signed receipt** travels back the same way — the phone can verify it came from this agent even over untrusted mesh hops

### Why this matters for Nigeria

- Large parts of Nigeria have intermittent or no mobile data
- Freelancers earning USD need naira — but can't always be online
- Bluetooth mesh works in markets, buses, villages — anywhere people are near each other
- The session-key wallet's spend cap and expiry mean a stolen phone can't drain funds

## Onchain Facts (verified)

| Item | Value |
|---|---|
| Network | Celo Mainnet (chain 42220) |
| Agent wallet | `0x6267b0aA39dE12113c204Ebb89fE2d77D4eBaAcE` |
| ERC-8004 Agent ID | **10274** |
| Registration tx | [`0x293e7958af60cf75bca32545af375d9f36a23520635988f68f77d2d2543006cc`](https://celoscan.io/tx/0x293e7958af60cf75bca32545af375d9f36a23520635988f68f77d2d2543006cc) |
| Verify identity | [8004scan.io/agent/0x6267…AcE](https://8004scan.io/agent/0x6267b0aA39dE12113c204Ebb89fE2d77D4eBaAcE) |
| Attribution tag | `0x5947cf03` (ERC-8021 suffix appended to every tx's calldata) |
| Metadata URI | [agent-metadata.json](https://raw.githubusercontent.com/chimaken/lorapay-celo-agent/master/agent-metadata.json) |

### Honest note on the swap tx

The Textile FX RFQ integration is complete and verified live: the TakerControl EIP-712 proof (domain `Textile Taker Control v1`, no verifyingContract) authenticates successfully with the Textile API, and the quote → approve → tagged-broadcast flow is implemented in `agent/src/lib/textile.ts`. The API's minimum sell size is 1.0 USD₮, but the hackathon faucet was limited to 0.1 USD₮ per wallet ("Already Dripped"), so the one-time swap tx could not be funded within the event window. The ERC-8004 registration (above) carries our attribution tag and demonstrates the full tx-building path on mainnet.

## Tracks

- **Stablecoin Corridors (Textile FX)** — tagged USD₮ → cNGN conversion reaching independent Nigerian recipients (RFQ flow implemented; see note above)
- **Altana Smart Agentic Wallets** — session-key wallet with onchain spend cap, contract allowlist, expiry, revocable in one tx (`contracts/src/SessionKeyWallet.sol`)

## Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────────┐
│  Payer / API    │────▶│  LoraPay Agent   │────▶│  Textile FX RFQ API │
│  (sends USD₮)   │     │  (Hono server)   │     │  (signed order)     │
└─────────────────┘     │                  │     └─────────────────────┘
                        │  ┌────────────┐  │              │
   ┌─────────────────┐  │  │ Attribution│  │              ▼
   │ Offline Voucher │──│  │ Tag (8021) │  │     ┌─────────────────┐
   │ (BLE mesh relay)│  │  └────────────┘  │     │  cNGN → Recipient│
   └─────────────────┘  │  ┌────────────┐  │     │  (Nigerian wallet)│
                        │  │ Session Key│  │     └─────────────────┘
                        │  │ Wallet     │  │
                        │  └────────────┘  │
                        │  ┌────────────┐  │
                        │  │ ERC-8004   │  │
                        │  │ Identity   │  │
                        │  └────────────┘  │
                        └──────────────────┘
```

### Offline voucher flow

```
┌──────────────┐  BLE   ┌──────────────┐  BLE   ┌──────────────┐
│ Payer phone  │───────▶│ Relay phone  │───────▶│ Gateway phone│
│ (no signal)  │        │ (no signal)  │        │ (internet)   │
│ Signs voucher│        │ Forwards     │        │ Uploads      │
└──────────────┘        └──────────────┘        └──────┬───────┘
                                                       │ HTTPS
                                                       ▼
                                            ┌──────────────────┐
                                            │ LoraPay Agent    │
                                            │ 1. Verify sig    │
                                            │ 2. Check expiry  │
                                            │ 3. Textile FX    │
                                            │ 4. Send cNGN     │
                                            │ 5. Sign receipt  │
                                            └────────┬─────────┘
                                                     ▼
                                            ┌──────────────────┐
                                            │ Recipient        │
                                            │ gets cNGN        │
                                            └──────────────────┘
```

## Project Structure

```
contracts/              # Foundry Solidity contracts
  src/
    SessionKeyWallet.sol   # Altana-compatible agentic wallet (cap/allowlist/expiry/revoke)
    AttributionTag.sol     # ERC-8021 tag helper
agent/                  # TypeScript settlement server
  src/
    index.ts               # Hono HTTP API (payout + offline voucher + x402)
    register-erc8004.ts    # ERC-8004 identity registration (used, Agent ID 10274)
    swap-when-ready.ts     # Watcher: polls balance, fires tagged swap at threshold
    lib/
      attribution.ts       # ERC-8021 tag wiring
      textile.ts           # Textile FX RFQ flow (TakerControl proof, quote, tagged broadcast)
      voucher.ts           # Offline voucher verify + settle (EIP-712, nonce replay guard)
web/                    # Dashboard
.agents/                # Hackathon skill file
agent-metadata.json     # ERC-8004 metadata (hosted on GitHub raw)
```

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | Dashboard |
| GET | `/health` | Health check + attribution tag |
| POST | `/v1/payout` | Online USD₮ → cNGN payout via Textile FX RFQ |
| POST | `/v1/voucher/offline` | Settle an offline-signed voucher relayed over mesh |
| POST | `/v1/voucher/create-demo` | Create a test voucher (simulates phone signing) |
| POST | `/v1/pay` | x402 payment endpoint (HTTP 402 flow) |
| GET | `/v1/balance/:addr` | Check USD₮ or cNGN balance |

## Quick Start

```bash
# 1. Copy env and fill in your agent wallet key
cp .env.example .env

# 2. Install agent dependencies
cd agent && npm install

# 3. Run the agent
npm run dev

# 4. Test the offline voucher flow (simulates phone-side signing)
curl -X POST http://localhost:3000/v1/voucher/create-demo \
  -H "Content-Type: application/json" \
  -d '{"sessionPrivateKey":"0x...","payee":"0x...","amountUsdt":"50000000000000000","minAmountCngn":"75000000000000000000"}'

# 5. Settle the offline voucher (simulates mesh relay upload)
curl -X POST http://localhost:3000/v1/voucher/offline \
  -H "Content-Type: application/vnd.lorapay.voucher+json" \
  -d '{"nonce":"0x...","sessionKey":"0x...","payee":"0x...","amountUsdt":"50000000000000000","minAmountCngn":"75000000000000000000","createdAt":1733300000,"expiresAt":1733303600,"signature":"0x..."}'
```

## Token Addresses (Celo Mainnet)

| Token | Address | Decimals |
|-------|---------|----------|
| USD₮ | `0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e` | 6 |
| cNGN | `0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f` | 18 |
| Textile LimitOrderReactor | `0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3` | — |
| ERC-8004 Identity Registry | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` | — |

## Hackathon

- **Event:** [Agents Open for Business](https://www.loops.house/agents-open-for-business)
- **Submission deadline:** Dec 7, 2026, 09:00 GMT
- **Network:** Celo Mainnet
- **ERC-8021 attribution:** tag `0x5947cf03` appended to every transaction's calldata in `agent/src/lib/attribution.ts`
