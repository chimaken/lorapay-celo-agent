# LoraPay Naija Agent

Offline-capable naira payment agent for the **Agents Open for Business** hackathon (Loops House / Celo).

Adapts the Bridgewise Aevum Pay architecture — offline signed payment vouchers carried over a BLE mesh, settled by a gas-paying agent — to **Celo mainnet** with a naira-corridor focus.

## What it does

A merchant or freelancer payout agent that:
1. Receives USD₮ (via x402 API payment or direct transfer)
2. Converts to cNGN via **Textile FX** on Celo mainnet (tagged transaction)
3. Pays the Nigerian recipient in cNGN
4. Operates from a **session-key wallet** with onchain spend cap, contract allowlist, and expiry — revocable in one transaction

## Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────────┐
│  Payer / API    │────▶│  LoraPay Agent   │────▶│  Textile FX Reactor │
│  (sends USD₮)   │     │  (Hono server)   │     │  (USD₮ → cNGN swap) │
└─────────────────┘     │                  │     └─────────────────────┘
                        │  ┌────────────┐  │              │
                        │  │ Attribution│  │              ▼
                        │  │ Tag (8021) │  │     ┌─────────────────┐
                        │  └────────────┘  │     │  cNGN → Recipient│
                        │  ┌────────────┐  │     │  (Nigerian wallet)│
                        │  │ Session Key│  │     └─────────────────┘
                        │  │ Wallet     │  │
                        │  └────────────┘  │
                        └──────────────────┘
```

## Tracks

- **Stablecoin Corridors (Textile FX)** — tagged USD₮ → cNGN conversion reaching independent recipients
- **Altana Smart Agentic Wallets** — session-key wallet with cap/allowlist/expiry/revoke

## Project Structure

```
contracts/          # Foundry Solidity contracts
  src/
    SessionKeyWallet.sol   # Altana-compatible agentic wallet
    AttributionTag.sol     # ERC-8021 tag helper
agent/              # TypeScript settlement server
  src/
    index.ts               # Hono HTTP API
    lib/
      attribution.ts       # ERC-8021 tag wiring
      textile.ts           # Textile FX swap logic
web/                # Dashboard (TODO)
.agents/            # Hackathon skill file
```

## Quick Start

```bash
# 1. Copy env and fill in your agent wallet key
cp .env.example .env

# 2. Install agent dependencies
cd agent && npm install

# 3. Run the agent
npm run dev

# 4. Test a payout
curl -X POST http://localhost:3000/v1/payout \
  -H "Content-Type: application/json" \
  -d '{"amountUsdt":"0.05","minAmountCngn":"50","recipient":"0x..."}'
```

## Faucets (until Dec 7)

- CELO: code `PM2M4C` (0.25 per claim)
- USD₮: code `QXO4ND` (0.10 per claim)

## Token Addresses (Celo Mainnet)

| Token | Address |
|-------|---------|
| USD₮ | `0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e` |
| cNGN | `0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f` |
| Textile Reactor | `0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3` |

## Hackathon

- **Event:** [Agents Open for Business](https://www.loops.house/agents-open-for-business)
- **Deadline:** Dec 7, 2026, 09:00 GMT
- **Network:** Celo Mainnet
- **Attribution Tag:** Wired into every transaction's calldata via `agent/src/lib/attribution.ts`
