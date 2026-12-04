import { vercelHandler } from "../server/vercel.mjs";
import { support } from "../worker/support.js";

export default vercelHandler(support, "support");
