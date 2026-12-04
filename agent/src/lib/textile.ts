/**
 * Textile FX integration — USD₮ → cNGN conversion with attribution tags.
 *
 * Uses Textile's request-for-quote mechanism on Celo mainnet.
 * The attribution tag is appended to transactions.swap.data BEFORE sending.
 */

import {
  createPublicClient,
  createWalletClient,
  http,
  parseUnits,
  type Hex,
  type Address,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import { appendAttributionTag, ATTRIBUTION_TAG } from "./attribution.js";

// ─── Celo Mainnet Token Addresses ──────────────────────────────────────

export const TOKENS = {
  USDT: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e" as Address,
  cNGN: "0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f" as Address,
} as const;

export const TEXTILE_REACTOR = "0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3" as Address;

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
] as const;

const REACTOR_ABI = [
  {
    type: "function",
    name: "swap",
    inputs: [
      {
        name: "order",
        type: "tuple",
        components: [
          { name: "tokenIn", type: "address" },
          { name: "tokenOut", type: "address" },
          { name: "amountIn", type: "uint256" },
          { name: "minAmountOut", type: "uint256" },
          { name: "recipient", type: "address" },
          { name: "deadline", type: "uint256" },
        ],
      },
      { name: "data", type: "bytes" },
    ],
    outputs: [],
    stateMutability: "payable",
  },
] as const;

// ─── Clients ───────────────────────────────────────────────────────────

const publicClient = createPublicClient({
  chain: celo,
  transport: http("https://forno.celo.org"),
});

function getWalletClient(privateKey: Hex) {
  const account = privateKeyToAccount(privateKey);
  return createWalletClient({
    account,
    chain: celo,
    transport: http("https://forno.celo.org"),
  });
}

// ─── Core swap logic ───────────────────────────────────────────────────

export interface SwapParams {
  /** Amount of USD₮ to swap (in whole units, e.g., "1.5") */
  amountUsdt: string;
  /** Minimum cNGN to receive (slippage protection) */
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
}

/**
 * Execute a USD₮ → cNGN swap via Textile FX with attribution tag.
 *
 * Steps:
 * 1. Approve Textile reactor to spend USD₮
 * 2. Build swap calldata with attribution tag appended
 * 3. Send the tagged transaction to Celo mainnet
 */
export async function swapUsdtToCngn(params: SwapParams): Promise<SwapResult> {
  const wallet = getWalletClient(params.privateKey);
  const agentAddress = wallet.account.address;

  const amountIn = parseUnits(params.amountUsdt, 18);
  const minOut = parseUnits(params.minAmountCngn, 18);
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 300); // 5 min

  // Step 1: Approve reactor to spend USD₮
  const approveHash = await wallet.writeContract({
    address: TOKENS.USDT,
    abi: ERC20_ABI,
    functionName: "approve",
    args: [TEXTILE_REACTOR, amountIn],
  });
  await publicClient.waitForTransactionReceipt({ hash: approveHash });

  // Step 2: Build swap order
  const order = {
    tokenIn: TOKENS.USDT,
    tokenOut: TOKENS.cNGN,
    amountIn,
    minAmountOut: minOut,
    recipient: params.recipient,
    deadline,
  };

  // Step 3: Encode swap calldata and APPEND attribution tag
  // This is the critical ERC-8021 step — tag goes in the tx calldata
  const swapData = encodeSwapData(order);
  const taggedData = appendAttributionTag(swapData);

  // Step 4: Send the tagged swap transaction
  const txHash = await wallet.writeContract({
    address: TEXTILE_REACTOR,
    abi: REACTOR_ABI,
    functionName: "swap",
    args: [order, taggedData],
  });

  await publicClient.waitForTransactionReceipt({ hash: txHash });

  // Read the recipient's cNGN balance after swap to report actual output
  const cngnAfter = await getCngnBalance(params.recipient);

  return {
    txHash,
    attributionTag: ATTRIBUTION_TAG,
    amountUsdt: params.amountUsdt,
    amountCngn: cngnAfter.toString(),
    recipient: params.recipient,
  };
}

/**
 * Encode the swap order into calldata bytes (without the tag).
 * The tag is appended separately via appendAttributionTag().
 */
function encodeSwapData(order: {
  tokenIn: Address;
  tokenOut: Address;
  amountIn: bigint;
  minAmountOut: bigint;
  recipient: Address;
  deadline: bigint;
}): Hex {
  // Simplified encoding — in production, use viem's encodeFunctionData
  // with the full reactor ABI for correct selector + packing
  const { encodeFunctionData } = require("viem");
  return encodeFunctionData({
    abi: REACTOR_ABI,
    functionName: "swap",
    args: [order, "0x"],
  }) as Hex;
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
