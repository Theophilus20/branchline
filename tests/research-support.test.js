import test from "node:test";
import assert from "node:assert/strict";
import { assistant } from "../worker/index.js";
import { poolFrom, sourceList } from "../src/research.js";
import { searchGuides } from "../src/handbook.js";
const token = "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs";
const pool = "EQCGScrZe1xbyWqWDvdI6mzP-GAcAWFv6ZXuaJOuSqemxku4";
const row = {
  attributes: { address: pool, name: "USD₮ / TON", reserve_in_usd: "0" },
  relationships: {
    base_token: { data: { id: "ton_" + token } },
    dex: { data: { id: "stonfi-v2" } },
  },
};
test("market identity, zero and unknown metrics are preserved", () => {
  const p = poolFrom(row);
  assert.equal(p.liquidity, "0");
  assert.equal(p.price, null);
  assert.equal(p.token, token);
  assert.equal(poolFrom({ attributes: { address: "bad" } }), null);
  assert.equal(sourceList({ ...p, exchange: "other" })[2].url, null);
});
test("handbook indexes operator workflows and seller tracking", () => {
  assert.ok(searchGuides("partial payment").some((g) => g.id === "requests"));
  assert.ok(
    searchGuides("treasury allocation").some((g) => g.id === "treasury"),
  );
});
const invoke = (origin, data) =>
  new Request("https://branchline.example/api/assistant", {
    method: "POST",
    headers: { Origin: origin },
    body: JSON.stringify(data),
  });
test("assistant enforces origin and truthfully reports a missing owner connection", async () => {
  assert.equal(
    (await assistant(invoke("https://other.example", {}), {})).status,
    403,
  );
  assert.equal(
    (await assistant(invoke("https://branchline.example", {}), {})).status,
    503,
  );
});
test("configured assistant uses selected model and streams through the response", async (t) => {
  let sent;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    sent = JSON.parse(opts.body);
    assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
    return new Response("data: [DONE]\n\n");
  });
  const response = await assistant(
    invoke("https://branchline.example", {
      task: "support",
      question: "How do I collect a partial payment?",
    }),
    { OPENROUTER_API_KEY: "fixture", OPENROUTER_MODEL: "owner/selection" },
  );
  assert.equal(sent.model, "owner/selection");
  assert.equal(sent.reasoning.effort, "low");
  assert.ok(sent.max_tokens >= 1800);
  assert.match(sent.messages[1].content, /Track partial payments/);
  assert.match(response.headers.get("content-type"), /event-stream/);
  assert.match(await response.text(), /DONE/);
});
test("holding concentration preserves exact integer arithmetic", async () => {
  const { holdingNotes } = await import("../src/research.js");
  const notes = holdingNotes([
    { facts: {} },
    { facts: { totalSupplyRaw: "1000000000000000000000" } },
    {},
    {
      facts: { sampleAccounts: 10, sampleBalanceRaw: "250000000000000000000" },
    },
  ]);
  assert.match(notes.join(" "), /25.00%/);
});

test("evidence coverage uses observed data and exclude inapplicable registries", async () => {
  const { evidenceSummary } = await import("../src/research.js");
  const checks = [
    { status: "Retrieved", facts: { liquidityUSD: "0", volume24hUSD: "12", buys24h: 0, sells24h: 0 } },
    { status: "Retrieved", facts: { contract: token, mintable: false, totalSupplyRaw: "1000" } },
    { status: "Outside STON.fi", url: null },
    { status: "Retrieved", facts: { sampleBalanceRaw: "420" } },
  ];
  const report = evidenceSummary(checks);
  assert.equal(report.verified, 3);
  assert.equal(report.dimensions.length, 3);
  assert.equal(Object.hasOwn(report, "grade"), false);
  assert.equal(report.concentration, 42);
  assert.equal(report.trades, 0);
  assert.equal(report.buyShare, null);
  assert.equal(report.turnover, null);
  checks[0] = { status: "Retrieved", facts: { liquidityUSD: null, buys24h: 4 } };
  assert.equal(evidenceSummary(checks).verified, 2);
  assert.equal(evidenceSummary(checks).trades, null);
  checks[3] = { status: "Checking" };
  assert.equal(evidenceSummary(checks).complete, false);
});

test("full source coverage preserves reported risk flags", async () => {
  const { evidenceSummary, holdingNotes } = await import("../src/research.js");
  const checks = [
    { status: "Retrieved", facts: { liquidityUSD: "0", volume24hUSD: "0", buys24h: 0, sells24h: 0 } },
    { status: "Retrieved", facts: { contract: token, verification: "blacklist", mintable: true, totalSupplyRaw: "100" } },
    { status: "Retrieved", url: "https://api.ston.fi", facts: { pool, deprecated: true } },
    { status: "Retrieved", facts: { sampleBalanceRaw: "80", sampleAccounts: 10 } },
  ];
  assert.equal(evidenceSummary(checks).verified, 4);
  assert.match(holdingNotes(checks).join(" "), /blacklist.*deprecated.*zero USD liquidity.*minted.*80.00%/s);
});
