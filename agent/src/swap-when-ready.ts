/**
 * Swap watcher — polls USD₮ balance and executes the tagged Textile FX swap
 * as soon as the wallet holds at least the RFQ minimum (1.0 USD₮).
 *
 * Run: npx tsx src/swap-when-ready.ts
 */

import { config } from "dotenv";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../../.env") }); // .env lives at the repo root

import { formatUnits, type Hex } from "viem";
import { swapUsdtToCngn, getUsdtBalance, getCngnBalance, TOKENS } from "./lib/textile.js";

const ADDR = process.env.AGENT_WALLET_ADDRESS as `0x${string}`;
const PK = process.env.AGENT_PRIVATE_KEY as Hex;
const MIN_ATOMIC = 1_000_000n; // 1.0 USD₮ (6 decimals)
const POLL_MS = 15_000;
const MAX_MINUTES = 120;

async function main() {
  console.log("=== LoraPay swap watcher ===");
  console.log(`Wallet: ${ADDR}`);
  console.log(`Waiting for >= ${formatUnits(MIN_ATOMIC, 6)} USD₮ (poll every ${POLL_MS / 1000}s, max ${MAX_MINUTES} min)`);

  const start = Date.now();
  while (Date.now() - start < MAX_MINUTES * 60_000) {
    try {
      const bal = await getUsdtBalance(ADDR);
      const stamp = new Date().toISOString().slice(11, 19);
      console.log(`[${stamp}] USD₮: ${formatUnits(bal, 6)}`);

      if (bal >= MIN_ATOMIC) {
        console.log("\nThreshold reached! Requesting RFQ and executing tagged swap...");

        // Swap the full balance minus a small buffer for rounding
        const amount = (Number(bal) / 1e6) - 0.001;
        const result = await swapUsdtToCngn({
          amountUsdt: amount.toFixed(3),
          minAmountCngn: "0",
          recipient: ADDR,
          privateKey: PK,
        });

        console.log("\n=== SWAP EXECUTED ===");
        console.log(`TX: https://celoscan.io/tx/${result.txHash}`);
        console.log(`Attribution tag: ${result.attributionTag}`);

        const cngn = await getCngnBalance(ADDR);
        console.log(`cNGN received: ${formatUnits(cngn, 18)}`);
        console.log("\nDONE — tagged onchain traction secured. Now submit on loops.house!");
        process.exit(0);
      }
    } catch (e) {
      console.log("poll error:", e instanceof Error ? e.message.slice(0, 100) : e);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }

  console.log("Timed out waiting for funds. Run again after claiming more USD₮.");
  process.exit(1);
}

main();
