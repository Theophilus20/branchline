import { Readable } from "node:stream";
import { productionControls } from "./abuse.mjs";

export function deploymentOrigin(req) {
  const host = req.headers.host || process.env.VERCEL_URL;
  if (host === "branchline.online" || host === "www.branchline.online")
    return "https://www.branchline.online";
  return process.env.BRANCHLINE_ORIGIN || new URL("https://" + host).origin;
}

export function vercelHandler(handler, kind) {
  return async (req, res) => {
    const noStore = { "Cache-Control": "no-store", "Content-Type": "application/json" };
    const fail = (status, error) => {
      res.writeHead(status, noStore);
      res.end(JSON.stringify({ error }));
    };
    const body = req.method === "POST"
      ? typeof req.body === "string" ? req.body : JSON.stringify(req.body)
      : undefined;
    if (Number(req.headers["content-length"]) > 24000 ||
        (body && Buffer.byteLength(body) > (kind === "support" ? 12000 : 20000)))
      return fail(413, "Request too large.");
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    const headers = new Headers();
    if (req.headers.origin) headers.set("origin", req.headers.origin);
    if (req.headers["x-vercel-forwarded-for"])
      headers.set("cf-connecting-ip", req.headers["x-vercel-forwarded-for"]);
    // API origin checks must use the hostname that received the request.
    // BRANCHLINE_ORIGIN is for canonical wallet metadata, not a browser's current host.
    const requestOrigin = new URL("https://" + (req.headers.host || process.env.VERCEL_URL)).origin;
    const request = new Request(new URL(req.url, requestOrigin), {
      method: req.method,
      headers,
      body,
      signal: controller.signal,
    });
    const isPublic = ["production", "preview"].includes(process.env.VERCEL_ENV) ||
      ["branchline.online", "www.branchline.online"].includes(req.headers.host);
    const controls = isPublic ? productionControls(kind, req, process.env) : {};
    const response = kind === "support"
      ? await handler(request, process.env, fetch, controls)
      : await handler(request, process.env, controls);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(res);
    else res.end();
  };
}
