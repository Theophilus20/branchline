import { deploymentOrigin } from "../server/vercel.mjs";

export default function manifest(req, res) {
  const origin = deploymentOrigin(req);
  res.setHeader("Cache-Control", "no-cache");
  res.json({ url: origin, name: "Branchline", iconUrl: origin + "/icon.png" });
}
