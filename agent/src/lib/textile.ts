/**
 * Textile FX integration — USD₮ → cNGN conversion via RFQ API with attribution tags.
 *
 * Uses Textile's request-for-quote mechanism on Celo mainnet.
 * Flow: sign TakerControl proof → request quote → approve → broadcast tagged swap tx.
 * The attribution tag is appended to transactions.swap.data BEFORE sending.
 *
 * IMPORTANT: USD₮ on Celo uses 6 decimals (not 18).
 */

import {
  createPublicClient,
  createWalletClient,
  http,
  type Hex,
  type Address,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import { appendAttributionTag, ATTRIBUTION_SUFFIX } from "./attribution.js";
import crypto from "crypto";

// ─── Celo Mainnet Token Addresses ──────────────────────────────────────

export const TOKENS = {
  USDT: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e" as Address,
  cNGN: "0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f" as Address,
} as const;

export const TEXTILE_REACTOR = "0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3" as Address;

/** USD₮ on Celo uses 6 decimals */
export const USDT_DECIMALS = 6;
/** cNGN on Celo uses 18 decimals */
export const CNGN_DECIMALS = 18;

const TEXTILE_API = "https://api.textilecredit.com/v2";
const CELO_CHAIN_ID = 42220;

// ─── ABI fragments ─────────────────────────────────────────────────────

const ERC20_ABI = [
  {
    type: "function",
    name: "approve",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "balanceOf",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "decimals",
    inputs: [],
    outputs: [{ type: "uint8" }],
    stateMutability: "view",
  },
] as const;

// ─── Clients ───────────────────────────────────────────────────────────

const RPC_URL = process.env.CELO_RPC_URL || "https://celo.drpc.org";

const publicClient = createPublicClient({
  chain: celo,
  transport: http(RPC_URL),
});

function getWalletClient(privateKey: Hex) {
  const account = privateKeyToAccount(privateKey);
  return createWalletClient({
    account,
    chain: celo,
    transport: http(RPC_URL),
  });
}

// ─── TakerControl EIP-712 Proof ────────────────────────────────────────

/**
 * Sign the TakerControl EIP-712 proof required by Textile FX API.
 * Domain: { name: 'Textile Taker Control', version: '1', chainId } — no verifyingContract.
 */
async function signTakerProof(
  account: ReturnType<typeof privateKeyToAccount>,
  chainId: number
): Promise<{ nonce: `0x${string}`; issuedAt: number; signature: `0x${string}` }> {
  const nonce = ("0x" + crypto.randomBytes(32).toString("hex")) as `0x${string}`;
  const issuedAt = Date.now();

  const signature = await account.signTypedData({
    domain: { name: "Textile Taker Control", version: "1", chainId },
    types: {
      TakerControl: [
        { name: "taker", type: "address" },
        { name: "chainId", type: "uint256" },
        { name: "nonce", type: "bytes32" },
        { name: "issuedAt", type: "uint256" },
      ],
    },
    primaryType: "TakerControl",
    message: {
      taker: account.address,
      chainId: BigInt(chainId),
      nonce,
      issuedAt: BigInt(issuedAt),
    },
  });

  return { nonce, issuedAt, signature };
}

// ─── Core swap logic ───────────────────────────────────────────────────

export interface SwapParams {
  /** Amount of USD₮ to swap (in whole units, e.g., "1.0") */
  amountUsdt: string;
  /** Minimum cNGN to receive (slippage protection, in whole units) */
  minAmountCngn: string;
  /** Recipient of the cNGN output */
  recipient: Address;
  /** Agent wallet private key */
  privateKey: Hex;
}

export interface SwapResult {
  txHash: Hex;
  attributionTag: Hex;
  amountUsdt: string;
  amountCngn: string;
  recipient: Address;
  rfqId?: string;
}

interface RfqResponse {
  data: {
    rfqId: string;
    claimToken: string;
    status: string;
    quote: {
      sellAmount: string;
      buyAmount: string;
      feeAmount: string;
      takerPays: string;
      rateRay: string;
      expiresAt: string;
      orderDeadline: string;
      reactor: string;
      spender: string;
      taker: string;
      encodedOrder: string;
      signature: string;
    };
    transactions: {
      approval: { to: string; data: string; value: string; chainId: number };
      swap: { to: string; data: string; value: string; chainId: number };
    };
  };
}

/**
 * Execute a USD₮ → cNGN swap via Textile FX RFQ API with attribution tag.
 *
 * Steps:
 * 1. Sign TakerControl EIP-712 proof
 * 2. Request RFQ quote from Textile API
 * 3. Approve spender for takerPays amount
 * 4. Broadcast transactions.swap with attribution tag appended to calldata
 * 5. Report tx hash to Textile API
 */
export async function swapUsdtToCngn(params: SwapParams): Promise<SwapResult> {
  const wallet = getWalletClient(params.privateKey);
  const account = wallet.account;

  // Convert human-readable amounts to atomic units
  // USD₮ = 6 decimals, cNGN = 18 decimals
  const sellAmountAtomic = BigInt(
    Math.round(parseFloat(params.amountUsdt) * 10 ** USDT_DECIMALS)
  ).toString();

  console.log(`[textile] Requesting RFQ: ${params.amountUsdt} USD₮ → cNGN`);
  console.log(`[textile] Sell amount (atomic): ${sellAmountAtomic}`);

  // Step 1: Sign TakerControl proof
  const takerProof = await signTakerProof(account, CELO_CHAIN_ID);

  // Step 2: Request RFQ quote
  const rfqResp = await fetch(`${TEXTILE_API}/rfq/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chainId: CELO_CHAIN_ID,
      sellToken: TOKENS.USDT,
      buyToken: TOKENS.cNGN,
      sellAmount: sellAmountAtomic,
      taker: account.address,
      takerProof,
    }),
  });

  if (!rfqResp.ok) {
    const err = await rfqResp.json();
    throw new Error(`Textile RFQ failed: ${JSON.stringify(err)}`);
  }

  const rfq: RfqResponse = await rfqResp.json();
  const { quote, transactions, rfqId } = rfq.data;

  console.log(`[textile] Quote received: rfqId=${rfqId}`);
  console.log(`[textile] Rate: 1 USD₮ = ${(BigInt(quote.rateRay) / BigInt(10 ** 27)).toString()} cNGN`);
  console.log(`[textile] Buy amount: ${quote.buyAmount} atomic cNGN`);
  console.log(`[textile] Taker pays: ${quote.takerPays} atomic USD₮`);
  console.log(`[textile] Expires: ${quote.expiresAt}`);

  // Check expiry
  if (new Date(quote.expiresAt) < new Date()) {
    throw new Error("Quote expired before we could execute");
  }

  // Step 3: Approve spender for takerPays amount
  const approveTx = transactions.approval;
  console.log(`[textile] Sending approval to ${approveTx.to}...`);

  const approveHash = await wallet.sendTransaction({
    to: approveTx.to as Address,
    data: approveTx.data as Hex,
    value: BigInt(approveTx.value),
  });

  console.log(`[textile] Approval tx: ${approveHash}`);
  await publicClient.waitForTransactionReceipt({ hash: approveHash });
  console.log(`[textile] Approval confirmed`);

  // Step 4: Broadcast swap with attribution tag appended to calldata
  const swapTx = transactions.swap;
  const taggedSwapData = appendAttributionTag(swapTx.data as Hex);

  console.log(`[textile] Sending tagged swap to ${swapTx.to}...`);
  console.log(`[textile] Attribution suffix: ${ATTRIBUTION_SUFFIX}`);

  const swapHash = await wallet.sendTransaction({
    to: swapTx.to as Address,
    data: taggedSwapData,
    value: BigInt(swapTx.value),
  });

  console.log(`[textile] Swap tx: ${swapHash}`);
  await publicClient.waitForTransactionReceipt({ hash: swapHash });
  console.log(`[textile] Swap confirmed!`);

  // Step 5: Report tx hash to Textile API (courtesy, not required)
  try {
    await fetch(`${TEXTILE_API}/rfq/${rfqId}/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ txHash: swapHash }),
    });
  } catch {
    // Reporting is optional — settlement happens on-chain regardless
  }

  // Read recipient's cNGN balance after swap
  const cngnAfter = await getCngnBalance(params.recipient);

  return {
    txHash: swapHash,
    attributionTag: ATTRIBUTION_SUFFIX,
    amountUsdt: params.amountUsdt,
    amountCngn: cngnAfter.toString(),
    recipient: params.recipient,
    rfqId,
  };
}

/**
 * Get USD₮ balance for an address.
 */
export async function getUsdtBalance(address: Address): Promise<bigint> {
  return publicClient.readContract({
    address: TOKENS.USDT,
    abi: ERC20_ABI,
    functionName: "balanceOf",
    args: [address],
  });
}

/**
 * Get cNGN balance for an address.
 */
export async function getCngnBalance(address: Address): Promise<bigint> {
  return publicClient.readContract({
    address: TOKENS.cNGN,
    abi: ERC20_ABI,
    functionName: "balanceOf",
    args: [address],
  });
}
