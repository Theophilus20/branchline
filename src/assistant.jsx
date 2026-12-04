import React, { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
export function useAssistant() {
  const [busy, B] = useState(false),
    [output, O] = useState(""),
    [error, E] = useState("");
  const ref = useRef(null);
  useEffect(() => () => ref.current?.abort(), []);
  async function run(payload) {
    ref.current?.abort();
    const ctrl = new AbortController();
    ref.current = ctrl;
    B(true);
    O("");
    E("");
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({...payload,language:document.documentElement.lang}),
        signal: ctrl.signal,
      });
      if (
        !res.ok ||
        !res.headers.get("content-type")?.includes("text/event-stream")
      ) {
        const data = await res.json().catch(() => ({}));
        throw Error(
          data.error ||
            "The AI service is unavailable. You can still use the evidence and guides.",
        );
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = "",
        content = "",
        doneSignal = false,
        finishReason = "";
      const consume = (line) => {
        if (!line.startsWith("data:")) return;
        const raw = line.slice(5).trim();
        if (!raw) return;
        if (raw === "[DONE]") {
          doneSignal = true;
          return;
        }
        const chunk = JSON.parse(raw);
        if (chunk.error) throw Error("The model interrupted its response. Please retry.");
        const choice = chunk.choices?.[0];
        finishReason = choice?.finish_reason || finishReason;
        content += choice?.delta?.content || "";
        if (ref.current === ctrl) O(content);
      };
      while (!doneSignal) {
        const { value, done } = await reader.read();
        pending += value || "";
        const lines = pending.split(/\r?\n/);
        pending = lines.pop();
        for (const line of lines) { consume(line); if (doneSignal) break; }
        if (done) break;
      }
      if (!doneSignal && pending.trim()) consume(pending);
      if (!content.trim())
        throw Error("The model did not return a visible answer. Please retry or choose another model.");
      if (finishReason === "length" || (!doneSignal && !finishReason))
        content += "\n\n*This answer stopped early. Check the source evidence and try again for a complete summary.*";
      return content;
    } catch (e) {
      if (ref.current === ctrl)
        E(ctrl.signal.aborted ? "Response stopped." : e.message);
      throw e;
    } finally {
      if (ref.current === ctrl) {
        B(false);
        ref.current = null;
      }
    }
  }
  return { busy, output, error, run, stop: () => ref.current?.abort() };
}
export function AIOutput({ ai }) {
  return (
    <div className="aiText" role="status" aria-label={ai.output ? undefined : "Preparing an answer"}>
      {ai.output ? <AIAnswer text={ai.output} /> : <span className="chatTyping" aria-hidden="true"><i /><i /><i /></span>}
    </div>
  );
}
export function AIAnswer({ text }) {
  return <ReactMarkdown
    components={{
      a: ({ href, children }) => href?.startsWith("https://")
        ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
        : <span>{children}</span>,
    }}
  >{text || ""}</ReactMarkdown>;
}
