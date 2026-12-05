/**
 * LoraPay Naija Agent — local entrypoint.
 * Routes live in app.ts; this file only runs the HTTP server locally.
 * On Vercel, /api/index.ts serves the same app as a serverless function.
 */

import "dotenv/config";
import { serve } from "@hono/node-server";
import { app } from "./app.js";

const port = parseInt(process.env.PORT ?? "3000", 10);

console.log(`LoraPay Naija Agent starting on port ${port}`);
console.log(`Network: Celo Mainnet`);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Server running at http://localhost:${info.port}`);
});
