import { Readable } from "node:stream";

export function deploymentOrigin(req) {
  return process.env.BRANCHLINE_ORIGIN ||
    new URL("https://" + (req.headers.host || process.env.VERCEL_URL)).origin;
}

export function vercelHandler(handler) {
  return async (req, res) => {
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
      body: req.method === "POST"
        ? typeof req.body === "string" ? req.body : JSON.stringify(req.body)
        : undefined,
      signal: controller.signal,
    });
    const response = await handler(request, process.env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(res);
    else res.end();
  };
}
