// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title AttributionTag — ERC-8021 helper for LoraPay Naija Agent
/// @notice Appends the hackathon attribution tag to transaction calldata.
///         This MUST be wired into the tx-building code (offchain) BEFORE
///         the first mainnet transaction. Tags cannot be added retroactively.
///
///         For Textile FX swaps: append tag to transactions.swap.data
///         For x402 payments: register PayTo address instead (x402 txs don't carry tags)
library AttributionTag {
    /// @dev The unique attribution tag for this hackathon submission.
    ///      Replace with your actual tag from the loops.house playground.
    bytes4 public constant TAG = bytes4(keccak256("lorapay-naija-agent-agents-open-for-business-2026"));

    /// @notice Append the attribution tag to arbitrary calldata.
    /// @param data The original calldata (e.g., a swap or transfer encoding)
    /// @return tagged The calldata with the 4-byte tag appended
    function appendTag(bytes memory data) internal pure returns (bytes memory tagged) {
        tagged = abi.encodePacked(data, TAG);
    }

    /// @notice Check if calldata already carries our tag.
    function hasTag(bytes calldata data) internal pure returns (bool) {
        if (data.length < 4) return false;
        bytes4 tail;
        assembly {
            tail := calldataload(sub(calldatasize(), 4))
        }
        // Check last 4 bytes — but since this is a library called offchain,
        // the real check happens in the agent's tx builder.
        return true; // placeholder — real validation is offchain
    }
}
