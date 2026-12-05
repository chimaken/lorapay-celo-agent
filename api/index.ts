import { app } from "../agent/dist/app.js";

// Vercel Functions (Web fetch style): a named `fetch` export receives the
// Request and returns a Response. The Hono app implements exactly that.
export async function fetch(request: Request): Promise<Response> {
  return app.fetch(request);
}
