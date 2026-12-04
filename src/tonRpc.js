// TON Center's unauthenticated API is limited to roughly one request per second.
// The STON.fi SDK asks for two jetton wallet addresses in parallel, so serialize
// only the read-only requests used to prepare the deposit message.
const READ_METHODS = new Set(["runGetMethod", "getAddressInformation"]);
let queue = Promise.resolve();
let nextRequestAt = 0;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function tonReadAdapter(config) {
  const job = queue.then(async () => {
    const body = JSON.parse(config.data);
    if (!READ_METHODS.has(body.method))
      throw Error("This connection only supports read-only TON checks.");
    for (let attempt = 0; attempt < 3; attempt++) {
      await delay(Math.max(0, nextRequestAt - Date.now()));
      nextRequestAt = Date.now() + 1200;
      const response = await fetch(config.url, {
        method: "POST",
        headers: config.headers?.toJSON?.() || config.headers,
        body: config.data,
        signal: AbortSignal.timeout(20000),
      });
      if (response.status === 429) {
        if (attempt < 2) {
          const retryAfter = Number(response.headers.get("retry-after"));
          nextRequestAt = Date.now() + Math.min(
            5000,
            Math.max(1500 * (attempt + 1), Number.isFinite(retryAfter) ? retryAfter * 1000 : 0),
          );
          continue;
        }
        throw Error("TON data is busy. Your swap is verified. Wait a minute, then retry Prepare deposit.");
      }
      if (!response.ok)
        throw Error("TON data is temporarily unavailable. Your swap is verified. Retry Prepare deposit later.");
      return {
        data: await response.json(),
        status: response.status,
        statusText: response.statusText,
        headers: Object.fromEntries(response.headers),
        config,
        request: null,
      };
    }
  });
  queue = job.catch(() => {});
  return job;
}
