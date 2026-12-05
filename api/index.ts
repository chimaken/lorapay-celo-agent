import { handle } from "@hono/vercel";
import { app } from "../agent/dist/app.js";

export default handle(app);
