/**
 * LoraPay Naija Agent — Settlement server for Agents Open for Business hackathon.
 *
 * Endpoints:
 *   POST /v1/payout              — Trigger a USD₮ → cNGN payout to a Nigerian recipient
 *   POST /v1/voucher/offline     — Settle an offline-signed voucher (THE INNOVATION)
 *   POST /v1/voucher/create-demo — Create a test voucher (simulates phone-side signing)
 *   POST /v1/pay                 — x402 payment endpoint (HTTP 402 flow)
 *   GET  /v1/balance/:addr       — Check USD₮ or cNGN balance
 *   GET  /health                 — Health check
 *
 * Environment variables:
 *   AGENT_PRIVATE_KEY        — Hex private key for the agent wallet
 *   AGENT_WALLET_ADDRESS     — Public address (for x402 PayTo registration)
 *   PORT                     — Server port (default 3000)
 */

import "dotenv/config";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { type Hex, type Address, formatUnits } from "viem";
import { resolve } from "path";
import { swapUsdtToCngn, getUsdtBalance, getCngnBalance } from "./lib/textile.js";
import { ATTRIBUTION_TAG, getPayToAddress } from "./lib/attribution.js";
import { settleVoucher, createOfflineVoucher, type OfflineVoucher } from "./lib/voucher.js";

const app = new Hono();

// ─── Static files (dashboard) ──────────────────────────────────────────

app.use("/static/*", serveStatic({ root: resolve(__dirname, "../../web") }));

app.get("/", async (c) => {
  const fs = await import("fs");
  const htmlPath = resolve(__dirname, "../../web/index.html");
  try {
    const html = fs.readFileSync(htmlPath, "utf-8");
    return c.html(html);
  } catch {
    return c.json({ message: "Dashboard not found. Check web/index.html exists." }, 404);
  }
});

// ─── Health ────────────────────────────────────────────────────────────

app.get("/health", (c) => {
  return c.json({
    status: "ok",
    agent: "lorapay-naija-agent",
    attributionTag: ATTRIBUTION_TAG,
    payToAddress: process.env.AGENT_WALLET_ADDRESS ?? "not set",
    network: "celo-mainnet",
    timestamp: new Date().toISOString(),
  });
});

// ─── Payout: USD₮ → cNGN via Textile FX ──────────────────────────────

app.post("/v1/payout", async (c) => {
  try {
    const body = await c.req.json<{
      amountUsdt: string;
      minAmountCngn: string;
      recipient: Address;
    }>();

    const { amountUsdt, minAmountCngn, recipient } = body;

    if (!amountUsdt || !minAmountCngn || !recipient) {
      return c.json({ error: "Missing required fields: amountUsdt, minAmountCngn, recipient" }, 400);
    }

    const privateKey = process.env.AGENT_PRIVATE_KEY as Hex;
    if (!privateKey) {
      return c.json({ error: "AGENT_PRIVATE_KEY not configured" }, 500);
    }

    console.log(`[payout] ${amountUsdt} USD₮ → cNGN for ${recipient}`);

    const result = await swapUsdtToCngn({
      amountUsdt,
      minAmountCngn,
      recipient,
      privateKey,
    });

    console.log(`[payout] tx confirmed: ${result.txHash}`);

    return c.json({
      success: true,
      txHash: result.txHash,
      attributionTag: result.attributionTag,
      amountUsdt: result.amountUsdt,
      recipient: result.recipient,
      explorerUrl: `https://celoscan.io/tx/${result.txHash}`,
    });
  } catch (err) {
    console.error("[payout] error:", err);
    return c.json({ error: String(err) }, 500);
  }
});

// ─── x402 Payment endpoint ────────────────────────────────────────────

app.post("/v1/pay", async (c) => {
  // x402 flow: if no payment header, return 402 with price
  const paymentHeader = c.req.header("X-Payment");

  if (!paymentHeader) {
    // Return 402 Payment Required with pricing info
    return c.json(
      {
        error: "Payment Required",
        price: "0.01",
        currency: "cNGN",
        token: "0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f",
        network: "celo",
        payTo: getPayToAddress((process.env.AGENT_WALLET_ADDRESS ?? "0x0") as `0x${string}`),
        facilitator: "https://x402.celo.org",
      },
      402
    );
  }

  // TODO: Verify x402 payment via Celo facilitator
  // For now, acknowledge the payment header
  return c.json({
    success: true,
    message: "Payment received (verification pending)",
    paymentHeader: paymentHeader.slice(0, 20) + "...",
  });
});

// ─── Balance lookup ───────────────────────────────────────────────────

app.get("/v1/balance/:address", async (c) => {
  try {
    const address = c.req.param("address") as Address;
    const token = c.req.query("token") ?? "usdt";

    if (token === "cngn") {
      const balance = await getCngnBalance(address);
      return c.json({
        address,
        token: "cNGN",
        balance: formatUnits(balance, 18),
        raw: balance.toString(),
      });
    }

    const balance = await getUsdtBalance(address);
    return c.json({
      address,
      token: "USD₮",
      balance: formatUnits(balance, 18),
      raw: balance.toString(),
    });
  } catch (err) {
    return c.json({ error: String(err) }, 500);
  }
});

// ─── Offline Voucher Settlement (THE INNOVATION) ──────────────────────
//
// This is what makes LoraPay different from every other hackathon entry.
// A payer with no internet signs a voucher on their phone (biometric-gated),
// the voucher travels via BLE mesh through nearby phones, and when any
// relay phone hits the internet, it POSTs the voucher here. We verify the
// EIP-712 signature, check expiry/nonce, execute the Textile FX swap
// (USD₮ → cNGN) on Celo mainnet, and return a signed receipt that travels
// back the same way.
//
// Content-Type: application/vnd.lorapay.voucher+json
// This matches the Bridgewise Mesh protocol so existing mesh relays work.

const VOUCHER_CT = "application/vnd.lorapay.voucher+json";

app.post("/v1/voucher/offline", async (c) => {
  try {
    const contentType = c.req.header("Content-Type") ?? "";
    const body = await c.req.json<OfflineVoucher>();

    // Validate required fields
    if (!body.nonce || !body.sessionKey || !body.payee || !body.signature) {
      return c.json({ error: "Missing required voucher fields" }, 400);
    }

    const privateKey = process.env.AGENT_PRIVATE_KEY as Hex;
    if (!privateKey) {
      return c.json({ error: "AGENT_PRIVATE_KEY not configured" }, 500);
    }

    // Convert string amounts to bigint
    const voucher: OfflineVoucher = {
      ...body,
      amountUsdt: BigInt(body.amountUsdt as unknown as string),
      minAmountCngn: BigInt(body.minAmountCngn as unknown as string),
    };

    console.log(`[voucher] Received offline voucher ${voucher.nonce.slice(0, 10)}...`);
    console.log(`[voucher] From session key ${voucher.sessionKey}, payee ${voucher.payee}`);
    console.log(`[voucher] Created at ${new Date(voucher.createdAt * 1000).toISOString()}`);
    console.log(`[voucher] Content-Type: ${contentType}`);

    const receipt = await settleVoucher(voucher, privateKey);

    console.log(`[voucher] Result: ${receipt.status} ${receipt.txHash ?? receipt.reason ?? ""}`);

    return c.json(receipt, receipt.status === "confirmed" ? 200 : receipt.status === "retry" ? 202 : 400);
  } catch (err) {
    console.error("[voucher] error:", err);
    return c.json({ error: String(err) }, 500);
  }
});

// ─── Demo: Create a test voucher (simulates phone-side offline signing) ─

app.post("/v1/voucher/create-demo", async (c) => {
  try {
    const body = await c.req.json<{
      sessionPrivateKey: Hex;
      payee: Address;
      amountUsdt: string;
      minAmountCngn: string;
    }>();

    if (!body.sessionPrivateKey || !body.payee || !body.amountUsdt || !body.minAmountCngn) {
      return c.json({ error: "Missing fields: sessionPrivateKey, payee, amountUsdt, minAmountCngn" }, 400);
    }

    const voucher = await createOfflineVoucher({
      sessionPrivateKey: body.sessionPrivateKey,
      payee: body.payee,
      amountUsdt: BigInt(body.amountUsdt),
      minAmountCngn: BigInt(body.minAmountCngn),
    });

    return c.json({
      voucher: {
        ...voucher,
        amountUsdt: voucher.amountUsdt.toString(),
        minAmountCngn: voucher.minAmountCngn.toString(),
      },
      instructions: "POST this voucher to /v1/voucher/offline with Content-Type: application/vnd.lorapay.voucher+json to simulate a mesh-relayed offline payment.",
    });
  } catch (err) {
    console.error("[voucher/create-demo] error:", err);
    return c.json({ error: String(err) }, 500);
  }
});

// ─── Start server ─────────────────────────────────────────────────────

const port = parseInt(process.env.PORT ?? "3000", 10);

console.log(`LoraPay Naija Agent starting on port ${port}`);
console.log(`Attribution tag: ${ATTRIBUTION_TAG}`);
console.log(`Network: Celo Mainnet`);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Server running at http://localhost:${info.port}`);
});
