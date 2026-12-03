// Self-hosted runtime. The observer has no wallet signer and never receives HTLC preimages.
import http from "node:http";
import { Readable } from "node:stream";
import { support } from "../worker/support.js";
import { assistant } from "../worker/index.js";
import { readFile, mkdir } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { randomBytes, createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { compile, sourceFor, ASSETS, split } from "../src/engine.js";
import { simulate, omni, once } from "../src/protocol.js";
import { verifyCredit } from "../src/evidence.js";
import { configureNetwork } from "./transport.mjs";
import { Address } from "@ton/core";
const root = fileURLToPath(new URL("../dist/", import.meta.url)),
  datadir = process.env.BRANCHLINE_DATA || "./runtime";
await mkdir(datadir, { recursive: true });
configureNetwork();
const db = new DatabaseSync(resolve(datadir, "workflows.sqlite"));
db.exec(`PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, owner TEXT NOT NULL, created INTEGER NOT NULL, phase TEXT NOT NULL, source TEXT NOT NULL, quote TEXT NOT NULL, base TEXT, ton TEXT, evidence TEXT, next_check INTEGER DEFAULT 0);
 CREATE INDEX IF NOT EXISTS by_owner ON runs(owner,created);
 CREATE UNIQUE INDEX IF NOT EXISTS wallet_busy ON runs(base) WHERE phase='Observing';
 CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,run_id TEXT NOT NULL,at INTEGER NOT NULL, phase TEXT NOT NULL, message TEXT NOT NULL);`);
const stamp = (id, phase, msg) =>
  db
    .prepare("INSERT INTO events(run_id,at,phase,message) VALUES(?,?,?,?)")
    .run(id, Date.now(), phase, msg);
function transition(id, phase, message, evidence = null) {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      "UPDATE runs SET phase=?,evidence=COALESCE(?,evidence) WHERE id=?",
    ).run(phase, evidence && JSON.stringify(evidence), id);
    stamp(id, phase, message);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
const rate = new Map();
function allow(key) {
  const now = Date.now(),
    v = (rate.get(key) || []).filter((t) => t > now - 60000);
  if (v.length >= 45) return false;
  v.push(now);
  rate.set(key, v);
  return true;
}
const sha = (s) => createHash("sha256").update(s).digest("hex");
const json = (res, n, data) => {
  res.writeHead(n, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(data));
};
async function body(req) {
  let value = "";
  for await (const part of req) {
    value += part;
    if (value.length > 24576) throw Error("Request too large.");
  }
  return JSON.parse(value || "{}");
}
async function api(req, res, url) {
  const origin = req.headers.origin;
  if (
    req.method === "POST" &&
    (!origin ||
      new URL(origin).host !== req.headers.host ||
      !req.headers["content-type"]?.startsWith("application/json"))
  )
    return json(res, 403, { error: "Expected a same-origin JSON request." });
  let sid = req.headers.cookie?.match(
    /(?:^|; )branch_session=([a-f0-9]{64})(?:;|$)/,
  )?.[1];
  if (!sid) {
    sid = randomBytes(32).toString("hex");
    res.setHeader(
      "set-cookie",
      "branch_session=" +
        sid +
        "; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000" +
        (process.env.BRANCHLINE_HTTPS === "1" ? "; Secure" : ""),
    );
  }
  const owner = sha(sid);
  if (!allow(req.socket.remoteAddress))
    return json(res, 429, {
      error: "Request limit reached. Try again in a minute.",
    });
  if (req.method === "POST" && url.pathname === "/v1/programs/compile")
    return json(res, 200, compile((await body(req)).source));
  if (req.method === "POST" && url.pathname === "/v1/plans/simulate") {
    const { source, id } = await body(req);
    if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("Missing run identifier.");
    const old = db.prepare("SELECT * FROM runs WHERE id=?").get(id);
    if (old) {
      if (old.owner !== owner || old.source !== source)
        return json(res, 409, { error: "Run identifier conflict." });
      return json(res, 200, { sim: JSON.parse(old.quote) });
    }
    const plan = compile(source),
      sim = await simulate(plan);
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        "INSERT INTO runs(id,owner,created,phase,source,quote) VALUES(?,?,?,?,?,?)",
      ).run(id, owner, Date.now(), "Simulated", source, JSON.stringify(sim));
      stamp(
        id,
        "Simulated",
        "Compiled on the server and obtained live protocol estimates.",
      );
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    return json(res, 201, { sim });
  }
  const m = url.pathname.match(
    /^\/v1\/executions\/([a-f0-9-]{36})(?:\/(observe|events))?$/,
  );
  if (m) {
    const r = db
      .prepare("SELECT * FROM runs WHERE id=? AND owner=?")
      .get(m[1], owner);
    if (!r) return json(res, 404, { error: "Unknown run." });
    if (req.method === "GET" && m[2] === "events")
      return json(
        res,
        200,
        db
          .prepare(
            "SELECT at,phase,message FROM events WHERE run_id=? ORDER BY id",
          )
          .all(r.id),
      );
    if (req.method === "GET" && !m[2])
      return json(res, 200, {
        id: r.id,
        phase: r.phase,
        evidence: r.evidence && JSON.parse(r.evidence),
        created: r.created,
      });
    if (req.method === "POST" && m[2] === "observe") {
      const data = await body(req),
        sim = JSON.parse(r.quote);
      if (
        sim.quote.quoteId !== data.quoteId ||
        !/^0x[0-9a-f]{40}$/i.test(data.base)
      )
        throw Error("Order does not match the server plan.");
      const ton = Address.parse(data.ton).toString(),
        base = data.base.toLowerCase();
      if (r.phase !== "Simulated") {
        if (r.base !== base || r.ton !== ton)
          return json(res, 409, {
            error: "This run is bound to other wallets.",
          });
        return json(res, 200, { phase: r.phase });
      }
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          "UPDATE runs SET base=?,ton=?,phase='Observing' WHERE id=?",
        ).run(base, ton, r.id);
        stamp(
          r.id,
          "Observing",
          "Monitoring the original quote and independently checking its TON credit.",
        );
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return json(res, 202, { phase: "Observing" });
    }
  }
  json(res, 404, { error: "Unknown endpoint." });
}
let observing = false;
async function observe() {
  if (observing) return;
  observing = true;
  try {
    const runs = db
      .prepare(
        "SELECT * FROM runs WHERE phase='Observing' AND next_check<=? ORDER BY next_check LIMIT 6",
      )
      .all(Date.now());
    await Promise.all(
      runs.map(async (r) => {
        db.prepare("UPDATE runs SET next_check=? WHERE id=?").run(
          Date.now() + 30000,
          r.id,
        );
        try {
          const sim = JSON.parse(r.quote),
            order = await once(
              omni().orderTrack({
                quoteId: sim.quote.quoteId,
                traderAddress: { chain: { $case: "base", value: r.base } },
              }),
              (e) => e.$case === "order" && e.value,
              8000,
            );
          if (
            ["TRADE_STATUS_CANCELLED", "TRADE_STATUS_FAILED"].includes(
              order.status,
            )
          ) {
            transition(
              r.id,
              "Review settlement",
              "Omniston reported " + order.status,
            );
            return;
          }
          const ex = order.executions.find((x) => x.index === 0);
          if (
            order.status !== "TRADE_STATUS_FULLY_FILLED" ||
            !ex?.outputPositionCompletionTxHash
          )
            return;
          const evidence = await verifyCredit(
            ex.outputPositionCompletionTxHash,
            ASSETS.usdt,
            r.ton,
            sim.quote.outputUnits,
            ex.outputPositionAddress?.chain.value,
          );
          transition(
            r.id,
            "Swap verified",
            "Independently observed the destination jetton credit.",
            evidence,
          );
        } catch {
          /* A pending trace or provider outage is retried using the same quote ID. */
        }
      }),
    );
  } finally {
    observing = false;
  }
}
const timer = setInterval(observe, 10000);
timer.unref();
const types = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".json": "application/json",
  ".zip": "application/zip",
};
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "strict-origin-when-cross-origin");
    if (["/api/assistant", "/api/support"].includes(url.pathname)) {
      const handler = url.pathname === "/api/support" ? support : assistant;
      if (req.method !== "POST") return json(res, 405, { error: "Use POST." });
      const origin =
        process.env.BRANCHLINE_ORIGIN || "http://" + req.headers.host;
      if (req.headers.origin !== origin)
        return json(res, 403, { error: "Use the Branchline workspace." });
      const ctrl = new AbortController();
      res.on("close", () => ctrl.abort());
      const reply = await handler(
        new Request(new URL(url.pathname, origin), {
          method: "POST",
          headers: {
            Origin: origin,
            "cf-connecting-ip": req.socket.remoteAddress,
          },
          body: JSON.stringify(await body(req)),
          signal: ctrl.signal,
        }),
        process.env,
      );
      res.writeHead(reply.status, Object.fromEntries(reply.headers));
      return Readable.fromWeb(reply.body).pipe(res);
    }
    if (url.pathname.startsWith("/v1/")) return await api(req, res, url);
    if (!["GET", "HEAD"].includes(req.method))
      return json(res, 405, { error: "Method not allowed." });
    const f = resolve(
      root,
      "." +
        decodeURIComponent(
          [
            "/",
            "/docs",
            "/docs/",
            "/support",
            "/support/",
            "/research",
            "/research/",
            "/privacy",
            "/privacy/",
            "/terms",
            "/terms/",
          ].includes(url.pathname)
            ? "/index.html"
            : url.pathname,
        ),
    );
    if (!f.startsWith(resolve(root) + sep))
      return json(res, 404, { error: "Not found." });
    let data = await readFile(f);
    if (extname(f) === ".html")
      data = Buffer.from(
        data
          .toString()
          .replace(
            "<head>",
            '<head><meta name="branchline-runtime" content="server">',
          ),
      );
    const host = process.env.BRANCHLINE_ORIGIN;
    if (host && url.pathname === "/tonconnect-manifest.json")
      data = Buffer.from(
        JSON.stringify({
          url: host,
          name: "Branchline Studio",
          iconUrl: new URL("/icon.png", host).href,
        }),
      );
    res.writeHead(200, {
      "content-type": types[extname(f)] || "application/octet-stream",
    });
    res.end(req.method === "HEAD" ? undefined : data);
  } catch (e) {
    json(res, e.code === "ENOENT" ? 404 : 400, {
      error: e.code === "ENOENT" ? "Not found." : e.message,
    });
  }
});
server.listen(
  Number(process.env.PORT || 3000),
  process.env.HOST || "127.0.0.1",
  () =>
    console.log(
      "Branchline runtime listening on port " + server.address().port,
    ),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    clearInterval(timer);
    server.close(() => process.exit(0));
  });
