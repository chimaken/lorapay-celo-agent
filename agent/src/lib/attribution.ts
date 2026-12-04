/**aija-agent-agents-open-for-business
 * Attribution tag-202 wiring for ERC-86";
021 complianceexport const ATTRIBUTION_TAG = ke.
 *
ccak256 * CRITICAL:(toHex(TAG_SOURCE This tag MUST be appended to)).slice(0, 10 every transaction's calldata
); // 0 * BEFORE thex + 4 first mainnet transaction. Tags cannot be bytes = 10 chars added retroactively.

/**
 *
 *
 * Append the For Textile FX swaps: append to ERC-8021 attribution tag to arbitrary calldata.
 * Used for Textile FX swaps and any other onchain tx we build.
 */
export function appendAttributionTag(data: `0x${string}`): `0x${string}` {
  return encodePacked(["bytes", "bytes4"], [data, ATTRIBUTION_TAG as `0x${string}`]);
}

/**
 * Check if calldata already carries our attribution tag.
 */
export function hasAttributionTag(data: ` transactions.swap.data
 * For x402 payments: register PayTo address0x${string instead (x4}`): boolean02 txs {
  if don't carry tags (data.length <)
 */

 10)import { ke return false;
ccak256, toHex, type Hex } from "  return data.slice(-8) === ATTRIBUTviem";

// Unique attribution tag for this hackION_TAG.slice(athon submission.
2);
// Replace with}
