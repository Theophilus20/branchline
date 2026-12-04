/** @jsxRuntime classic */
/** @jsx branchlineElement */
import { h as branchlineElement } from "./localElement.js";
import React, { useState, useEffect } from "react";
import {
  BookOpen,
  LifeBuoy,
  Send,
  Download,
  MessagesSquare,
  SlidersHorizontal,
  Wallet,
  Layers3,
  ShieldCheck,
} from "lucide-react";
import { compile, sourceFor, defaults, display, withFundingAmount } from "./engine.js";
import { priceRun } from "./runtime.js";
import { get, put, saveEvent } from "./store.js";
const contactDefaults = { X: "", Instagram: "", Telegram: "", support: "" };
let contactRequest;
function useContacts() {
  const [value, V] = useState(contactDefaults);
  useEffect(() => {
    let active = true;
    contactRequest ??= fetch("/contact.json")
      .then((r) => r.json())
      .then((c) =>
        Object.fromEntries(
          Object.keys(contactDefaults).map((k) => [
            k,
            k === "support"
              ? /^[^\s@?&#]+@[^\s@?&#]+\.[a-z]+$/i.test(c[k])
                ? c[k]
                : ""
              : /^https:\/\//.test(c[k])
                ? c[k]
                : "",
          ]),
        ),
      )
      .catch(() => contactDefaults);
    contactRequest.then((c) => {
      if (active) V(c);
    });
    return () => {
      active = false;
    };
  }, []);
  return value;
}
export function SiteFooter() {
  const contacts = useContacts();
  const [notice, N] = useState("");
  return (
    <footer className="sitefoot">
      <div className="footgrid">
        <div>
          <a href="/#payments" className="brand">
            <img src="/brand.svg" alt="" />
            Branchline
          </a>
          <p>Payments and liquidity on TON.</p>
        </div>
        <section>
          <h3>Product</h3>
          <a href="/#payments">Payment requests</a>
          <a href="/#liquidity">Liquidity pools</a>
          <a href="/#treasury">Treasury</a>
          <a href="/#research">Token Research</a>
        </section>
        <section>
          <h3>Resources</h3>
          <a href="/docs/">Documentation</a>
          <a href="/support/">Support center</a>
        </section>
      </div>
      <div className="footbase">
        <small>© {new Date().getFullYear()} {"Branchline. All rights reserved."}</small>
        <nav className="footlegal" aria-label="Legal">
          <a href="/privacy/">Privacy Policy</a>
          <a href="/terms/">Terms &amp; Conditions</a>
        </nav>
        <div className="socials">
          {[
            [
              "X",
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  d="M4 3h4l12 18h-4zM20 3l-7 8M4 21l7-8"
                />
              </svg>,
            ],
            [
              "Instagram",
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <rect x="3" y="3" width="18" height="18" rx="5" />
                <circle cx="12" cy="12" r="4.25" />
                <circle
                  cx="17.6"
                  cy="6.5"
                  r="1.15"
                  fill="currentColor"
                  stroke="none"
                />
              </svg>,
            ],
            ["Telegram", <Send />],
          ].map(([k, i]) =>
            contacts[k] ? (
              <a
                key={k}
                href={contacts[k]}
                aria-label={k}
                target="_blank"
                rel="noreferrer"
              >
                {i}
              </a>
            ) : (
              <button
                key={k}
                title={k}
                aria-label={k}
                onClick={() =>
                  N("The official " + k + " link will be added here.")
                }
              >
                {i}
              </button>
            ),
          )}
        </div>
      </div>
      {notice && <p role="status">{notice}</p>}
    </footer>
  );
}
const supportTopics = [
  "Payment status",
  "Wallet connection",
  "Liquidity or treasury",
  "Other question",
];
export function Support() {
  const [topic, T] = useState(supportTopics[0]),
    [body, B] = useState(""),
    [email, setEmail] = useState(""),
    [pending, setPending] = useState(false),
    [submitted, setSubmitted] = useState(false),
    [error, setError] = useState("");
  const attempt = React.useRef(null);
  const challenge = React.useRef(null);
  const widget = React.useRef(null);
  const [verification, setVerification] = useState("");
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

  useEffect(() => {
    if (!siteKey) return;
    let active = true;
    const render = () => {
      if (!active || !challenge.current || !window.turnstile || widget.current) return;
      widget.current = window.turnstile.render(challenge.current, {
        sitekey: siteKey,
        theme: "auto",
        callback: setVerification,
        "expired-callback": () => setVerification(""),
        "error-callback": () => setVerification(""),
      });
    };
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = render;
    document.head.appendChild(script);
    render();
    return () => {
      active = false;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
      script.remove();
    };
  }, [siteKey]);

  async function submit(e) {
    e.preventDefault();
    if (pending || !body.trim()) return;
    if (siteKey && !verification) {
      setError("Please complete the security check before sending.");
      return;
    }
    setPending(true);
    setError("");
    setSubmitted(false);
    const fields = JSON.stringify({ topic, email: email.trim(), message: body.trim() });
    if (attempt.current?.fields !== fields)
      attempt.current = { fields, id: crypto.randomUUID() };

    try {
      const response = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...JSON.parse(fields), id: attempt.current.id, turnstileToken: verification }),
      });
      const result = await response.json();
      if (!response.ok || !result.sent) {
        if (response.status === 503)
          throw new Error("Email support is being set up. Please try again later.");
        if (response.status === 403)
          throw new Error("We couldn't verify this request. Reload the page and try again.");
        throw new Error("We couldn't send your request. Please try again later.");
      }
      setSubmitted(true);
      B("");
      setEmail("");
      attempt.current = null;
    } catch (error) {
      setError(error.message || "We couldn't complete your request. Please try again later.");
    } finally {
      setPending(false);
      if (siteKey && widget.current && window.turnstile) window.turnstile.reset(widget.current);
      setVerification("");
    }
  }

  return (
    <section className="panel deskpanel resource">
      <MessagesSquare />
      <h2>Contact the team</h2>
      <p>Need more help? Send us a message and we’ll reply by email.</p>
      <form onSubmit={submit}>
        <fieldset disabled={pending} className="support-fields">
          <label>
            Topic
            <select value={topic} onChange={(e) => T(e.target.value)}>
              {supportTopics.map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          <label>
            Reply email
            <input type="email" autoComplete="email" required maxLength={254}
              value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          </label>
          <label>
            How can we help?
            <textarea required maxLength={1800} value={body} onChange={(e) => B(e.target.value)}
              placeholder="Tell us what you need help with. Include a transaction hash or error message if relevant." />
          </label>
          <p className="supportPrivacyNote">For your security, do not include recovery phrases or private keys.</p>
          {siteKey && <div ref={challenge} aria-label="Security check" />}
          <button className="btn primary"><Send />{pending ? "Sending…" : "Send request"}</button>
        </fieldset>
      </form>
      {submitted && <p role="status">Request sent. Check your inbox for confirmation.</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}
export function Treasury({ onReview, onQuote }) {
  const [p, P] = useState(defaults),
    [result, R] = useState(null),
    [busy, B] = useState(false),
    [error, E] = useState("");
  useEffect(() => {
    get("draft", "current").then((v) => {
      if (v) P(withFundingAmount(v, v.amount));
    });
  }, []);
  const field = (k, v) => {
    P(k === "amount" ? withFundingAmount(p, v) : { ...p, [k]: v });
    R(null);
    E("");
  };
  return (
    <div className="deskcols treasury">
      <form
        className="panel deskpanel"
        onSubmit={async (e) => {
          e.preventDefault();
          B(true);
          E("");
          try {
            const plan = compile(sourceFor(p)),
              id = crypto.randomUUID(),
              sim = await priceRun(plan, id),
              created = Date.now();
            await put("draft", "current", p);
            R(
              await saveEvent(
                {
                  id,
                  created,
                  events: [],
                  plan,
                  sim,
                  deadline: created + Number(p.deadline) * 60000,
                },
                "Simulated",
                "Treasury allocation priced.",
              ),
            );
            await onQuote();
          } catch (x) {
            E(x.message);
          } finally {
            B(false);
          }
        }}
      >
        <div className="secticon">
          <SlidersHorizontal />
        </div>
        <h2>Plan your allocation</h2>
        <p>
          Move USDC from Base to TON. Choose how much goes into liquidity and
          how much stays in your wallet.
        </p>
        <fieldset disabled={busy}>
          <label>
            Funding amount · USDC on Base
            <input
              required
              inputMode="decimal"
              value={p.amount}
              onChange={(e) => field("amount", e.target.value)}
            />
          </label>
          <label>
            Pool allocation · {p.liquidity}%
            <input
              type="range"
              min="1"
              max="99"
              value={p.liquidity}
              onChange={(e) => field("liquidity", e.target.value)}
            />
          </label>
          <div className="splitbar">
            <i style={{ width: p.liquidity + "%" }} />
          </div>
          <div className="splitlegend">
            <span>Pool {p.liquidity}%</span>
            <span>Reserve {+(100 - p.liquidity).toFixed(2)}%</span>
          </div>
          <details>
            <summary>Fees and limits</summary>
            {[
              ["slippage", "Pool slippage (%)"],
              ["fee", "Maximum protocol fee (USD₮)"],
              ["deadline", "Approval window (minutes)"],
            ].map(([k, l]) => (
              <label key={k}>
                {l}
                <input
                  value={p[k]}
                  onChange={(e) => field(k, e.target.value)}
                />
              </label>
            ))}
          </details>
          <button className="btn primary" disabled={busy}>
            {busy ? "Fetching live quote…" : "Get live quote"}
          </button>
        </fieldset>
        {error && <p className="error">{error}</p>}
      </form>
      <section className="panel deskpanel routecard">
        <div className="secticon">
          <Layers3 />
        </div>
        <h2>Where your funds go</h2>
        <div className="routeitem">
          <Wallet />
          <div>
            <b>Omniston swap</b>
            <p>{p.amount || "0"} USDC on Base to USD₮ on TON</p>
          </div>
        </div>
        <div className="routeitem">
          <Layers3 />
          <div>
            <b>STON.fi liquidity pool</b>
            <p>
              {result
                ? display(result.sim.allocation.liquidity) + " USD₮ estimated"
                : p.liquidity + "% of the settled output"}
            </p>
          </div>
        </div>
        <div className="routeitem">
          <ShieldCheck />
          <div>
            <b>Your wallet reserve</b>
            <p>
              {result
                ? display(result.sim.allocation.reserve) + " USD₮ estimated"
                : +(100 - p.liquidity).toFixed(2) + "% retained as USD₮"}
            </p>
          </div>
        </div>
        {result && (
          <button className="btn charcoal" onClick={() => onReview(result)}>
            Review quote and approvals
          </button>
        )}
      </section>
    </div>
  );
}
