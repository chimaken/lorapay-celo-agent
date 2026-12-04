/**
 * Attribution tag wiring for ERC-8021 compliance.
 *
 * CRITICAL: This tag MUST be appended to every transaction's calldata
 * BEFORE the first mainnet transaction. Tags cannot be added retroactively.
 *
 * For Textile FX swaps: append to transactions.swap.data
 * For x402 payments: register PayTo address instead (x402 txs don't carry tags)
 */

import { keccak256, toHex, encodePacked, type Hex } from "viem";

// Unique attribution tag for this hackathon submission.
// Replace with your actual tag from the loops.house playground if different.
const TAG_SOURCE = "lorapay-naija-agent-agents-open-for-business-2026";
export const ATTRIBUTION_TAG = keccak256(toHex(TAG_SOURCE)).slice(0, 10) as `0x${string}`; // 0x + 4 bytes = 10 chars

/**
 * Append the ERC-8021 attribution tag to arbitrary calldata.
 * Used for Textile FX swaps and any other onchain tx we build.
 */
export function appendAttributionTag(data: `0x${string}`): `0x${string}` {
  return encodePacked(["bytes", "bytes4"], [data, ATTRIBUTION_TAG]) as `0x${string}`;
}

/**
 * Check if calldata already carries our attribution tag.
 */
export function hasAttributionTag(data: `0x${string}`): boolean {
  if (data.length < 10) return false;
  return data.slice(-8) === ATTRIBUTION_TAG.slice(2);
}

/**
 * Get the PayTo address for x402 seller registration.
 * x402 transactions don't carry attribution tags in calldata,
 * so we register the agent wallet address as the PayTo identifier.
 */
export function getPayToAddress(agentWallet: `0x${string}`): `0x${string}` {
  return agentWallet;
}
