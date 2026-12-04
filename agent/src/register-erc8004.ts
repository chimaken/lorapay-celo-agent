/**
 * ERC-8004 Agent Identity Registration Script
 *
 * Registers the agent's identity on Celo mainnet via the ERC-8004 Identity Registry.
 * This MUST be done before the hackathon deadline (Dec 7, 09:00 GMT).
 *
 * Usage:
 *   npx tsx src/register-erc8004.ts
 *
 * Environment:
 *   AGENT_PRIVATE_KEY — hex private key for the agent wallet
 *   CELO_RPC_URL     — Celo mainnet RPC (default: https://forno.celo.org)
 *   AGENT_METADATA_URI — URL to the hosted agent metadata JSON
 *                       (default: https://raw.githubusercontent.com/YOUR_GITHUB/lorapay-celo-agent/main/agent-metadata.json)
 */

import "dotenv/config";
import {
  createWalletClient,
  createPublicClient,
  http,
  parseEventLogs,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";

// ─── ERC-8004 Identity Registry on Celo Mainnet ───────────────────────
const IDENTITY_REGISTRY = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432" as const;

// Minimal ABI for ERC-8004 registration
const ERC8004_ABI = [
  {
    type: "function",
    name: "register",
    stateMutability: "nonpayable",
    inputs: [{ name: "agentURI", type: "string" }],
    outputs: [{ name: "agentId", type: "uint256" }],
  },
  {
    type: "event",
    name: "Registered",
    inputs: [
      { name: "agentId", type: "uint256", indexed: true },
      { name: "agentURI", type: "string" },
      { name: "owner", type: "address", indexed: true },
    ],
  },
  {
    type: "function",
    name: "setAgentURI",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "uint256" },
      { name: "agentURI", type: "string" },
    ],
    outputs: [],
  },
] as const;

async function main() {
  const privateKey = process.env.AGENT_PRIVATE_KEY as Hex;
  if (!privateKey) {
    console.error("ERROR: AGENT_PRIVATE_KEY not set in .env");
    process.exit(1);
  }

  const rpcUrl = process.env.CELO_RPC_URL ?? "https://forno.celo.org";
  const metadataUri =
    process.env.AGENT_METADATA_URI ??
    "https://raw.githubusercontent.com/YOUR_GITHUB/lorapay-celo-agent/main/agent-metadata.json";

  const account = privateKeyToAccount(privateKey);

  console.log("=== ERC-8004 Agent Registration ===");
  console.log(`Agent wallet: ${account.address}`);
  console.log(`Network: Celo Mainnet`);
  console.log(`RPC: ${rpcUrl}`);
  console.log(`Registry: ${IDENTITY_REGISTRY}`);
  console.log(`Metadata URI: ${metadataUri}`);
  console.log("");

  const walletClient = createWalletClient({
    account,
    chain: celo,
    transport: http(rpcUrl),
  });

  const publicClient = createPublicClient({
    chain: celo,
    transport: http(rpcUrl),
  });

  // Check CELO balance for gas
  const balance = await publicClient.getBalance({ address: account.address });
  console.log(`CELO balance: ${Number(balance) / 1e18} CELO`);

  if (balance === 0n) {
    console.error("ERROR: No CELO for gas. Claim faucet with code PM2M4C first.");
    console.error("Faucet: use the hackathon faucet codes on loops.house");
    process.exit(1);
  }

  // Simulate first to catch errors before spending gas
  console.log("Simulating register() call...");
  try {
    const { request } = await publicClient.simulateContract({
      account,
      address: IDENTITY_REGISTRY,
      abi: ERC8004_ABI,
      functionName: "register",
      args: [metadataUri],
    });

    console.log("Simulation successful. Sending transaction...");

    const hash = await walletClient.writeContract(request);

    console.log(`Transaction sent: ${hash}`);
    console.log(`Explorer: https://celoscan.io/tx/${hash}`);
    console.log("");
    console.log("Waiting for confirmation...");

    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    console.log(`Confirmed in block ${receipt.blockNumber}`);
    console.log(`Gas used: ${receipt.gasUsed}`);

    // Extract agent ID from the Registered event
    const registeredEvents = parseEventLogs({
      abi: ERC8004_ABI,
      eventName: "Registered",
      logs: receipt.logs,
    });

    if (registeredEvents.length > 0) {
      const agentId = registeredEvents[0].args.agentId;
      console.log("");
      console.log("SUCCESS: Agent registered on ERC-8004!");
      console.log(`Agent ID: ${agentId}`);
      console.log(`Owner: ${registeredEvents[0].args.owner}`);
      console.log(`Verify at: https://8004scan.io/agent/${account.address}`);
      console.log("");
      console.log("NEXT STEPS:");
      console.log("1. Update agent-metadata.json with the agentId above");
      console.log("2. Call setAgentURI() to point to the updated metadata");
      console.log("3. Add this wallet address to your loops.house submission");
    } else {
      console.log("");
      console.log("Transaction confirmed but no Registered event found.");
      console.log("Check the explorer link above for details.");
    }
  } catch (err) {
    console.error("Registration failed:", err);
    console.error("");
    console.error("Common issues:");
    console.error("  - Insufficient CELO for gas (need ~0.01 CELO)");
    console.error("  - Already registered (each address can only register once)");
    console.error("  - Wrong RPC endpoint");
    process.exit(1);
  }
}

main();
