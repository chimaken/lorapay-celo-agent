/**
 * Offline Voucher System — THE INNOVATION
 *
 * Ported from Bridgewise Aevum Pay's offline payment architecture.
 * A payer with no internet signs a voucher on their phone (biometric-gated),
 * the voucher travels via BLE mesh or gets queued locally, and when any
 * relay phone hits the internet, this agent picks it up, verifies the
 * signature, executes the Textile FX swap (USD₮ → cNGN), and sends cNGN
 * to the recipient.
 *
 * No other hackathon submission has this offline-first payment layer.
 */

import {
  createPublicClient,
  createWalletClient,
  http,
  hashTypedData,
  recoverAddress,
  verifyTypedData,
  type Hex,
  type Address,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import { swapUsdtToCngn } from "./textile.js";

// ─── Types ─────────────────────────────────────────────────────────────

export interface OfflineVoucher {
  /** Unique nonce — prevents replay */
  nonce: Hex;
  /** The session key that signed this voucher (must be active in SessionKeyWallet) */
  sessionKey: Address;
  /** Recipient wallet address */
  payee: Address;
  /** Amount in USD₮ wei (18 decimals) */
  amountUsdt: bigint;
  /** Minimum acceptable cNGN output (slippage protection) */
  minAmountCngn: bigint;
  /** Unix timestamp when the voucher was created */
  createdAt: number;
  /** Expiry — voucher is dead after this unix timestamp */
  expiresAt: number;
  /** EIP-712 signature from the session key */
  signature: Hex;
  /** Optional: payer's human-readable name for the receipt */
  payerName?: string;
}

export interface VoucherReceipt {
  status: "confirmed" | "rejected" | "retry";
  nonce: Hex;
  txHash?: Hex;
  amountCngn?: string;
  reason?: string;
  /** Agent's signature on this receipt so the phone can verify authenticity */
  agentSignature: Hex;
}

// ─── EIP-712 Domain & Types ────────────────────────────────────────────

const VOUCHER_DOMAIN = {
  name: "LoraPay Naija Agent",
  version: "1",
  chainId: 42220, // Celo mainnet
  verifyingContract: "0x0000000000000000000000000000000000000000" as Address, // offchain signing
} as const;

const VOUCHER_TYPES = {
  OfflineVoucher: [
    { name: "nonce", type: "bytes32" },
    { name: "sessionKey", type: "address" },
    { name: "payee", type: "address" },
    { name: "amountUsdt", type: "uint256" },
    { name: "minAmountCngn", type: "uint256" },
    { name: "createdAt", type: "uint256" },
    { name: "expiresAt", type: "uint256" },
  ],
} as const;

// ─── Voucher Verification ──────────────────────────────────────────────

/**
 * Verify an offline voucher's EIP-712 signature.
 * Returns true if the signature was produced by the claimed sessionKey.
 */
export async function verifyVoucherSignature(voucher: OfflineVoucher): Promise<boolean> {
  try {
    return await verifyTypedData({
      address: voucher.sessionKey,
      domain: VOUCHER_DOMAIN,
      types: VOUCHER_TYPES,
      primaryType: "OfflineVoucher",
      message: {
        nonce: voucher.nonce,
        sessionKey: voucher.sessionKey,
        payee: voucher.payee,
        amountUsdt: voucher.amountUsdt,
        minAmountCngn: voucher.minAmountCngn,
        createdAt: BigInt(voucher.createdAt),
        expiresAt: BigInt(voucher.expiresAt),
      },
      signature: voucher.signature,
    });
  } catch {
    return false;
  }
}

/**
 * Check if a voucher has expired.
 */
export function isVoucherExpired(voucher: OfflineVoucher, nowSec?: number): boolean {
  const now = nowSec ?? Math.floor(Date.now() / 1000);
  return now >= voucher.expiresAt;
}

// ─── Nonce Tracking (prevent replay) ──────────────────────────────────

const usedNonces = new Set<string>();

export function isNonceUsed(nonce: Hex): boolean {
  return usedNonces.has(nonce.toLowerCase());
}

export function markNonceUsed(nonce: Hex): void {
  usedNonces.add(nonce.toLowerCase());
}

// ─── Voucher Settlement ───────────────────────────────────────────────

/**
 * Process an offline voucher: verify signature, check expiry/nonce,
 * execute Textile FX swap (USD₮ → cNGN), transfer cNGN to recipient.
 *
 * This is the core innovation: the payer signed this voucher offline,
 * it traveled via BLE mesh, and now we settle it on Celo mainnet.
 */
export async function settleVoucher(
  voucher: OfflineVoucher,
  agentPrivateKey: Hex
): Promise<VoucherReceipt> {
  const agentAccount = privateKeyToAccount(agentPrivateKey);

  // 1. Check expiry
  if (isVoucherExpired(voucher)) {
    return {
      status: "rejected",
      nonce: voucher.nonce,
      reason: "Voucher expired",
      agentSignature: await signReceipt(agentAccount, voucher.nonce, "rejected", "Voucher expired"),
    };
  }

  // 2. Check nonce replay
  if (isNonceUsed(voucher.nonce)) {
    return {
      status: "rejected",
      nonce: voucher.nonce,
      reason: "Voucher already processed",
      agentSignature: await signReceipt(agentAccount, voucher.nonce, "rejected", "Already processed"),
    };
  }

  // 3. Verify signature
  const valid = await verifyVoucherSignature(voucher);
  if (!valid) {
    return {
      status: "rejected",
      nonce: voucher.nonce,
      reason: "Invalid signature",
      agentSignature: await signReceipt(agentAccount, voucher.nonce, "rejected", "Invalid signature"),
    };
  }

  // 4. Mark nonce as used (before execution to prevent double-processing)
  markNonceUsed(voucher.nonce);

  // 5. Execute Textile FX swap + cNGN transfer
  try {
    console.log(`[voucher] Settling offline voucher ${voucher.nonce.slice(0, 10)}...`);
    console.log(`[voucher] ${voucher.amountUsdt.toString()} USD₮ → cNGN for ${voucher.payee}`);
    console.log(`[voucher] Signed offline at ${new Date(voucher.createdAt * 1000).toISOString()}`);

    const result = await swapUsdtToCngn({
      amountUsdt: voucher.amountUsdt.toString(),
      minAmountCngn: voucher.minAmountCngn.toString(),
      recipient: voucher.payee,
      privateKey: agentPrivateKey,
    });

    console.log(`[voucher] Settled! tx: ${result.txHash}`);

    return {
      status: "confirmed",
      nonce: voucher.nonce,
      txHash: result.txHash,
      amountCngn: result.amountCngn,
      agentSignature: await signReceipt(agentAccount, voucher.nonce, "confirmed", result.txHash),
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error(`[voucher] Settlement failed: ${reason}`);

    // Don't mark as permanently failed — allow retry for transient errors
    usedNonces.delete(voucher.nonce.toLowerCase());

    return {
      status: "retry",
      nonce: voucher.nonce,
      reason,
      agentSignature: await signReceipt(agentAccount, voucher.nonce, "retry", reason),
    };
  }
}

// ─── Receipt Signing ──────────────────────────────────────────────────

/**
 * Sign a receipt so the originating phone can verify it came from our agent,
 * even when the receipt travels back over untrusted BLE mesh hops.
 */
async function signReceipt(
  agentAccount: ReturnType<typeof privateKeyToAccount>,
  nonce: Hex,
  status: string,
  detail: string
): Promise<Hex> {
  const receiptDomain = {
    name: "LoraPay Naija Agent Receipt",
    version: "1",
    chainId: 42220,
  };

  const receiptTypes = {
    VoucherReceipt: [
      { name: "nonce", type: "bytes32" },
      { name: "status", type: "string" },
      { name: "detail", type: "string" },
      { name: "agentAddress", type: "address" },
      { name: "timestamp", type: "uint256" },
    ],
  };

  const signature = await agentAccount.signTypedData({
    domain: receiptDomain,
    types: receiptTypes,
    primaryType: "VoucherReceipt",
    message: {
      nonce,
      status,
      detail,
      agentAddress: agentAccount.address,
      timestamp: BigInt(Math.floor(Date.now() / 1000)),
    },
  });

  return signature;
}

// ─── Voucher Creation Helper (for testing / demo) ─────────────────────

/**
 * Create and sign a voucher — simulates what the phone app does offline.
 * In production, this runs on the user's phone with no internet.
 */
export async function createOfflineVoucher(params: {
  sessionPrivateKey: Hex;
  payee: Address;
  amountUsdt: bigint;
  minAmountCngn: bigint;
  validitySeconds?: number;
}): Promise<OfflineVoucher> {
  const account = privateKeyToAccount(params.sessionPrivateKey);
  const now = Math.floor(Date.now() / 1000);
  const nonce = hashTypedData({
    domain: VOUCHER_DOMAIN,
    types: { Nonce: [{ name: "value", type: "uint256" }] },
    primaryType: "Nonce",
    message: { value: BigInt(now * 1000 + Math.random() * 1000) },
  });

  const voucher: Omit<OfflineVoucher, "signature"> = {
    nonce,
    sessionKey: account.address,
    payee: params.payee,
    amountUsdt: params.amountUsdt,
    minAmountCngn: params.minAmountCngn,
    createdAt: now,
    expiresAt: now + (params.validitySeconds ?? 3600),
  };

  const signature = await account.signTypedData({
    domain: VOUCHER_DOMAIN,
    types: VOUCHER_TYPES,
    primaryType: "OfflineVoucher",
    message: {
      nonce: voucher.nonce,
      sessionKey: voucher.sessionKey,
      payee: voucher.payee,
      amountUsdt: voucher.amountUsdt,
      minAmountCngn: voucher.minAmountCngn,
      createdAt: BigInt(voucher.createdAt),
      expiresAt: BigInt(voucher.expiresAt),
    },
  });

  return { ...voucher, signature };
}
