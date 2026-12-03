import { sourceFor } from "./engine.js";
import { simulate } from "./protocol.js";
export const hostedRuntime = () =>
  document.querySelector('meta[name="branchline-runtime"]')?.content ===
  "server";
async function api(path, data) {
  const result = await fetch("/v1/" + path, {
    method: data ? "POST" : "GET",
    headers: data ? { "content-type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(40000),
  });
  const body = await result.json();
  if (!result.ok) throw Error(body.error || "Runtime rejected this request.");
  return body;
}
export async function priceRun(plan, id) {
  if (!hostedRuntime()) return simulate(plan);
  return (await api("plans/simulate", { source: sourceFor(plan.program), id }))
    .sim;
}
export async function watchRun(r) {
  if (hostedRuntime())
    await api("executions/" + (r.serverId || r.id) + "/observe", {
      base: r.base,
      ton: r.ton,
      quoteId: r.quoteId,
    });
}
