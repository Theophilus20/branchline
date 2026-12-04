import { vercelHandler } from "../server/vercel.mjs";
import { assistant } from "../worker/index.js";

export default vercelHandler(assistant, "assistant");
