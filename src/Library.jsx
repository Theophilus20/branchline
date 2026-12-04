/** @jsxRuntime classic */
/** @jsx branchlineElement */
import { h as branchlineElement } from "./localElement.js";
import React, { useState } from "react";
import {
  BookOpen,
  Search,
  LifeBuoy,
  MessageSquare,
  Layers3,
} from "lucide-react";
import { guides, searchGuides } from "./handbook.js";
import { Support as CaseForm } from "./Resources.jsx";
import { AIAnswer, AIOutput, useAssistant } from "./assistant.jsx";
import { translate, usePrefs } from "./preferences.js";
function findGuides(query) {
  const q = query.toLocaleLowerCase().trim();
  if (!q) return guides;
  const localized = guides.filter((g) =>
    [g.title, g.group, g.summary, ...g.sections.flat()].some((s) =>
      translate(s).toLocaleLowerCase().includes(q),
    ),
  );
  return [...new Set([...localized, ...searchGuides(query)])];
}
export const guideUrl = (id) => "/docs/?guide=" + encodeURIComponent(id);
export function Docs() {
  usePrefs();
  const [query, Q] = useState("");
  const selected =
    guides.find(
      (g) => g.id === new URLSearchParams(location.search).get("guide"),
    ) || guides[0];
  const hits = findGuides(query);
  return (
    <>
      <div className="libraryHeading">
        <BookOpen />
        <p>Branchline documentation</p>
        <h1>Product handbook</h1>
        <div>
          Learn how to collect your first payment, review a STON.fi route and
          verify what arrived on-chain.
        </div>
      </div>
      <div className="bookLayout">
        <aside className="bookIndex">
          <label>
            <Search size={18} /> Search the handbook
            <input
              type="search"
              value={query}
              placeholder="Try “partial payment”"
              onChange={(e) => Q(e.target.value)}
            />
          </label>
          {Array.from(new Set(hits.map((g) => g.group))).map((group) => (
            <section key={group}>
              <h2>{group}</h2>
              {hits
                .filter((g) => g.group === group)
                .map((g) => (
                  <a
                    key={g.id}
                    aria-current={g.id === selected.id ? "page" : undefined}
                    href={guideUrl(g.id)}
                  >
                    {g.title}
                  </a>
                ))}
            </section>
          ))}
          {!hits.length && (
            <p>
              No matching guides. <a href="/support/">Ask support</a>
            </p>
          )}
        </aside>
        <article className="bookArticle">
          <small>{selected.group} / Handbook</small>
          <h2>{selected.title}</h2>
          <p className="intro">{selected.summary}</p>
          {selected.sections.map(([h, b]) => (
            <section key={h}>
              <h3>{h}</h3>
              <p>{b}</p>
            </section>
          ))}
          <hr />
          <a
            className="nextGuide"
            href={guideUrl(
              guides[(guides.indexOf(selected) + 1) % guides.length].id,
            )}
          >
            <small>Next guide</small>
            {guides[(guides.indexOf(selected) + 1) % guides.length].title}
          </a>
        </article>
      </div>
    </>
  );
}
export function Help() {
  const [q, Q] = useState(""),
    [history, H] = useState([]);
  const ai = useAssistant();
  async function ask(question) {
    if (!question.trim() || ai.busy) return;
    Q("");
    const matches = findGuides(question).slice(0, 3);
    const turn = { question, matches };
    H([...history, turn]);
    try {
      const answer = await ai.run({
        task: "support",
        question,
        history: history.slice(-4).map((h) => ({
          question: h.question,
          answer: h.answer || h.matches[0]?.summary || "",
        })),
      });
      if (answer) H([...history, { ...turn, answer }]);
    } catch {
      /* Error details appear next to the response. */
    }
  }
  return (
    <>
      <div className="libraryHeading">
        <LifeBuoy />
        <p>Branchline support</p>
        <h1>How can we help?</h1>
        <div>
          Find a guide, ask a follow-up question, or prepare a case for the
          team.
        </div>
      </div>
      <div className="helpLayout">
        <section className="bookArticle">
          <MessageSquare />
          <h2>Ask Branchline</h2>
          <p>
            Ask about a payment, wallet connection or treasury run. Your question
            is sent to our AI service. Share only public details.
          </p>
          {!history.length && (
            <div className="suggestions">
              {[
                "Why is my payment pending?",
                "How do I resume a treasury run?",
                "How can I verify LP credit?",
              ].map((s) => (
                <button key={s} onClick={() => ask(s)}>
                  {s}
                </button>
              ))}
            </div>
          )}
          {history.map((turn, i) => (
            <article className="exchange" key={i}>
              <strong>{turn.question}</strong>
              {turn.answer ? (
                <div className="aiText"><AIAnswer text={turn.answer} /></div>
              ) : i === history.length - 1 && ai.busy ? (
                <AIOutput ai={ai} />
              ) : (
                <p>
                  {turn.matches[0]?.sections[0][1] ||
                    "I couldn't match that question to a guide. Describe the workspace and the last action you took, or prepare a case below."}
                </p>
              )}
              <div className="guideLinks">
                {turn.matches.map((g) => (
                  <a href={guideUrl(g.id)} key={g.id}>
                    {g.title}
                  </a>
                ))}
              </div>
            </article>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(q);
            }}
          >
            <label>
              Your question
              <textarea
                maxLength={1600}
                required
                value={q}
                onChange={(e) => Q(e.target.value)}
                placeholder="What were you trying to do?"
              />
            </label>
            <button className="btn primary" disabled={ai.busy || !q.trim()}>
              Ask support
            </button>
            {ai.busy && (
              <button className="btn" type="button" onClick={ai.stop}>
                Stop
              </button>
            )}
          </form>
          {ai.error && <p role="status">{ai.error}</p>}
        </section>
        <aside className="helpAside">
          <Layers3 />
          <h2>Browse by topic</h2>
          {guides
            .filter((g) =>
              [
                "requests",
                "base",
                "wallets",
                "liquidity",
                "treasury",
                "research",
              ].includes(g.id),
            )
            .map((g) => (
              <a href={guideUrl(g.id)} key={g.id}>
                {g.title}
              </a>
            ))}
          <a href="/docs/">Full product handbook</a>
        </aside>
      </div>
      <div className="teamCase">
        <CaseForm />
      </div>
    </>
  );
}
