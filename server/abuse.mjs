import { createHash } from "node:crypto";

const increment = `
local allowed = 1
for index, key in ipairs(KEYS) do
  local count = redis.call("INCR", key)
  if count == 1 then redis.call("EXPIRE", key, tonumber(ARGV[1])) end
  if count > tonumber(ARGV[index + 1]) then allowed = 0 end
end
return allowed
`;

export function productionControls(kind, req, env) {
  return {
    requireTurnstile: kind === "support",
    async allow() {
      const ip = req.headers["x-vercel-forwarded-for"];
      const { ABUSE_REDIS_URL: url, ABUSE_REDIS_TOKEN: token } = env;
      if (typeof ip !== "string" || !ip || !url || !token || new URL(url).protocol !== "https:")
        throw Error("Request protection is unavailable.");
      const seconds = kind === "support" ? 600 : 60;
      const prefix = "branchline:" + kind + ":" + Math.floor(Date.now() / (seconds * 1000));
      const identity = createHash("sha256").update(ip).digest("hex");
      const limits = kind === "support" ? [5, 60] : [6, 120];
      const res = await fetch(url, {
        method: "POST",
        redirect: "error",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(["EVAL", increment, 2, prefix + ":" + identity, prefix + ":total", seconds * 2, ...limits]),
        signal: AbortSignal.timeout(3500),
      });
      if (!res.ok) throw Error("Request protection is unavailable.");
      const { result } = await res.json();
      if (result !== 0 && result !== 1) throw Error("Request protection is unavailable.");
      return result === 1;
    },
  };
}
