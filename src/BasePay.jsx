/** @jsxRuntime classic */
/** @jsx branchlineElement */
import { h as branchlineElement } from "./localElement.js";
import React, { useEffect, useState } from "react";
import { get, put, exclusive, saveEvent } from "./store.js";
import { units, display } from "./engine.js";
import { reference, invoiceUrl, reconcile } from "./invoices.js";
import { quote } from "./protocol.js";
const key = (id) => "base-order:" + id;
export default function BasePay({ v, onVerified }) {
  const [r, R] = useState(null),
    [busy, B] = useState(false),
    [err, E] = useState(""),
    [link, L] = useState("");
  async function reload() {
    const id = await get("draft", key(v.id));
    const data = id && (await get("runs", id));
    R(data || null);
    return data;
  }
  useEffect(() => {
    reload();
  }, [v.id]);
  async function action(f) {
    B(true);
    E("");
    try {
      await exclusive(async () => {
        const fresh = await reload();
        await f(fresh, await import("./wallet.js"));
      });
    } catch (e) {
      E(e.message);
    } finally {
      await reload();
      B(false);
    }
  }
  async function pricing(current) {
    if (
      current &&
      ![
        "Quoted",
        "Ready to sign",
        "Allowance needed",
        "Allowance pending",
      ].includes(current.phase)
    )
      throw Error("Reconcile the existing order first.");
    const direct = await reconcile(v);
    if (BigInt(direct.total) > 0n)
      throw Error(
        "This invoice already has a TON payment. Complete any remainder on TON.",
      );
    const outputUnits = String(units(v.amount)),
      feeLimitUnits = String(units(v.amount) / 100n + 1n),
      q = await quote({ outputUnits, feeLimitUnits });
    const now = Date.now(),
      draft = await saveEvent(
        {
          id: current?.id || crypto.randomUUID(),
          kind: "invoice",
          created: now,
          events: current?.events || [],
          deadline: now + 1200000,
          ton: v.to,
          invoiceRef: await reference(v),
          sim: { quote: q },
          plan: { inputUnits: q.inputUnits, feeLimitUnits, liquidityBps: 0 },
        },
        "Quoted",
        "Exact-output Omniston invoice quote received.",
      );
    await put("draft", key(v.id), draft.id);
  }
  const step = (phases, name, f) =>
    phases.includes(r?.phase) && (
      <button
        disabled={busy}
        className="btn"
        onClick={() =>
          action(async (fresh, w) => {
            if (fresh.phase !== r.phase)
              throw Error("Order state changed. Review it again.");
            await f(fresh, w);
          })
        }
      >
        {name}
      </button>
    );
  async function share(fresh) {
    const s = await get("secrets", fresh.id),
      p = { quoteId: fresh.quoteId, base: fresh.base, seed: s.seed };
    await put("draft", "proof:" + v.id, p);
    L(invoiceUrl(v) + "&" + new URLSearchParams(p));
    await onVerified();
  }
  useEffect(() => {
    if (r?.phase !== "Settling" || busy) return;
    const t = setTimeout(() => action((f, w) => w.track(f)), 15000);
    return () => clearTimeout(t);
  }, [r, busy]);
  return (
    <div className="basepay">
      <h3>Pay from Base</h3>
      <p>
        Use USDC in a Base wallet. Omniston delivers the invoiced USD₮ to the
        seller on TON. Keep checkout open during settlement.
      </p>
      {r && (
        <>
          <strong>
            {display(r.plan.inputUnits)} USDC → {v.amount} USD₮
          </strong>
          <p>
            {r.phase} · {r.sim.quote.resolverName} · protocol fee{" "}
            {display(r.sim.quote.protocolFeeUnits)} USD₮
          </p>
        </>
      )}
      <div className="actions">
        {(!r ||
          [
            "Quoted",
            "Ready to sign",
            "Allowance needed",
            "Allowance pending",
          ].includes(r.phase)) && (
          <button
            disabled={busy}
            className="btn"
            onClick={() => action(pricing)}
          >
            {r ? "Refresh price" : "Get exact price"}
          </button>
        )}
        {step(
          ["Quoted", "Allowance pending"],
          "Check Base wallet",
          async (f, w) => w.prepare({ ...f, base: await w.connectBase() }),
        )}
        {step(["Allowance needed"], "Approve exact USDC limit", (f, w) =>
          w.approve(f),
        )}
        {step(["Ready to sign"], "Sign payment order", async (f, w) => {
          if (
            (await get("draft", "pending:" + v.id)) ||
            BigInt((await reconcile(v)).total) > 0n
          )
            throw Error("A TON payment has been detected.");
          await w.sign(f);
        })}
        {step(["Registering order"], "Register existing order", (f, w) =>
          w.register(f),
        )}
        {step(
          ["Settling", "Registering order", "Review settlement"],
          "Check order",
          (f, w) => w.track(f),
        )}
        {step(["Paid"], "Get receipt link", share)}
      </div>
      {link && (
        <label>
          Send this verified order receipt to the seller
          <input readOnly value={link} onFocus={(e) => e.target.select()} />
        </label>
      )}
      {busy && <p role="status">Contacting wallet or protocol…</p>}
      {err && <p className="error">{err}</p>}
    </div>
  );
}
