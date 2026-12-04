/** @jsxRuntime classic */
/** @jsx branchlineElement */
import { h as branchlineElement } from "./localElement.js";
import React, { useEffect, useState, useRef } from "react";
import { Treasury } from "./Resources.jsx";
import { ChevronRight, Download, History, LoaderCircle, X } from "lucide-react";

import { sourceFor, display, ASSETS, digest } from "./engine";
import { get, listRuns, saveEvent, exclusive, remove, canClearQuote } from "./store";
import { priceRun } from "./runtime";
import { translate } from "./preferences.js";

const engineWallet = () => import("./wallet");
const short = (x) => (x ? x.slice(0, 6) + "…" + x.slice(-5) : "");
const word = (phase) =>
  phase === "Simulated"
    ? "Quote"
    : phase === "Completed"
      ? "Verified execution"
      : "Execution";
function Row({ name, children }) {
  return (
    <div className="row">
      <span>{name}</span>
      <strong>{children}</strong>
    </div>
  );
}
function Modal({ title, children, close }) {
  const ref = useRef(null);
  useEffect(() => {
    const focus = document.activeElement;
    const el = ref.current;
    el.showModal();
    document.body.classList.add("locked");
    return () => {
      el.close();
      document.body.classList.remove("locked");
      focus?.focus?.();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal-inner">
        <header>
          <h2>{title}</h2>
          <button className="icon" aria-label="Close dialog" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
function Chip({ children, tone = "" }) {
  return <span className={"chip " + tone}>{children}</span>;
}
function exportJson(name, obj) {
  const u = URL.createObjectURL(
    new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 2000);
}
export default function TreasuryWorkspace() {
  const [modal, M] = useState(""),
    [err, Err] = useState(""),
    [busy, B] = useState(""),
    [runs, Runs] = useState([]),
    [run, Run] = useState(null),
    [base, Base] = useState(""),
    [ton, Ton] = useState(""),
    [evidenceHash, H] = useState("");
  const [clearingQuotes, ClearingQuotes] = useState(false);
  const [now, Now] = useState(Date.now());
  useEffect(() => {
    if (modal !== "run") return;
    Now(Date.now());
    const timer = setInterval(() => Now(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [modal]);
  const active = useRef(false);
  const load = async () => Runs((await listRuns()).filter((r) => !r.kind));
  const quotedCount = runs.filter(canClearQuote).length;
  async function clearQuotes() {
    try {
      const quotes = (await listRuns()).filter(canClearQuote);
      await Promise.all(quotes.map((r) => remove("runs", r.id)));
      if (run?.phase === "Simulated" && quotes.some((r) => r.id === run.id)) close();
      ClearingQuotes(false);
      await load();
    } catch (e) { Err(e.message); }
  }
  useEffect(() => {
    (async () => {
      await load();
      const rid = new URLSearchParams(location.search).get("run");
      if (rid) {
        const saved = await get("runs", rid);
        if (saved && !saved.kind) {
          Run(saved);
          M("run");
        }
      }
    })().catch((e) => Err(e.message));
    const change = (e) => Base(e.detail);
    window.addEventListener("branchline:base-account", change);
    return () => window.removeEventListener("branchline:base-account", change);
  }, []);
  const tonInit = useRef(null);
  useEffect(() => () => tonInit.current?.(), []);
  async function walletUI() {
    const w = await engineWallet(),
      t = await w.ton();
    if (!tonInit.current)
      tonInit.current = t.onStatusChange((x) =>
        Ton(x?.account ? w.formattedTon(x.account.address) : ""),
      );
    if (t.account) Ton(w.formattedTon(t.account.address));
    return t;
  }
  const open = (m) => {
    Err("");
    M(m);
  };
  const close = () => {
    M("");
    Err("");
  };
  const task = async (label, fn) => {
    if (active.current) return;
    active.current = true;
    B(label);
    Err("");
    try {
      await fn();
    } catch (e) {
      Err(
        e?.shortMessage || e?.message || "The request could not be completed.",
      );
    } finally {
      active.current = false;
      B("");
      await load().catch(() => {});
    }
  };
  async function resume(r, fn, label) {
    await task(label, () =>
      exclusive(async () => {
        let fresh = await get("runs", r.id);
        try {
          const out = await fn(fresh);
          Run(out);
        } finally {
          Run(await get("runs", r.id));
        }
      }),
    );
  }
  const getFresh = async (r) => {
    const serverId = crypto.randomUUID(),
      sim = await priceRun(r.plan, serverId);
    return saveEvent(
      r,
      "Simulated",
      "Refreshed the quote and deposit bounds. Review before signing.",
      {
        sim,
        serverId,
        deadline: Date.now() + Number(r.plan.program.deadline) * 60000,
      },
    );
  };
  async function proceed(action) {
    if (!run) return;
    await resume(
      run,
      async (r) => {
        const w = await engineWallet();
        if (r.phase !== run.phase)
          throw Error(
            "The run changed in another tab. Review its latest state.",
          );
        const allowed = (...phases) => {
          if (!phases.includes(r.phase))
            throw Error(
              "This action is unavailable at the current execution step.",
            );
        };
        switch (action) {
          case "refresh":
            allowed(
              "Simulated",
              "Allowance needed",
              "Ready to sign",
              "Allowance pending",
            );
            return getFresh(r);
          case "prepare": {
            allowed("Simulated", "Allowance pending");
            const wallet = await walletUI();
            if (!base || !wallet.account)
              throw Error(
                "Connect both a Base wallet and a TON wallet before execution.",
              );
            if (wallet.account.chain !== "-239")
              throw Error("Select TON mainnet in your wallet.");
            if (
              (await listRuns()).some(
                (x) =>
                  x.id !== r.id &&
                  (x.base?.toLowerCase() === base.toLowerCase() ||
                    x.ton === w.formattedTon(wallet.account.address)) &&
                  [
                    "Registering order",
                    "Settling",
                    "Swap verified",
                    "Review deposit",
                    "Deposit pending",
                    "Review settlement",
                    "Allowance pending",
                    "Ready to sign",
                    "Allowance needed",
                  ].includes(x.phase),
              )
            )
              throw Error(
                "Resolve the active allocation for this wallet under Saved allocations first.",
              );
            return w.prepare({
              ...r,
              base,
              ton: w.formattedTon(wallet.account.address),
            });
          }
          case "approve":
            allowed("Allowance needed");
            return w.approve(r);
          case "sign":
            allowed("Ready to sign");
            return w.sign(r);
          case "register":
            allowed("Registering order");
            return w.register(r);
          case "track":
            allowed("Registering order", "Settling", "Review settlement");
            return w.track(r);
          case "lp":
            allowed("Swap verified", "Review deposit");
            return w.prepareLP(r);
          case "send":
            allowed("Review deposit");
            return w.sendLP(r);
          case "verify":
            allowed("Deposit pending");
            return w.verifyLP(r, evidenceHash.trim() || undefined);
          case "extend":
            allowed("Swap verified", "Review deposit");
            return saveEvent(
              r,
              "Swap verified",
              "User renewed the deposit window; confirmed swap preserved.",
              {
                deadline: Date.now() + Number(r.plan.program.deadline) * 60000,
              },
            );
          case "archive":
            allowed("Simulated", "Ready to sign", "Allowance needed");
            return saveEvent(
              r,
              "Archived",
              "Closed before order signing. Any prior token allowance remains on-chain.",
            );
        }
      },
      {
        track: "Checking settlement",
        lp: "Preparing deposit",
        refresh: "Refreshing live quotes",
        verify: "Verifying token credit",
        sign: "Waiting for wallet",
        approve: "Waiting for wallet",
        send: "Waiting for TON wallet",
      }[action] || "Checking workflow",
    );
  }
  async function receipt(r) {
    const payload = {
      format: "branchline.receipt.v1",
      id: r.id,
      name: r.plan.program.name,
      phase: r.phase,
      source: sourceFor(r.plan.program),
      plan: r.plan,
      created: new Date(r.created).toISOString(),
      estimate: {
        quoteId: r.sim.quote.quoteId,
        protocol: "Omniston",
        inputUnits: r.sim.quote.inputUnits,
        quotedOutputUnits: r.sim.quote.outputUnits,
        feeUnits: r.sim.quote.protocolFeeUnits,
        minimumLPUnits: r.sim.lp.min_lp_units,
      },
      wallets: { base: r.base, ton: r.ton },
      observed: [r.evidence, r.lpEvidence].filter(Boolean),
      events: r.events,
      approvalHash: r.approvalHash,
      messageHash: r.messageHash,
    };
    exportJson("branchline-" + r.id.slice(0, 8) + ".json", {
      payload,
      sha256: await digest(payload),
    });
  }
  const showRun = (r) => {
    Run(r);
    H("");
    open("run");
  };
  const quoteExpired = !!run &&
    (run.sim.quote.quoteTimestamp * 1000 < now - 90000 ||
      run.sim.quote.settlementData.value.tradeStartDeadline * 1000 <= now + 3000);
  const button = (action, label, pri = false) => (
    <button
      disabled={!!busy || (quoteExpired && ["prepare", "approve", "sign"].includes(action))}
      className={"btn " + (pri ? "primary" : "")}
      onClick={() => proceed(action)}
    >
      {label}
    </button>
  );
  const walletButtons = (
    <div className="wallet-list">
      <button
        className="wallet-row"
        disabled={!!busy}
        onClick={() =>
          task("Connecting Base wallet", async () =>
            Base(await (await engineWallet()).connectBase()),
          )
        }
      >
        <span className="networkicon base">
          <i />
        </span>
        <span>
          <b>Base wallet</b>
          <small>{base ? short(base) : "Funding account · USDC"}</small>
        </span>
        <strong>{base ? "Reconnect" : "Connect"}</strong>
      </button>
      <button
        className="wallet-row"
        disabled={!!busy}
        onClick={() =>
          task("Opening TON Connect", async () => {
            const t = await walletUI();
            if (t.account) {
              await t.disconnect();
              Ton("");
            } else {
              M("");
              await t.openModal();
            }
          })
        }
      >
        <span className="networkicon ton">
          <Gem />
        </span>
        <span>
          <b>TON wallet</b>
          <small>{ton ? short(ton) : "Receiving account · USD₮"}</small>
        </span>
        <strong>{ton ? "Disconnect" : "Connect"}</strong>
      </button>
    </div>
  );
  return (
    <>
      <Treasury onReview={showRun} onQuote={load} />
      <section className="panel deskpanel allocationHistory">
        <h2>Saved allocations</h2>
        <p>
          Reopen a quote to approve it, check settlement or download its
          receipt.
        </p>
        {quotedCount > 0 && <div className="quoteCleanup">
          {!clearingQuotes ?
            <button className="btn" onClick={() => ClearingQuotes(true)}>Clear unused quotes</button> :
            <><span>{translate("Remove {count} unsigned quotes from this device?").replace("{count}", quotedCount)}</span>
              <button className="btn" onClick={() => ClearingQuotes(false)}>Cancel</button>
              <button className="btn" onClick={clearQuotes}>Remove quotes</button></>}
        </div>}
        {runs.length ? (
          runs.map((r) => (
            <button
              className="history-row"
              key={r.id}
              onClick={() => showRun(r)}
            >
              <History />
              <div>
                <b>{display(r.plan.inputUnits)} USDC</b>
                <small>
                  {new Date(r.created).toLocaleString()} ·{" "}
                  {r.plan.program.liquidity}% to pool
                </small>
              </div>
              <Chip>{r.phase === "Simulated" ? "Quoted" : r.phase}</Chip>
              <ChevronRight />
            </button>
          ))
        ) : (
          <p>Your first live quote will appear here.</p>
        )}
      </section>
      {modal === "run" && (
        <Modal
          title={run ? word(run.phase) + " details" : "Allocation details"}
          close={close}
        >
          {busy && (
            <div className="loading">
              <LoaderCircle />
              {translate(busy)}…
            </div>
          )}
          {err && (
            <p className="error" role="alert">
              {translate(err)}
            </p>
          )}
          {run && (
            <>
              <div className="run-head">
                <div>
                  <span className="overline">WORKFLOW</span>
                  <h3>{run.plan.program.name}</h3>
                </div>
                <Chip tone="warm">
                  {run.phase === "Simulated" ? "Quoted" : run.phase}
                </Chip>
              </div>
              <div className="result-rows">
                <Row name="Funding">{display(run.plan.inputUnits)} USDC</Row>
                <Row name={run.evidence ? "Verified output" : "Quoted output"}>
                  {display(run.evidence?.units || run.sim.quote.outputUnits)}{" "}
                  USD₮
                </Row>
                <Row name="Liquidity allocation">
                  {display((run.allocation || run.sim.allocation).liquidity)}{" "}
                  USD₮
                </Row>
                <Row name="Retained reserve">
                  {display((run.allocation || run.sim.allocation).reserve)} USD₮
                </Row>
                <Row name="Quoted protocol fee">
                  {display(run.sim.quote.protocolFeeUnits)} USD₮
                </Row>
                <Row name="Resolver">{run.sim.quote.resolverName}</Row>
                <Row name="Quote observed">
                  {new Date(run.sim.observed).toLocaleTimeString()}
                </Row>
                {run.lpRequest && (
                  <>
                    <Row name="Minimum LP output">
                      {run.lpRequest.min} base units
                    </Row>
                    <Row name="TON message value">
                      {display(run.lpRequest.gas, 9)} TON
                    </Row>
                  </>
                )}
                {run.base && <Row name="Funding wallet">{short(run.base)}</Row>}
                {run.ton && <Row name="Receiving wallet">{short(run.ton)}</Row>}
              </div>
              {quoteExpired && ["Simulated", "Allowance needed", "Allowance pending", "Ready to sign"].includes(run.phase) &&
                <p className="callout" role="status">This quote has expired. Refresh it before continuing.</p>}
              {run.phase === "Simulated" && (
                <>
                  <p className="desc">
                    Figures are live estimates. Network gas is separate. Review
                    both wallet accounts before authorizing an order.
                  </p>
                  {(!base || !ton) && walletButtons}
                  <div className="actions">
                    {button("refresh", "Refresh quote")}
                    {button("prepare", "Review execution", true)}
                  </div>
                </>
              )}
              {run.phase === "Ready to sign" && (
                <>
                  <p className="desc">
                    Sign an Omniston order for exactly{" "}
                    {display(run.plan.inputUnits)} USDC to receive{" "}
                    {display(run.sim.quote.outputUnits)} USD₮ at{" "}
                    {short(run.ton)}. Keep this browser’s data until settlement
                    completes.
                  </p>
                  <div className="actions">
                    {button("refresh", "Refresh quote")}
                    {button("sign", "Sign swap order", true)}
                  </div>
                  {/Reconnect your Base wallet|cannot sign the swap order/.test(err) &&
                    <button className="btn" disabled={!!busy} onClick={() =>
                      task("Reconnecting Base wallet", async () => {
                        const address = await (await engineWallet()).connectBase();
                        if (address.toLowerCase() !== run.base.toLowerCase())
                          throw Error("Reconnect the original Base wallet for this allocation.");
                        Base(address);
                      })
                    }>Reconnect Base wallet</button>}
                </>
              )}
              {run.phase === "Allowance needed" && (
                <>
                  <p className="desc">
                    Approve a limit of {display(run.plan.inputUnits)} USDC for
                    the Omniston settlement contract {short(ASSETS.spender)} on
                    Base.
                  </p>
                  {button("approve", "Approve exact allowance", true)}
                </>
              )}
              {run.phase === "Allowance pending" && (
                <div className="actions">
                  {button("refresh", "Refresh quote")}
                  {button("prepare", "Check allowance", true)}
                </div>
              )}
              {run.phase === "Registering order" && (
                <>
                  <p className="desc">
                    The signed order is checkpointed. You can check its status
                    or submit the identical order again.
                  </p>
                  <div className="actions">
                    {button("track", "Check existing order")}
                    {button("register", "Register signed order", true)}
                  </div>
                </>
              )}
              {["Settling", "Review settlement"].includes(run.phase) && (
                <>
                  <p className="desc">
                    Check the existing order by its quote ID. Keep this view
                    open to monitor settlement and release the hash lock when
                    both positions are ready.
                  </p>
                  <Monitor
                    run={run}
                    busy={busy}
                    check={() => proceed("track")}
                  />
                  {button("track", "Check settlement", true)}
                </>
              )}
              {["Swap verified", "Review deposit"].includes(run.phase) && (
                <div className="actions">
                  {run.deadline < Date.now() ? (
                    button("extend", "Renew deposit deadline", true)
                  ) : (
                    <>
                      {button(
                        "lp",
                        run.phase === "Swap verified"
                          ? "Prepare deposit"
                          : "Refresh deposit",
                        run.phase === "Swap verified",
                      )}
                      {run.phase === "Review deposit" &&
                        button("send", "Approve TON deposit", true)}
                    </>
                  )}
                </div>
              )}
              {run.phase === "Deposit pending" && (
                <>
                  {
                    <label>
                      Submitted transaction hash (optional if tracked)
                      <input
                        value={evidenceHash}
                        onChange={(e) => H(e.target.value)}
                        placeholder="64-character TON hash"
                      />
                    </label>
                  }
                  {button("verify", "Verify LP mint", true)}
                </>
              )}
              <details className="events">
                <summary>
                  Execution journal · {run.events.length} events
                </summary>
                {run.events.map((e, i) => (
                  <p key={i}>
                    <time>{new Date(e.at).toLocaleTimeString()}</time>
                    {e.message}
                  </p>
                ))}
              </details>
              <div className="actions bottom">
                <button className="btn" onClick={() => receipt(run)}>
                  <Download />
                  Export receipt
                </button>
                {["Simulated", "Ready to sign", "Allowance needed"].includes(
                  run.phase,
                ) && button("archive", "Archive run")}
              </div>
            </>
          )}
        </Modal>
      )}
      {err && !modal && (
        <div className="toast" role="alert">
          {err}
          <button aria-label="Dismiss" onClick={() => Err("")}>
            <X />
          </button>
        </div>
      )}
    </>
  );
}
function Monitor({ run, busy, check }) {
  const cb = useRef(check);
  cb.current = check;
  useEffect(() => {
    if (busy || run.phase !== "Settling") return;
    const t = setTimeout(() => cb.current(), 15000);
    return () => clearTimeout(t);
  }, [busy, run]);
  return null;
}
function Gem() {
  return (
    <svg className="gem" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M3 5h14l-7 12zM10 5v12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
    </svg>
  );
}
