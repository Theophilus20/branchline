/** @jsxRuntime classic */
/** @jsx branchlineElement */
import { h as branchlineElement } from "./localElement.js";
import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Search,
  LifeBuoy,
  MessageSquare,
  Layers3,
  ArrowUp,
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
  const transcript = useRef(null);
  useEffect(() => {
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [history, ai.output, ai.error]);
  async function ask(question) {
    if (!question.trim() || ai.busy) return;
    Q("");
    const matches = findGuides(question).slice(0, 3);
    const turn = { id: crypto.randomUUID(), question, matches, answer: null };
    H((current) => [...current, turn]);
    try {
      const answer = await ai.run({
        task: "support",
        question,
        history: history.slice(-4).map((h) => ({
          question: h.question,
          answer: h.answer || h.matches[0]?.summary || "",
        })),
      });
      if (answer) H((current) => current.map((item) => item.id === turn.id ? { ...item, answer } : item));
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
        <section className="bookArticle chatSupport" aria-label="Branchline support chat">
          <div className="chatHeader">
            <span className="chatAvatar" aria-hidden="true"><img src="/brand.svg" alt="" /></span>
            <div><h2>Ask Branchline</h2><p>Help with payments, wallets and treasury</p></div>
            <span className="chatLive"><i /> Here to help</span>
          </div>
          <div className="chatTranscript" ref={transcript} role="log" aria-live="polite" aria-relevant="additions text">
            {!history.length && <div className="chatWelcome">
              <span className="chatWelcomeIcon"><MessageSquare /></span>
              <h3>What can we help with?</h3>
              <p>Ask a question or choose a common topic. Share only public details—never a wallet recovery phrase.</p>
              <div className="chatSuggestions">
                {["Why is my payment pending?", "How do I resume a treasury run?", "How can I verify LP credit?"].map((s) => (
                  <button key={s} type="button" onClick={() => ask(s)}>{s}<span aria-hidden="true">↗</span></button>
                ))}
              </div>
            </div>}
            {history.map((turn, i) => <div className="chatTurn" key={turn.id}>
              <div className="chatMessage chatMessageUser"><span className="chatMessageLabel">You</span><p>{turn.question}</p></div>
              <div className="chatMessage chatMessageAssistant">
                <span className="chatMessageLabel"><img src="/brand.svg" alt="" /> Branchline</span>
                {turn.answer ? <div className="aiText"><AIAnswer text={turn.answer} /></div>
                  : i === history.length - 1 && ai.busy ? <AIOutput ai={ai} />
                  : i === history.length - 1 && ai.error ? <p className="chatError">{ai.error}</p>
                  : <p>Response stopped. You can send your question again.</p>}
                {!!turn.answer && !!turn.matches.length && <div className="chatSources"><span>Related guides</span>{turn.matches.map((g) => <a href={guideUrl(g.id)} key={g.id}>{g.title}</a>)}</div>}
              </div>
            </div>)}
          </div>
          <form className="chatComposer"
            onSubmit={(e) => {
              e.preventDefault();
              ask(q);
            }}
          >
            <label className="chatInputLabel" htmlFor="support-chat-input">Your message</label>
            <div className="chatInputRow"><textarea id="support-chat-input" maxLength={1600} required rows={1}
              value={q} onChange={(e) => Q(e.target.value)} placeholder="Type your question…"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(q); } }} />
              <button className="chatSend" aria-label="Send message" disabled={ai.busy || !q.trim()}><ArrowUp /></button></div>
            <div className="chatComposerFoot"><span>AI answers may be incomplete. Check the related guide.</span>{ai.busy && <button type="button" onClick={ai.stop}>Stop response</button>}</div>
          </form>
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
      <div className="teamCase" id="support-form">
        <CaseForm />
      </div>
    </>
  );
}
