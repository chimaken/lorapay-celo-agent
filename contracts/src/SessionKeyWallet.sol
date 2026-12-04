// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title SessionKeyWallet — Altana-compatible agentic wallet for LoraPay Naija Agent
/// @notice Non-custodial smart wallet where the owner grants session keys with
///         onchain spend caps, contract allowlists, and expiry — revocable in one tx.
///         Built for the Agents Open for Business hackathon (Altana track).
contract SessionKeyWallet {
    // ─── Types ───────────────────────────────────────────────────────────

    struct SessionKey {
        address key;           // the agent's ephemeral signing key
        uint256 spendCap;      // max total wei this key can spend
        uint256 spent;         // running total already spent
        uint64  expiry;        // unix timestamp after which the key is dead
        bool    active;        // false once revoked
        mapping(address => bool) allowedContracts; // allowlist
    }

    // ─── State ───────────────────────────────────────────────────────────

    address public owner;
    mapping(bytes32 => SessionKey) public sessions; // keccak(key) → session
    bytes32[] public sessionIds;

    // ─── Events ──────────────────────────────────────────────────────────

    event SessionCreated(bytes32 indexed sessionId, address indexed key, uint256 cap, uint64 expiry);
    event SessionRevoked(bytes32 indexed sessionId);
    event Spent(bytes32 indexed sessionId, address indexed to, uint256 amount);
    event AllowlistUpdated(bytes32 indexed sessionId, address indexed contractAddr, bool allowed);

    // ─── Errors ──────────────────────────────────────────────────────────

    error NotOwner();
    error NotSessionKey();
    error SessionExpired();
    error SessionInactive();
    error CapExceeded();
    error ContractNotAllowed();
    error ZeroAddress();

    // ─── Modifiers ───────────────────────────────────────────────────────

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyActiveSession(bytes32 sessionId) {
        SessionKey storage s = sessions[sessionId];
        if (!s.active) revert SessionInactive();
        if (block.timestamp > s.expiry) revert SessionExpired();
        if (msg.sender != s.key) revert NotSessionKey();
        _;
    }

    // ─── Constructor ─────────────────────────────────────────────────────

    constructor() {
        owner = msg.sender;
    }

    // ─── Owner: session lifecycle ────────────────────────────────────────

    /// @notice Grant a new session key with cap, allowlist, and expiry.
    /// @param key         The agent's ephemeral address
    /// @param spendCap    Max wei this key may spend in total
    /// @param expiry      Unix timestamp when the key dies
    /// @param allowlist   Contracts this key is permitted to call
    function createSession(
        address key,
        uint256 spendCap,
        uint64 expiry,
        address[] calldata allowlist
    ) external onlyOwner returns (bytes32 sessionId) {
        if (key == address(0)) revert ZeroAddress();
        sessionId = keccak256(abi.encodePacked(key, block.timestamp, block.number));

        SessionKey storage s = sessions[sessionId];
        s.key = key;
        s.spendCap = spendCap;
        s.spent = 0;
        s.expiry = expiry;
        s.active = true;

        for (uint256 i = 0; i < allowlist.length; i++) {
            s.allowedContracts[allowlist[i]] = true;
        }

        sessionIds.push(sessionId);
        emit SessionCreated(sessionId, key, spendCap, expiry);
    }

    /// @notice Revoke a session key in a single transaction.
    function revokeSession(bytes32 sessionId) external onlyOwner {
        sessions[sessionId].active = false;
        emit SessionRevoked(sessionId);
    }

    /// @notice Update the allowlist for an existing session.
    function updateAllowlist(
        bytes32 sessionId,
        address contractAddr,
        bool allowed
    ) external onlyOwner {
        sessions[sessionId].allowedContracts[contractAddr] = allowed;
        emit AllowlistUpdated(sessionId, contractAddr, allowed);
    }

    // ─── Session key: execute calls ──────────────────────────────────────

    /// @notice Execute a call from a session key, enforcing cap + allowlist.
    /// @param sessionId  The session this key belongs to
    /// @param to         Target contract (must be in allowlist)
    /// @param value      Wei to send
    /// @param data       Calldata to forward
    function execute(
        bytes32 sessionId,
        address to,
        uint256 value,
        bytes calldata data
    ) external onlyActiveSession(sessionId) returns (bytes memory result) {
        SessionKey storage s = sessions[sessionId];

        // Enforce allowlist
        if (!s.allowedContracts[to]) revert ContractNotAllowed();

        // Enforce spend cap
        uint256 newSpent = s.spent + value;
        if (newSpent > s.spendCap) revert CapExceeded();
        s.spent = newSpent;

        // Forward the call
        bool success;
        (success, result) = to.call{value: value}(data);
        require(success, "SessionKeyWallet: call failed");

        emit Spent(sessionId, to, value);
    }

    // ─── View helpers ────────────────────────────────────────────────────

    function getSession(bytes32 sessionId) external view returns (
        address key, uint256 spendCap, uint256 spent, uint64 expiry, bool active
    ) {
        SessionKey storage s = sessions[sessionId];
        return (s.key, s.spendCap, s.spent, s.expiry, s.active);
    }

    function isAllowed(bytes32 sessionId, address contractAddr) external view returns (bool) {
        return sessions[sessionId].allowedContracts[contractAddr];
    }

    function sessionCount() external view returns (uint256) {
        return sessionIds.length;
    }

    // ─── Receive ETH / native token ──────────────────────────────────────

    receive() external payable {}
}
