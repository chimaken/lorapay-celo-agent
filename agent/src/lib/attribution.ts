/**
 * Attribution tag wiring for ERC-8021 compliance.
 *
 * CRITICAL: This tag MUST be appended to every transaction's calldata
 * BEFORE the transaction is sent. Untagged transactions never count.
 *
 * Official tag assigned by Loops House: celo_056e29532343
 * Source: loops.house "REQUIRED FOR THIS EVENT" modal.
 *
 * ERC-8021 suffix layout (25+ bytes, read backwards from calldata end):
 *   schemaData  = codes.join(',') ASCII + codesLength (1 byte)
 *   schemaId    = 0x00
 *   ercMarker   = 0x80218021802180218021802180218021 (16 bytes)
 *
 * Verified on-chain: tx 0x3c10399f6a0cdec082b9acfe6f7bca812c3db8eea9cf6f0bef83b1ae01ce92be
 */

const OFFICIAL_TAG = "celo_056e29532343";

/** Full ERC-8021 data suffix for the official Loops House tag. */
export const ATTRIBUTION_SUFFIX: `0x${string}` =
  ("0x" +
    Buffer.from(OFFICIAL_TAG, "utf8").toString("hex") +
    OFFICIAL_TAG.length.toString(16).padStart(2, "0") +
    "00" +
    "8021".repeat(8)) as `0x${string}`;

/** Back-compat alias — the official tag string identifier. */
export const ATTRIBUTION_TAG = "celo_056e29532343";

/**
 * Append the ERC-8021 attribution suffix to arbitrary calldata.
 * Used for Textile FX swaps and any other onchain tx we build.
 * (Smart contracts ignore extra data appended beyond expected arguments.)
 */
export function appendAttributionTag(data: `0x${string}`): `0x${string}` {
  return (data + ATTRIBUTION_SUFFIX.slice(2)) as `0x${string}`;
}

/**
 * Check if calldata already carries our attribution suffix (marker at the end).
 */
export function hasAttributionTag(data: `0x${string}`): boolean {
  const marker = "80218021802180218021802180218021";
  return data.endsWith(marker);
}

/**
 * Get the PayTo address for x402 seller registration.
 * x402 transactions don't carry attribution tags in calldata,
 * so we register the agent wallet address as the PayTo identifier.
 */
export function getPayToAddress(agentWallet: `0x${string}`): `0x${string}` {
  return agentWallet;
}
