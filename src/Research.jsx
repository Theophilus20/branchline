/** @jsxRuntime classic */
/** @jsx branchlineElement */
import { h as branchlineElement } from "./localElement.js";
import React, { useEffect, useRef, useState } from "react";
import {
  Radar,
  Activity,
  Database,
  Radio,
  Search,
  ExternalLink,
  CheckCircle2,
  ScanLine,
} from "lucide-react";
import {
  marketApi,
  poolFrom,
  readJson,
  sourceList,
  holdingNotes,
  evidenceSummary,
} from "./research.js";
import { AIAnswer, AIOutput, useAssistant } from "./assistant.jsx";
import { translate } from "./preferences.js";
function money(v) {
  return v == null || !Number.isFinite(Number(v))
    ? translate("Unavailable")
    : new Intl.NumberFormat(document.documentElement.lang, {
        style: "currency",
        currency: "USD",
        notation: "compact",
        maximumFractionDigits: 2,
      }).format(v);
}
const modes = { active: "Active pools", new: "New pools", search: "Search" };
const labels = {
  sampleAccounts: "Accounts in sample",
  sampleBalanceRaw: "Sample balance (base units)",
  totalSupplyRaw: "Supply (base units)",
  priceUSD: "Base token price (USD)",
  liquidityUSD: "Pool liquidity (USD)",
  volume24hUSD: "24h volume (USD)",
  change24hPercent: "24h change (%)",
  buys24h: "24h buys",
  sells24h: "24h sells",
  poolCreated: "Pool created",
  contract: "Contract",
  holders: "Holder count",
  mintable: "Mintable",
  verification: "Indexer verification",
  router: "Router",
  pool: "Pool",
  deprecated: "Deprecated",
  lpFee: "LP fee (raw)",
  name: "Token name",
  symbol: "Symbol",
};
const formatted = (value, options) =>
  value == null ? "—" : new Intl.NumberFormat(document.documentElement.lang, options).format(value);
const findingText = (finding) => {
  const match = /^The (\d+) returned holder accounts represent ([\d.]+)% of reported supply\. Exchanges and pools may represent many users\.$/.exec(finding);
  return match
    ? translate("The {count} returned holder accounts represent {percent}% of reported supply. Exchanges and pools may represent many users.")
      .replace("{count}", match[1]).replace("{percent}", match[2])
    : translate(finding);
};

function SignalReport({ summary, metrics, refresh }) {
  const hasPrice = metrics?.priceUSD != null && Number.isFinite(Number(metrics.priceUSD));
  return (
    <div className="signalReport">
      <section className="coverageCard" aria-label="Source coverage">
        <Database aria-hidden="true" />
        <div>
          <h3>Source coverage</h3>
          <p aria-live="polite">{summary.complete
            ? translate("{verified} of {total} evidence areas measured").replace("{verified}", summary.verified).replace("{total}", summary.dimensions.length)
            : "Collecting source evidence…"}</p>
          <div className="coverageTrack" aria-hidden="true">
            {summary.dimensions.map((item) => <span key={item.name} data-filled={item.measured} />)}
          </div>
        </div>
        <details>
          <summary>View evidence checklist</summary>
          <ul>
            {summary.dimensions.map(({ name, measured }) =>
              <li key={name}>{translate(name)} · {measured ? "Measured" : "Incomplete"}</li>
            )}
          </ul>
        </details>
      </section>
      <section className="signalStats">
        <div className="sectionTop">
          <h3>Market signals</h3>
          <button className="btn" disabled={!summary.complete} onClick={refresh}>Refresh</button>
        </div>
        <dl>
          <div><dt>Token price</dt><dd>{hasPrice ? formatted(Number(metrics.priceUSD), {
            style: "currency", currency: "USD", maximumSignificantDigits: 5,
          }) : "—"}</dd></div>
          <div><dt>Pool age</dt><dd>{summary.age == null ? "—" : summary.age === 0 ? translate("Under 1 day") : translate("{count} days").replace("{count}", formatted(summary.age))}</dd></div>
          <div><dt>24h volume / liquidity</dt><dd>{summary.turnover == null ? "—" : formatted(summary.turnover, { maximumFractionDigits: 2 }) + "×"}</dd></div>
          <div><dt>Sampled share of supply</dt><dd>{formatted(summary.concentration == null ? null : summary.concentration / 100, {
            style: "percent", maximumFractionDigits: 2,
          })}</dd></div>
        </dl>
        <div className="tradeMix">
          <strong>24h trade activity</strong>
          {summary.trades == null ? <p>Trade counts unavailable.</p> :
            <>
              <div className="tradeLabels"><span>{translate("{count} buys").replace("{count}", formatted(summary.buys))}</span><span>{translate("{count} sells").replace("{count}", formatted(summary.sells))}</span></div>
              {summary.buyShare !== null && <div className="tradeBar" aria-hidden="true"><i style={{ width: summary.buyShare + "%" }} /></div>}
            </>
          }
        </div>
      </section>
    </div>
  );
}
import MotionArt from "./MotionArt.jsx";
import { usePrefs, setPref } from "./preferences.js";
export default function Research({ children }) {
  const [mode, M] = useState("active"),
    [query, Q] = useState(""),
    [list, L] = useState([]),
    [loading, F] = useState(false),
    [error, E] = useState(""),
    [selected, S] = useState(null),
    [checks, C] = useState([]),
    [stamp, T] = useState(""),
    [note, N] = useState("");
  const discovery = useRef(),
    investigation = useRef(),
    reportEl = useRef();
  const ai = useAssistant();
  const prefs = usePrefs(),
    summarized = useRef(null);
  async function discover(m, q) {
    discovery.current?.abort();
    const ctrl = new AbortController();
    discovery.current = ctrl;
    M(m);
    L([]);
    F(true);
    E("");
    const url =
      m === "search"
        ? marketApi +
          "/search/pools?network=ton&query=" +
          encodeURIComponent(q.trim())
        : marketApi + "/networks/ton/" + (m === "new" ? "new_pools" : "pools");
    try {
      const raw = await readJson(url, ctrl.signal);
      if (ctrl.signal.aborted) return;
      const pools = (raw.data || [])
        .filter((x) => x.id?.startsWith("ton_"))
        .map(poolFrom)
        .filter(Boolean);
      L(pools);
      if (!pools.length)
        E("No TON markets found. Try the contract address or another symbol.");
    } catch (e) {
      if (!ctrl.signal.aborted) E(e.message);
    } finally {
      if (!ctrl.signal.aborted) F(false);
    }
  }
  useEffect(() => {
    discover("active", "");
    return () => {
      discovery.current?.abort();
      investigation.current?.abort();
    };
  }, []);
  async function investigate(p) {
    investigation.current?.abort();
    ai.stop();
    const ctrl = new AbortController();
    investigation.current = ctrl;
    S(p);
    N("");
    T(new Date().toISOString());
    const sources = sourceList(p);
    C(
      sources.map((s) => ({
        ...s,
        status: s.url ? "Checking" : "Outside STON.fi",
      })),
    );
    requestAnimationFrame(() =>
      reportEl.current?.scrollIntoView({
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
        block: "start",
      }),
    );
    await Promise.all(
      sources.map(async (s, i) => {
        if (!s.url) return;
        let update;
        try {
          update = {
            status: "Retrieved",
            facts: await s.parse(await readJson(s.url, ctrl.signal)),
          };
        } catch (e) {
          update = { status: "Unavailable", error: e.message };
        }
        if (!ctrl.signal.aborted)
          C((prev) => prev.map((c, j) => (j === i ? { ...c, ...update } : c)));
      }),
    );
  }
  const metrics = checks[0]?.facts;
  const summary = selected && evidenceSummary(checks, Date.parse(stamp));
  const considerations = holdingNotes(checks, Date.parse(stamp));
  const complete =
    checks.length > 0 && checks.every((c) => c.status !== "Checking");
  async function summarize() {
    const identity = investigation.current;
    try {
      const answer = await ai.run({
        task: "research",
        question:
          "Assess this TON pool and its base token for someone researching a possible holding. Explain the evidence limits.",
        evidence: {
          observedAt: stamp,
          pair: selected.pair,
          base: selected.token,
          exchange: selected.exchange,
          analysis: summary,
          findings: considerations,
          checks: checks.map(({ source, url, status, facts }) => ({
            source,
            url,
            status,
            facts,
          })),
        },
      });
      if (investigation.current === identity) N(answer);
    } catch {}
  }
  useEffect(() => {
    if (
      prefs.automatic &&
      complete &&
      checks.some((c) => c.facts) &&
      summarized.current !== investigation.current
    ) {
      summarized.current = investigation.current;
      summarize();
    }
  }, [prefs.automatic, complete, checks]);
  return (
    <>
      <div className="signalHero">
        <div>
          <p className="micro">
            <Radar size={16} /> TON MARKETS
          </p>
          <h1>Token Research</h1>
          <p>
            Explore TON tokens, compare trading activity and see who holds the
            supply.
          </p>
        </div>
        <MotionArt section="Research" />
      </div>
      {children}
      <div className="researchGrid">
        <section className="bookArticle">
          <div className="sectionTop">
            <div>
              <h2>Find a token</h2>
            </div>
            <Search />
          </div>
          <form
            className="researchSearch"
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim()) discover("search", query);
            }}
          >
            <input
              aria-label="Search TON markets"
              maxLength={100}
              value={query}
              onChange={(e) => Q(e.target.value)}
              placeholder="Token name or contract address"
            />
            <button className="btn charcoal" disabled={!query.trim()}>
              Search
            </button>
          </form>
          <label className="autoToggle">
            <input
              type="checkbox"
              checked={prefs.automatic}
              onChange={(e) => {
                setPref("automatic", e.target.checked);
                if (!e.target.checked) ai.stop();
              }}
            />
            Automatic research summaries
          </label>
          <div className="segments">
            {["active", "new"].map((m) => (
              <button
                key={m}
                aria-pressed={mode === m}
                onClick={() => discover(m, "")}
              >
                {modes[m]}
              </button>
            ))}
          </div>
          <small>
            {mode === "new"
              ? "Newly indexed TON pools. Pool age may differ from token age."
              : mode === "active"
                ? "Active TON markets indexed by GeckoTerminal."
                : "TON pools matching your search."}
          </small>
          {loading && <p role="status">Retrieving markets…</p>}
          {error && (
            <p role="status">
              {error}{" "}
              <button className="btn" onClick={() => discover(mode, query)}>
                Retry
              </button>
            </p>
          )}
          <div className="marketList">
            {list.map((p) => (
              <button
                key={p.pool}
                aria-pressed={selected?.pool === p.pool}
                onClick={() => investigate(p)}
              >
                <span>
                  <b>{p.pair}</b>
                  <small>
                    {p.exchange} · {p.pool.slice(0, 6)}…{p.pool.slice(-4)}
                  </small>
                </span>
                <span>
                  {money(p.liquidity)}
                  <small>pool liquidity</small>
                </span>
              </button>
            ))}
          </div>
        </section>
        <section className="bookArticle evidenceBoard" ref={reportEl}>
          <div className="sectionTop">
            <div>
              <h2>{selected?.pair || "Market report"}</h2>
            </div>
            <Radio />
          </div>
          {!selected ? (
            <div className="emptyFeed">
              <ScanLine size={48} />
              <h3>Select a market to investigate</h3>
              <p>
                Inspect trading activity, the base-token contract, holder
                distribution and the STON.fi registry.
              </p>
            </div>
          ) : (
            <>
              <section className="holdingFindings">
                <h3>Risks and evidence gaps</h3>
                {considerations.length > 0 && (
                  <ul>{considerations.map((finding) => <li key={finding}>{findingText(finding)}</li>)}</ul>
                )}
                <p>{complete
                  ? "These checks cover the selected pool and public token data. Contract permissions, actual ownership and the ability to exit can require additional verification."
                  : "Checking the market, token contract, and holder data…"}</p>
              </section>
              {metrics && (
                <div className="researchMetrics">
                  <div>
                    <small>Pool liquidity</small>
                    <strong>{money(metrics.liquidityUSD)}</strong>
                  </div>
                  <div>
                    <small>24h volume</small>
                    <strong>{money(metrics.volume24hUSD)}</strong>
                  </div>
                  <div>
                    <small>24h change</small>
                    <strong>
                      {metrics.change24hPercent == null
                        ? "—"
                        : Number(metrics.change24hPercent).toLocaleString(
                            document.documentElement.lang,
                            { maximumFractionDigits: 2 },
                          ) + "%"}
                    </strong>
                  </div>
                </div>
              )}
              <p className="contract">Token address · {selected.token}</p>
              <small>Requested {new Date(stamp).toLocaleString()}</small>
              <SignalReport summary={summary} metrics={metrics} refresh={() => investigate(selected)} />
              <div className="checks" aria-label="Source reports">
                {checks.map((c, i) => (
                  <article key={c.name} data-state={c.status}>
                    <div className="checkTitle">
                      {
                        [
                          <Activity />,
                          <Database />,
                          <CheckCircle2 />,
                          <ScanLine />,
                        ][i]
                      }
                      <b>{c.name}</b>
                      <small role="status">{c.status}</small>
                    </div>
                    {c.facts && (
                      <dl>
                        {Object.entries(c.facts)
                          .filter(
                            ([k]) =>
                              ![
                                "lpFee",
                                "totalSupplyRaw",
                                "sampleBalanceRaw",
                              ].includes(k),
                          )
                          .map(([k, v]) => (
                            <React.Fragment key={k}>
                              <dt>{labels[k]}</dt>
                              <dd>
                                {v == null
                                  ? "Unavailable"
                                  : typeof v === "boolean"
                                    ? v
                                      ? "Yes"
                                      : "No"
                                    : String(v)}
                              </dd>
                            </React.Fragment>
                          ))}
                      </dl>
                    )}
                    {c.error && <p>{c.error}</p>}
                    {c.url ? (
                      <a href={c.url} target="_blank" rel="noreferrer">
                        {c.source} source <ExternalLink size={13} />
                      </a>
                    ) : (
                      <p>This pool belongs to {selected.exchange}.</p>
                    )}
                  </article>
                ))}
              </div>
              <section className="brief">
                <small>Market analysis</small>
                <h3>Research summary</h3>
                <p>Interpret the available evidence, liquidity risks and unanswered questions.</p>
                <div className="briefActions">
                  {!ai.busy ? <button className="btn primary" onClick={summarize}
                    disabled={!complete || !checks.some((c) => c.facts)}>Write summary</button>
                    : <button className="btn briefStop" onClick={ai.stop}>Stop response</button>}
                </div>
                {ai.busy ? (
                  <AIOutput ai={ai} />
                ) : (
                  <div className="aiText"><AIAnswer text={note || ai.error} /></div>
                )}
              </section>
            </>
          )}
        </section>
      </div>
    </>
  );
}
