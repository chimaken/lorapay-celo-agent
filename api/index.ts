import { handle } from "@hono/vercel";
import { app } from "../agent/src/app";

export default handle(app);
