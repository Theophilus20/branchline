import test from "node:test";
import assert from "node:assert/strict";
import { Address } from "@ton/core";
import {
  invoiceSpec,
  reference,
  sumPayments,
  fromLink,
} from "../src/invoices.js";
import { derivedSecret } from "../src/invoice-order.js";
import { ASSETS } from "../src/engine.js";
const invoice = invoiceSpec({
  id: crypto.randomUUID(),
  created: Date.now(),
  to: ASSETS.pool,
  label: "Invoice 77",
  asset: "USDT",
  amount: "25",
});
test("payment links round trip and reject invalid amounts, networks and assets", () => {
  assert.deepEqual(fromLink("#pay?" + new URLSearchParams(invoice)), invoice);
  for (const change of [
    { amount: "0" },
    { to: "abcd" },
    { asset: "btc" },
    { id: "-".repeat(36) },
  ])
    assert.throws(() => invoiceSpec({ ...invoice, ...change }));
});
test("payments count partial credits once and ignore other assets, recipients and pending events", async () => {
  const memo = await reference(invoice),
    tx = {
      amount: "3000000",
      comment: memo,
      recipient: { address: Address.parse(invoice.to).toRawString() },
      jetton: { address: Address.parse(ASSETS.usdt).toRawString() },
    },
    e = { event_id: "a", actions: [{ status: "ok", JettonTransfer: tx }] };
  assert.equal(
    sumPayments(invoice, memo, [
      e,
      e,
      { ...e, event_id: "pending", in_progress: true },
      {
        ...e,
        event_id: "wrong",
        actions: [
          {
            status: "ok",
            JettonTransfer: { ...tx, comment: "another invoice" },
          },
        ],
      },
    ]).total,
    "3000000",
  );
});
test("order proof is bound to invoice terms and quote ID", async () => {
  const ref = await reference(invoice),
    other = await reference({ ...invoice, amount: "26" }),
    seed = "0x" + "11".repeat(32);
  assert.notDeepEqual(
    derivedSecret(ref, "a", seed),
    derivedSecret(other, "a", seed),
  );
  assert.notDeepEqual(
    derivedSecret(ref, "a", seed),
    derivedSecret(ref, "b", seed),
  );
});

test("requester view recognizes legacy saved invoices and excludes other requests", async () => {
  const { isCreatedHere } = await import("../src/invoices.js");
  assert.equal(isCreatedHere(invoice, [{ ...invoice }]), true);
  assert.equal(isCreatedHere(invoice, []), false);
  assert.equal(isCreatedHere({ ...invoice, amount: "17" }, [invoice]), false);
});
