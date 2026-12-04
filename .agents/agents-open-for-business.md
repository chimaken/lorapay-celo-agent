# Agents Open for Business — Hackathon Skill

## Event
- **Hackathon:** Agents Open for Business (Loops House / Celo)
- **Deadline:** Dec 7, 2026, 09:00 GMT
- **Prize Pool:** $5,000 total across 4 tracks
- **Network:** Celo MAINNET only (testnet refs in repo OK)
- **Build window:** Nov 20 – Dec 7, 2026

## Our Project: LoraPay Naija Agent
Offline-capable naira payment agent adapting Bridgewise Aevum Pay architecture to Celo mainnet.
- Receives USD₮, converts to cNGN via Textile FX, pays Nigerian recipients
- Session-key wallet with onchain spend cap, contract allowlist, expiry, revocable in one tx
- ERC-8004 agent identity + Self Agent ID verification
- Attribution tags on every transaction

## Tracks We're Entering
1. **Stablecoin Corridors (Textile FX)** — $1,000 / $600 / $400
   - At least one tagged Textile FX conversion (USD₮ → cNGN) on mainnet
   - Payment in cNGN reaching an independent recipient (not team-funded)
   - ERC-8004 identity required
2. **Altana Smart Agentic Wallets** — $750 + 25k XP / $250 + 10k XP
   - Non-custodial smart wallet with session key: spend cap, contract allowlist, expiry
   - Enforced onchain, revocable in one transaction
   - x402 self-payment within cap is in scope

## Token Addresses (Celo Mainnet, 18 decimals)
- USD₮: 0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e
- cNGN: 0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f
- Textile LimitOrderReactor: 0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3

## Faucet Codes (until Dec 7)
- CELO: PM2M4C (0.25 per claim)
- USD₮: QXO4ND (0.10 per claim)

## Critical Technical Requirements
1. **ERC-8021 Attribution Tags:** Append to EVERY tx calldata in the tx-building code (NOT in contracts). Wire BEFORE first mainnet tx. Cannot be added retroactively. For Textile FX: append to transactions.swap.data. For x402: register PayTo address instead.
2. **ERC-8004:** Register agent identity from agent's wallet before deadline. Visible on 8004scan.io.
3. **Self Agent ID:** Passport-proof link to unique person. Required for Self track, recommended everywhere.
4. **x402 Facilitator:** https://x402.celo.org — settles 10 stablecoins incl. cNGN. New accounts get 100 free settlement credits.
5. **Independent Users:** Wallets outside team, not funded by team. Exchanges/pools/routers don't count.

## Judging Criteria (25% each for Stablecoin Corridors & Altana)
1. Quality of execution — working end-to-end flow, clean repo, demo video
2. Clear value proposition — Nigerian freelancer/merchant payout story
3. Initial traction with tagged onchain activity — 3-5 real independent users
4. Named user with a real job done — one actual Nigerian freelancer/merchant, documented by name

## Submission Checklist
- [ ] ERC-8021 attribution tag wired in tx builder BEFORE any mainnet tx
- [ ] ERC-8004 agent identity registered from agent wallet
- [ ] At least one tagged Textile FX USD₮→cNGN conversion on mainnet
- [ ] At least one cNGN payment to independent recipient
- [ ] Session-key wallet with cap/allowlist/expiry/revoke deployed
- [ ] Public GitHub repo with code written after Nov 20
- [ ] Demo video ≤3 min showing real payout with tagged txs
- [ ] Named user case study documented in README
- [ ] Submit on loops.house before Dec 7, 09:00 GMT with agent wallet address

## Infrastructure
- x402 facilitator: https://x402.celo.org
- 8004scan: https://8004scan.io
- Textile FX: request-for-quote mechanism, quotes work with just a wallet
- buy marketplace: @celo/buy npm package (optional, favors judging)
- Chainstack: 3 months Growth Plan perk for participants
- AskBots: two code reviews (Dec 4 and during build)
- Prezenti Frontier grants: up to $15,000, applications open until Dec 29
