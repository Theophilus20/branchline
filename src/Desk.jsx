/** @jsxRuntime classic */
/** @jsx branchlineElement */
import { h as branchlineElement } from "./localElement.js";
import TreasuryWorkspace from "./TreasuryWorkspace.jsx";
import { SiteFooter } from "./Resources.jsx";
import BasePay from "./BasePay.jsx";
import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRightLeft,
  Wallet,
  Layers3,
  GitBranch,
  Receipt,
  Plus,
  Copy,
  RefreshCw,
  Download,
  ExternalLink,
  ScanLine,
} from "lucide-react";
import { Docs, Help } from "./Library.jsx";
import Legal from "./Legal.jsx";
import Research from "./Research.jsx";
import MotionArt from "./MotionArt.jsx";
import Settings from "./Settings.jsx";
import { translate, usePrefs } from "./preferences.js";

import { ASSETS, units, display } from "./engine.js";
import {
  invoiceSpec,
  invoiceUrl,
  managementUrl,
  isCreatedHere,
  fromLink,
  reconcile,
  payInvoice,
  reference,
} from "./invoices.js";
import { exclusive, get, put } from "./store.js";
import { provision } from "./protocol.js";
import "./desk.css";
import "./workspaces.css";
const wallet = () => import("./wallet.js");
function save(name, data) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const tabs = [
  ["Payments", Receipt],
  ["Swap", ArrowRightLeft],
  ["Liquidity", Layers3],
  ["Portfolio", Wallet],
  ["Treasury", GitBranch],
  ["Research", ScanLine],
];
function Swap() {
  usePrefs();
  const ref = useRef(null),
    [error, E] = useState(""),
    [retry, R] = useState(0);
  useEffect(() => {
    let gone = false,
      w;
    (async () => {
      const [{ default: loader }, api] = await Promise.all([
        import("@ston-fi/omniston-widget-loader"),
        wallet(),
      ]);
      const [Widget, t] = await Promise.all([loader.load(), api.ton()]);
      if (gone) return;
      w = new Widget({
        tonconnect: { type: "integrated", instance: t },
        widget: { defaultBidAsset: ASSETS.ton, defaultAskAsset: ASSETS.usdt },
      });
      w.mount(ref.current);
    })().catch((e) => {
      if (!gone) E(e.message);
    });
    return () => {
      gone = true;
      w?.unmount();
    };
  }, [retry]);
  return (
    <section className="panel deskpanel swapCard">
      <h2>Swap on TON</h2>
      <p>
        Choose your assets and review live Omniston routes in the official
        STON.fi swap widget.
      </p>
      {error && (
        <p className="error">
          {error}{" "}
          <button
            onClick={() => {
              E("");
              R(retry + 1);
            }}
          >
            Retry
          </button>
        </p>
      )}
      <div
        ref={ref}
        className={"swapembed " + document.documentElement.dataset.theme}
      />
    </section>
  );
}
function Checkout({ v, back }) {
  const [state, S] = useState(null),
    [err, E] = useState(""),
    [busy, B] = useState(false),
    [pending, P] = useState(false),
    [msg, M] = useState("");
  const alive = useRef(true);
  const [owner, Owner] = useState(null);
  useEffect(() => {
    let active = true;
    get("draft", "invoice-list")
      .then((rows) => {
        if (active) Owner(isCreatedHere(v, rows));
      })
      .catch(() => {
        if (active) Owner(false);
      });
    return () => {
      active = false;
    };
  }, [v.id]);
  const scan = async () => {
    const data = await reconcile(v);
    const params = new URLSearchParams(location.hash.split("?")[1]);
    const proof = params.has("seed")
      ? Object.fromEntries(params)
      : await get("draft", "proof:" + v.id);
    if (proof) {
      const observed = await (
        await import("./invoice-order.js")
      ).inspectProof(v, proof);
      data.total = String(BigInt(data.total) + BigInt(observed.units));
      data.credits.push({
        event: observed.trace,
        amount: observed.units,
        quoteId: proof.quoteId,
      });
      await put("draft", "proof:" + v.id, {
        seed: proof.seed,
        base: proof.base,
        quoteId: proof.quoteId,
      });
    }
    if (alive.current) S(data);
    return data;
  };
  useEffect(() => {
    alive.current = true;
    get("draft", "pending:" + v.id).then((val) => P(!!val));
    const check = () =>
      scan().catch((e) => {
        if (alive.current) E(e.message);
      });
    check();
    const t = setInterval(check, 30000);
    return () => {
      alive.current = false;
      clearInterval(t);
    };
  }, [v.id]);
  const target = units(v.amount, v.asset === "TON" ? 9 : 6),
    paid = !!state && BigInt(state.total) >= target;
  async function act(fn) {
    B(true);
    E("");
    try {
      await fn();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="panel deskpanel checkout">
      <button className="text-btn" onClick={back}>
        All payments
      </button>
      <div className="overline">
        {owner ? "YOUR PAYMENT REQUEST" : "PAYMENT REQUEST"}
      </div>
      <h2>{v.label}</h2>
      <strong className="bigamount">
        {v.amount} {v.asset}
      </strong>
      <p>
        {owner
          ? "Share the customer link to collect this payment."
          : "Pay the requester on TON mainnet."}
      </p>
      <code>{v.to}</code>
      <div className="receipt-state">
        {paid
          ? "Paid · confirmed on TON"
          : state
            ? BigInt(state.total) > 0n
              ? "Partially paid"
              : "Awaiting payment"
            : "Checking TON history…"}
      </div>
      {state && (
        <p>
          Received {display(state.total, v.asset === "TON" ? 9 : 6)} {v.asset}
        </p>
      )}
      <div className="actions">
        {owner === false && !paid && !pending && (
          <button
            className="btn primary"
            disabled={busy || !state}
            onClick={() =>
              act(async () => {
                await exclusive(async () => {
                  const baseId = await get("draft", "base-order:" + v.id),
                    baseRun = baseId && (await get("runs", baseId));
                  if (
                    baseRun &&
                    [
                      "Registering order",
                      "Settling",
                      "Review settlement",
                      "Paid",
                    ].includes(baseRun.phase)
                  )
                    throw Error(
                      "Check the existing Base payment or its receipt before paying again.",
                    );
                  if (await get("draft", "pending:" + v.id))
                    throw Error("A payment request is already pending.");
                  try {
                    const sent = await payInvoice(v, async () => {
                      await put("draft", "pending:" + v.id, true);
                      P(true);
                    });
                    M(
                      sent
                        ? "Submitted. Checking for settlement."
                        : "Connect a TON wallet, then select Pay again.",
                    );
                  } catch (e) {
                    if (/reject|declin/i.test(e.message)) {
                      await put("draft", "pending:" + v.id, false);
                      P(false);
                    }
                    throw e;
                  }
                });
              })
            }
          >
            Pay with TON wallet
          </button>
        )}
        <button className="btn" disabled={busy} onClick={() => act(scan)}>
          <RefreshCw />
          Check payment
        </button>
        <button
          className={owner ? "btn primary" : "btn"}
          onClick={() =>
            act(async () => {
              await navigator.clipboard.writeText(invoiceUrl(v));
              M("Payment link copied.");
            })
          }
        >
          <Copy />
          {owner ? "Copy customer link" : "Copy link"}
        </button>
        {state && state.credits.length > 0 && (
          <button
            className="btn"
            onClick={async () =>
              save("branchline-receipt.json", {
                invoice: v,
                reference: await reference(v),
                status: paid ? "paid" : "partial",
                observed: state,
              })
            }
          >
            <Download />
            Receipt
          </button>
        )}
      </div>
      {owner === false &&
        v.asset === "USDT" &&
        (!paid || !!state?.credits.find((c) => c.quoteId)) && (
          <BasePay v={v} onVerified={scan} />
        )}
      {owner === false && pending && !paid && (
        <details>
          <summary>Wallet submission pending</summary>
          <p>
            Check your wallet activity. A second transfer can pay the invoice
            twice.
          </p>
          <button
            className="btn"
            onClick={() =>
              act(async () => {
                await scan();
                await put("draft", "pending:" + v.id, false);
                P(false);
              })
            }
          >
            I checked my wallet · allow another payment
          </button>
        </details>
      )}
      {owner === false && v.asset === "USDT" && !paid && (
        <p>
          USD₮ transfers attach 0.08 TON for message processing. Your wallet
          shows the final request.
        </p>
      )}
      {msg && <p role="status">{msg}</p>}
      {err && <p className="error">{err}</p>}
    </section>
  );
}
function Payments() {
  const [rows, R] = useState([]),
    [label, L] = useState(""),
    [amount, A] = useState(""),
    [asset, T] = useState("USDT"),
    [to, W] = useState(""),
    [err, E] = useState("");
  useEffect(() => {
    get("draft", "invoice-list").then((r) => R(r || []));
  }, []);
  return (
    <div className="deskcols">
      <form
        className="panel deskpanel"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const v = invoiceSpec({
              label,
              amount,
              asset,
              to,
              created: Date.now(),
              id: crypto.randomUUID(),
            });
            await exclusive(async () => {
              const list = [v, ...((await get("draft", "invoice-list")) || [])];
              await put("draft", "invoice-list", list);
              R(list);
            });
            location.hash = new URL(managementUrl(v)).hash;
          } catch (x) {
            E(x.message);
          }
        }}
      >
        <h2>Create a payment link</h2>
        <p>
          Give your customer an amount, a destination, and a verifiable payment
          reference.
        </p>
        <label>
          Payment for
          <input
            required
            maxLength={80}
            placeholder="e.g. Design retainer"
            value={label}
            onChange={(e) => L(e.target.value)}
          />
        </label>
        <div className="form-pair">
          <label>
            Amount
            <input
              required
              placeholder="0.00"
              inputMode="decimal"
              value={amount}
              onChange={(e) => A(e.target.value)}
            />
          </label>
          <label>
            Receive in
            <select value={asset} onChange={(e) => T(e.target.value)}>
              <option>USDT</option>
              <option>TON</option>
            </select>
          </label>
        </div>
        <label>
          Receiving TON address
          <input
            required
            placeholder="EQ… or UQ…"
            value={to}
            onChange={(e) => W(e.target.value.trim())}
          />
        </label>
        <button className="btn primary">
          <Plus />
          Create link
        </button>
        {err && <p className="error">{err}</p>}
      </form>
      <section className="panel deskpanel">
        <h2>Your payment links</h2>
        <p>Open a request to check its on-chain receipts.</p>
        {rows.length ? (
          rows.map((v) => (
            <a className="deskrow" key={v.id} href={managementUrl(v)}>
              <span>{v.label}</span>
              <b>
                {v.amount} {v.asset}
              </b>
            </a>
          ))
        ) : (
          <div className="deskempty">
            <div className="paperstack" aria-hidden="true">
              <i />
              <i />
              <i>
                <Receipt />
              </i>
            </div>
            <strong>No payment requests yet</strong>
            <span>Your first link will appear here.</span>
          </div>
        )}
      </section>
    </div>
  );
}
function Liquidity() {
  const [pool, Q] = useState(null),
    [amount, A] = useState("10"),
    [err, E] = useState(""),
    [sim, S] = useState(null),
    [busy, B] = useState(false),
    [r, R] = useState(null);
  const refresh = async () => {
    const x = await fetch("https://api.ston.fi/v1/pools/" + ASSETS.pool);
    if (!x.ok) throw Error("Pool data unavailable.");
    Q((await x.json()).pool);
  };
  useEffect(() => {
    refresh().catch((e) => E(e.message));
    get("draft", "lp-active").then(async (id) => {
      if (id) R(await get("runs", id));
    });
  }, []);
  const job = async (fn) => {
    B(true);
    E("");
    try {
      await exclusive(fn);
    } catch (e) {
      E(e.message);
    } finally {
      const id = await get("draft", "lp-active");
      if (id) R(await get("runs", id));
      B(false);
    }
  };
  return (
    <div className="deskcols">
      <section className="panel deskpanel">
        <div className="overline">STON.FI · V2.2</div>
        <h2>TON / USD₮ liquidity pool</h2>
        <p>Inspect live reserves before providing liquidity.</p>
        {pool &&
          [
            [
              "Pool liquidity",
              "$" +
                Number(pool.lp_total_supply_usd).toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                }),
            ],
            [
              "24h volume",
              "$" +
                Number(pool.volume_24h_usd).toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                }),
            ],
            ["TON reserve", display(pool.reserve1, 9)],
            ["USD₮ reserve", display(pool.reserve0, 6)],
          ].map(([k, v]) => (
            <div className="deskrow" key={k}>
              <span>{k}</span>
              <b>{v}</b>
            </div>
          ))}
        <button className="btn" onClick={() => job(refresh)}>
          <RefreshCw />
          Refresh pool
        </button>
      </section>
      <section className="panel deskpanel">
        <h2>Provide liquidity</h2>
        <p>
          Deposit USD₮ from a TON wallet. The pool converts part of the deposit
          to TON. LP value can fluctuate.
        </p>
        <label>
          Deposit amount · USD₮
          <input
            value={amount}
            disabled={!!r}
            onChange={(e) => {
              A(e.target.value);
              S(null);
            }}
          />
        </label>
        {!r && (
          <button
            className="btn primary"
            disabled={busy}
            onClick={() =>
              job(async () => {
                const a = units(amount);
                if (!a) throw Error("Enter a positive amount.");
                S(await provision({ slippageBps: 50 }, String(a)));
              })
            }
          >
            Price deposit
          </button>
        )}
        {sim && !r && (
          <>
            <p>
              Minimum LP output at 0.5% slippage: {sim.min_lp_units} base units.
            </p>
            <button
              className="btn"
              disabled={busy}
              onClick={() =>
                job(async () => {
                  const w = await wallet(),
                    t = await w.ton();
                  if (!t.account) {
                    await t.openModal();
                    return;
                  }
                  const old = await get("draft", "lp-active");
                  if (old) throw Error("Review the existing deposit first.");
                  const now = Date.now(),
                    data = await w.prepareLP({
                      kind: "deposit",
                      id: crypto.randomUUID(),
                      created: now,
                      events: [],
                      plan: { slippageBps: 50 },
                      allocation: { liquidity: String(units(amount)) },
                      ton: w.formattedTon(t.account.address),
                      deadline: now + 1200000,
                    });
                  await put("draft", "lp-active", data.id);
                  R(data);
                })
              }
            >
              Prepare wallet request
            </button>
          </>
        )}
        {r && (
          <>
            <p>
              {r.phase} · {display(r.allocation.liquidity)} USD₮
            </p>
            {r.lpRequest && (
              <p>
                Minimum LP units {r.lpRequest.min} · Attached{" "}
                {display(r.lpRequest.gas, 9)} TON
              </p>
            )}
            <div className="actions">
              {["Review deposit", "Swap verified"].includes(r.phase) && (
                <>
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() =>
                      job(async () => {
                        const w = await wallet();
                        R(
                          await w.prepareLP({
                            ...r,
                            deadline: Date.now() + 1200000,
                          }),
                        );
                      })
                    }
                  >
                    Refresh bounds
                  </button>
                  {r.phase === "Review deposit" && (
                    <button
                      className="btn primary"
                      disabled={busy}
                      onClick={() =>
                        job(async () => {
                          const fresh = await get("runs", r.id);
                          if (fresh.phase !== "Review deposit")
                            throw Error(
                              "Reconcile the existing deposit first.",
                            );
                          R(await (await wallet()).sendLP(fresh));
                        })
                      }
                    >
                      Approve deposit
                    </button>
                  )}
                </>
              )}
              {r.phase === "Deposit pending" && (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() =>
                    job(async () =>
                      R(
                        await (
                          await wallet()
                        ).verifyLP(
                          r,
                          r.messageHash
                            ? undefined
                            : prompt("Submitted TON transaction hash"),
                        ),
                      ),
                    )
                  }
                >
                  Verify LP credit
                </button>
              )}
              {r.phase !== "Deposit pending" && (
                <button
                  className="btn"
                  onClick={() =>
                    job(async () => {
                      await put("draft", "lp-active", null);
                      R(null);
                      S(null);
                    })
                  }
                >
                  Close request
                </button>
              )}
            </div>
          </>
        )}
        {err && <p className="error">{err}</p>}
      </section>
      <WithdrawLiquidity />
    </div>
  );
}
function WithdrawLiquidity() {
  const [owner, O] = useState(""),
    [percent, P] = useState(100),
    [position, Position] = useState(null),
    [checked, Checked] = useState(false),
    [quote, Quote] = useState(null),
    [pending, Pending] = useState(null),
    [hash, Hash] = useState(""),
    [receipt, Receipt] = useState(null),
    [busy, Busy] = useState(false),
    [error, ErrorText] = useState("");
  useEffect(() => {
    let mounted = true, unsubscribe;
    (async () => {
      const w = await wallet(), t = await w.ton();
      if (!mounted) return;
      const update = (account) => {
        const address = account?.account ? w.formattedTon(account.account.address) : "";
        O(address);
        Position(null);
        Checked(false);
        Quote(null);
      };
      update(t);
      unsubscribe = t.onStatusChange(update);
      const saved = await get("draft", "lp-withdraw-active");
      if (mounted && saved) { Pending(saved); Hash(saved.messageHash || ""); }
      const last = await get("draft", "lp-withdraw-receipt");
      if (mounted) Receipt(last || null);
    })().catch((e) => mounted && ErrorText(e.message));
    return () => { mounted = false; unsubscribe?.(); };
  }, []);
  const job = async (fn) => {
    if (busy) return;
    Busy(true);
    ErrorText("");
    try { await exclusive(fn); }
    catch (e) { ErrorText(e?.message || "The request could not be completed."); }
    finally { Busy(false); }
  };
  const refresh = () => job(async () => {
    const w = await wallet(), t = await w.ton();
    if (!t.account) { await t.openModal(); return; }
    const address = w.formattedTon(t.account.address);
    O(address);
    const api = await import("./withdrawal.js");
    const next = await api.readLiquidityPosition(address, percent);
    Position(next);
    Checked(true);
    Quote(null);
  });
  return (
    <section className="panel deskpanel">
      <div className="overline">YOUR POOL POSITION</div>
      <h2>Withdraw liquidity</h2>
      <p>Check LP tokens held by your TON wallet. Withdrawals return both pool assets and require TON for the wallet transaction.</p>
      {owner && <p>Connected wallet · {owner.slice(0, 7)}…{owner.slice(-5)}</p>}
      <button className="btn" disabled={busy || !!pending} onClick={refresh}>
        {owner ? "Refresh my position" : "Connect TON wallet"}
      </button>
      {owner && !position && !pending && <p>{checked ? "No LP tokens found for this pool in this wallet." : "Refresh to check this wallet on TON."}</p>}
      {position && !pending && <>
        <div className="deskrow"><span>LP tokens held</span><b>{position.lpBalance} base units</b></div>
        <label>Amount to withdraw
          <select value={percent} disabled={busy} onChange={(e) => {
            P(Number(e.target.value)); Quote(null);
          }}>
            <option value={25}>25%</option>
            <option value={50}>50%</option>
            <option value={100}>100%</option>
          </select>
        </label>
        <button className="btn" disabled={busy} onClick={() => job(async () => {
          const api = await import("./withdrawal.js");
          Quote(await api.prepareWithdrawal(owner, percent));
        })}>Review withdrawal</button>
      </>}
      {quote && !pending && <>
        <div className="deskrow"><span>Withdraw</span><b>{quote.percent}% of LP tokens</b></div>
        <div className="deskrow"><span>Estimated USD₮ returned</span><b>{display(quote.usdtEstimate)} USD₮</b></div>
        <div className="deskrow"><span>Estimated TON side returned</span><b>{display(quote.ptonEstimate, 9)} TON</b></div>
        <div className="deskrow"><span>TON attached to request</span><b>{display(quote.attachedTon, 9)} TON</b></div>
        <p>Amounts are estimates from current pool reserves. They may change before the transaction settles. The attached TON is not the final network fee.</p>
        <button className="btn primary" disabled={busy || Date.now() >= quote.expires} onClick={() => job(async () => {
          const api = await import("./withdrawal.js");
          const existing = await get("draft", "lp-withdraw-active");
          if (existing) {
            Pending(existing);
            Hash(existing.messageHash || "");
            throw Error("Resolve the saved withdrawal before approving another.");
          }
          let draft;
          try {
            const messageHash = await api.sendWithdrawal(quote, async (baselineLt) => {
              draft = { quote, baselineLt, messageHash: "" };
              await put("draft", "lp-withdraw-active", draft);
              Pending(draft);
            });
            const next = { ...draft, messageHash };
            await put("draft", "lp-withdraw-active", next);
            Pending(next);
            Hash(messageHash);
            Quote(null);
          } catch (e) {
            if (draft && (e.name === "UserRejectsError" || e.code === 300)) {
              await put("draft", "lp-withdraw-active", null);
              Pending(null);
            }
            throw e;
          }
        })}>Approve withdrawal in wallet</button>
      </>}
      {pending && <>
        <p>Withdrawal request pending. Find the request on TON or enter its transaction hash.</p>
        <button className="btn" disabled={busy} onClick={() => job(async () => {
          const saved = await get("draft", "lp-withdraw-active");
          if (saved?.quote.queryId !== pending.quote.queryId)
            throw Error("The saved withdrawal changed. Reopen Liquidity.");
          const api = await import("./withdrawal.js");
          const result = await api.recoverWithdrawal(saved);
          if (result.status === "found") {
            Hash(result.hash);
            return;
          }
          await put("draft", "lp-withdraw-active", null);
          Pending(null);
          Hash("");
          Quote(null);
          Position(null);
          Checked(false);
          ErrorText(result.status === "failed" ? "The burn failed on TON. Refresh your position." :
            "The request expired with no burn recorded. Refresh your position.");
        })}>Find or recover withdrawal</button>
        <label>Message or transaction hash
          <input value={hash} onChange={(e) => Hash(e.target.value.trim())} placeholder="64-character TON hash" />
        </label>
        <button className="btn" disabled={busy || !hash} onClick={() => job(async () => {
          const api = await import("./withdrawal.js");
          const saved = await get("draft", "lp-withdraw-active");
          if (saved?.quote.queryId !== pending.quote.queryId)
            throw Error("The saved withdrawal changed. Reopen Liquidity.");
          const verified = await api.verifyWithdrawal(saved.quote, hash);
          await put("draft", "lp-withdraw-receipt", verified);
          await put("draft", "lp-withdraw-active", null);
          Receipt(verified);
          Pending(null);
          Hash("");
          Quote(null);
          Position(null);
          Checked(false);
        })}>Verify withdrawal</button>
      </>}
      {receipt && <p>{receipt.usdtReceived && receipt.tonReceived ? "Payouts verified" : "Previous burn receipt"} · {receipt.hash.slice(0, 12)}…</p>}
      <div className="deskrow">
        <div>
          <b>Return assets to Base</b>
          <p>After your LP withdrawal is confirmed, swap the returned USD₮ on TON for USDC on Base. Review the live quote and Base destination in STON.fi before approving.</p>
        </div>
        <a className="btn" href="https://app.ston.fi/" target="_blank" rel="noopener noreferrer">Open STON.fi ↗</a>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
function Portfolio() {
  const [addr, A] = useState(""),
    [data, D] = useState(null),
    [err, E] = useState(""),
    [busy, B] = useState(false);
  return (
    <section className="panel deskpanel">
      <h2>Wallet balances</h2>
      <p>
        Inspect TON and jetton balances for a public TON address. Wallet signing
        is unnecessary.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          B(true);
          E("");
          D(null);
          try {
            const { Address } = await import("@ton/core"),
              raw = Address.parse(addr).toRawString();
            const [acc, j] = await Promise.all(
              ["", "/jettons"].map(async (suffix) => {
                const r = await fetch(
                  "https://tonapi.io/v2/accounts/" + raw + suffix,
                  { signal: AbortSignal.timeout(15000) },
                );
                if (!r.ok) throw Error("Wallet lookup unavailable.");
                return r.json();
              }),
            );
            D([
              ["TON", display(acc.balance, 9)],
              ...j.balances
                .filter(
                  (b) =>
                    b.balance !== "0" && b.jetton.verification !== "blacklist",
                )
                .map((b) => [
                  b.jetton.symbol || "Jetton",
                  display(b.balance, b.jetton.decimals),
                ]),
            ]);
          } catch (x) {
            E(x.message);
          } finally {
            B(false);
          }
        }}
      >
        <label>
          TON wallet address
          <input
            required
            value={addr}
            onChange={(e) => A(e.target.value.trim())}
          />
        </label>
        <button className="btn primary" disabled={busy}>
          {busy ? "Loading balances…" : "Inspect wallet"}
        </button>
      </form>
      {err && <p className="error">{err}</p>}
      {data?.map(([k, v], i) => (
        <div key={i} className="deskrow">
          <span>{k}</span>
          <b>{v}</b>
        </div>
      ))}
    </section>
  );
}
export default function Desk() {
  const [hash, H] = useState(
    location.hash ||
      (new URLSearchParams(location.search).has("studio")
        ? "#treasury"
        : "#payments"),
  );
  useEffect(() => {
    const fn = () => H(location.hash);
    window.addEventListener("hashchange", fn);
    return () => window.removeEventListener("hashchange", fn);
  }, []);
  const page = location.pathname.split("/")[1];
  const standalone = ["docs", "support", "privacy", "terms"].includes(page);
  const tab =
    tabs.find(([n]) => hash === "#" + n.toLowerCase())?.[0] || "Payments";
  const prefs = usePrefs();
  useEffect(() => {
    if (!standalone && ["#docs", "#support"].includes(hash))
      location.replace("/" + hash.slice(1) + "/");
    const title = standalone
      ? {
          docs: "Product handbook",
          support: "Support",
          privacy: "Privacy Policy",
          terms: "Terms & Conditions",
        }[page]
      : tab;
    document.title = translate(title) + " · Branchline";
    const path = standalone ? `/${page}/` : "/";
    const canonical = `https://branchline.online${path}`;
    document.querySelector('link[rel="canonical"]')?.setAttribute("href", canonical);
    document.querySelector('meta[property="og:url"]')?.setAttribute("content", canonical);
    document.querySelector('meta[property="og:title"]')?.setAttribute("content", document.title);
    const descriptions = {
      docs: "Learn how to use Branchline payments, TON wallets, swaps, liquidity, research, and treasury tools.",
      support: "Find Branchline help articles or contact the support team by email.",
      privacy: "Read how Branchline handles support requests, wallet data, preferences, and AI interactions.",
      terms: "Read the terms for using Branchline's payments, research, and TON liquidity tools.",
    };
    const description = descriptions[page] || "Create crypto payment links, explore TON markets, and manage STON.fi liquidity with Branchline.";
    document.querySelector('meta[name="description"]')?.setAttribute("content", description);
    document.querySelector('meta[property="og:description"]')?.setAttribute("content", description);
  }, [hash, page, prefs, standalone, tab]);
  let inv, invalid;
  if (hash.startsWith("#pay?") || hash.startsWith("#request?"))
    try {
      inv = fromLink(hash);
    } catch {
      invalid = true;
    }
  const workspaceNav = useRef(null);
  useEffect(() => {
    const nav = workspaceNav.current;
    const current = nav?.querySelector('[aria-current="page"]');
    if (!current || nav.scrollWidth <= nav.clientWidth) return;
    const rail = nav.getBoundingClientRect();
    const item = current.getBoundingClientRect();
    if (item.left < rail.left || item.right > rail.right)
      nav.scrollLeft += item.left - rail.left - 6;
  }, [tab]);
  const navigation = (
    <nav ref={workspaceNav} className="desktabs" aria-label="Workspace">
      {tabs.map(([n, I]) => (
        <a
          aria-current={tab === n ? "page" : undefined}
          className={tab === n ? "on" : ""}
          key={n}
          href={"#" + n.toLowerCase()}
        >
          <I />
          {n}
        </a>
      ))}
    </nav>
  );
  return (
    <>
      <nav className="top">
        <div className="top-inner">
          <a className="brand" href="/#payments">
            <img src="/brand.svg" alt="" />
            Branchline
          </a>
          <div className="top-right">
            <Settings />
            <a href="/docs/" className="navres">
              Docs
            </a>
            <a href="/support/" className="navres">
              Support
            </a>
            <span className="mainnet">
              <i />
              TON mainnet
            </span>
            <a
              href="https://ston.fi/"
              target="_blank"
              rel="noreferrer"
              className="btn"
            >
              STON.fi <ExternalLink />
            </a>
          </div>
        </div>
      </nav>
      <main>
        {standalone ? (
          page === "docs" ? (
            <Docs />
          ) : page === "support" ? (
            <Help />
          ) : (
            <Legal page={page} />
          )
        ) : (
          <>
            {!inv && tab !== "Research" && (
              <div
                className={
                  "hero deskhero " +
                  (tab === "Treasury" ? "allocationHero" : "")
                }
                key={tab}
              >
                <div className="hero-grid" />
                <MotionArt section={tab} />
                <div className="hero-copy">
                  <div className="hero-kicker">
                    <GitBranch />{" "}
                    {tab === "Treasury" ? "BASE / TON" : "BRANCHLINE WORKSPACE"}
                  </div>
                  <h1>
                    {
                      {
                        Payments: "Payment desk",
                        Swap: "Swap assets",
                        Liquidity: "Liquidity pools",
                        Treasury: "Treasury planner",
                        Portfolio: "Wallet portfolio",
                        Docs: "Documentation",
                        Support: "Help & support",
                      }[tab]
                    }
                  </h1>
                  <p>
                    {
                      {
                        Payments:
                          "Create a request, share a link, and track what arrives.",
                        Swap: "Compare TON routes through Omniston.",
                        Liquidity:
                          "Explore pool activity and price your next deposit.",
                        Treasury:
                          "Allocate Base USDC between a STON.fi liquidity position and your TON wallet reserve.",
                        Portfolio: "Look up assets held by a TON wallet.",
                        Docs: "Guides for working with Branchline.",
                        Support: "Find answers and prepare a support case.",
                      }[tab]
                    }
                  </p>
                </div>
              </div>
            )}
            {tab !== "Research" && navigation}
            {invalid ? (
              <p className="error">
                Invalid payment link. Ask the seller for a fresh link.
              </p>
            ) : inv ? (
              <Checkout
                key={hash}
                v={inv}
                back={() => (location.hash = "payments")}
              />
            ) : tab === "Treasury" ? (
              <TreasuryWorkspace />
            ) : tab === "Research" ? (
              <Research>{navigation}</Research>
            ) : tab === "Swap" ? (
              <Swap />
            ) : tab === "Liquidity" ? (
              <Liquidity />
            ) : tab === "Portfolio" ? (
              <Portfolio />
            ) : (
              <Payments />
            )}
          </>
        )}
        <SiteFooter />
      </main>
    </>
  );
}

import "./brand.css";
