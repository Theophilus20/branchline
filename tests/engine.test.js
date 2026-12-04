import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  compile,
  defaults,
  sourceFor,
  checkQuote,
  split,
  units,
  display,
  withFundingAmount,
} from "../src/engine.js";
import { validatePayload } from "../src/payload.js";
const fixture = JSON.parse(
  fs.readFileSync(new URL("./fixtures/unsigned.json", import.meta.url)),
);
const wireQuote = fixture.quote;
const asset = (chain, kind, value) => ({
  chain: { $case: chain, value: { kind: { $case: kind, value } } },
});
const quote = {
  quoteId: wireQuote.quote_id,
  quoteTimestamp: Number(wireQuote.quote_timestamp),
  inputUnits: wireQuote.input_units,
  outputUnits: wireQuote.output_units,
  protocolFeeUnits: wireQuote.protocol_fee_units,
  inputAsset: asset("base", "erc20", wireQuote.input_asset.base.erc20),
  outputAsset: asset("ton", "jetton", wireQuote.output_asset.ton.jetton),
  settlementData: {
    $case: "order",
    value: {
      srcInitialResolverAddress: {
        chain: {
          $case: "base",
          value: wireQuote.order.src_initial_resolver_address.base,
        },
      },
      srcProtocolContractAddress: {
        chain: {
          $case: "base",
          value: wireQuote.order.src_protocol_contract_address.base,
        },
      },
      tradeStartDeadline: Number(wireQuote.order.trade_start_deadline),
      resolverSendsUnits: wireQuote.order.resolver_sends_units,
    },
  },
};
const plan = compile(sourceFor(defaults));
test("small funding amount keeps the fee ceiling within the deposit", () => {
  const small = withFundingAmount(defaults, "0.2");
  assert.equal(small.fee, "0.2");
  assert.equal(compile(sourceFor(small)).feeLimitUnits, "200000");
  assert.equal(withFundingAmount({ ...defaults, fee: "0.05" }, "0.2").fee, "0.05");
});
test("program round-trips and dependencies precede consumers", () => {
  assert.deepEqual(plan.program, defaults);
  const seen = new Set();
  for (const n of plan.nodes) {
    for (const d of n.depends) assert.ok(seen.has(d));
    seen.add(n.id);
  }
});
for (const [key, v] of [
  ["amount", "-2"],
  ["amount", "0"],
  ["amount", "1.0000001"],
  ["deadline", "0"],
  ["fee", "101"],
  ["liquidity", "100"],
  ["slippage", "9"],
  ["name", '"injected'],
])
  test("rejects invalid " + key + " " + v, () =>
    assert.throws(() => compile(sourceFor({ ...defaults, [key]: v }))),
  );
test("rejects unsupported pool and missing assertions", () => {
  assert.throws(() =>
    compile(sourceFor(defaults).replace("STON.TON_USDT", "unknown")),
  );
  assert.throws(() =>
    compile(sourceFor(defaults).replace("verify settlement;", "")),
  );
});
test("integer conservation with rounding", () => {
  for (let i = 1; i < 1000; i++) {
    const amount = BigInt(i) * 951717359691693677n;
    const a = split(amount, (i * 99) % 10000);
    assert.equal(BigInt(a.reserve) + BigInt(a.liquidity), amount);
  }
  assert.equal(units("0.000001"), 1n);
  assert.equal(display("1000000500"), "1,000.0005");
});
test("rejects expired, over-budget and wrong-chain quotes", () => {
  const now = quote.quoteTimestamp * 1000;
  assert.equal(checkQuote(quote, plan, now), quote);
  assert.throws(() => checkQuote(quote, plan, now + 600000));
  assert.throws(() =>
    checkQuote({ ...quote, protocolFeeUnits: "5000000" }, plan, now),
  );
  assert.throws(() =>
    checkQuote({ ...quote, inputAsset: quote.outputAsset }, plan, now),
  );
});
const wire = fixture.buildResponse.result;
const payload = {
  typedData: wire.typed_data,
  orderExtension: Buffer.from(wire.order_extension, "base64"),
  serializedOrderDetails: Buffer.from(wire.serialized_order_details, "base64"),
};
const req = fixture.request.params,
  hash = Buffer.from(req.htlc_secrets.provided.hashes[0], "base64");
const validate = (p = payload, to = req.trader_dst_address.ton) =>
  validatePayload(p, quote, req.owner_src_address.base, to, hash);
test("validates a real unsigned EIP-712 order and destination commitment", () =>
  assert.equal(validate().primaryType, "Order"));
test("rejects substituted recipient or mutated signed extension", () => {
  assert.throws(() =>
    validate(payload, "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c"),
  );
  const b = Buffer.from(payload.orderExtension);
  b[35] ^= 1;
  assert.throws(() => validate({ ...payload, orderExtension: b }));
});
test("rejects changed maker, spend or verifying contract", () => {
  for (const key of ["maker", "makingAmount", "verifyingContract"]) {
    const t = JSON.parse(payload.typedData);
    (key === "verifyingContract" ? t.domain : t.message)[key] = "0";
    assert.throws(() => validate({ ...payload, typedData: JSON.stringify(t) }));
  }
});
