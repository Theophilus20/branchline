import React, { useEffect, useRef, useState } from "react";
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
        doneSignal = false;
      while (!doneSignal) {
        const { value, done } = await reader.read();
        pending += value || "";
        const lines = pending.split(/\r?\n/);
        pending = lines.pop();
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const raw = line.slice(5).trim();
          if (raw === "[DONE]") {
            doneSignal = true;
            break;
          }
          const chunk = JSON.parse(raw);
          if (chunk.error)
            throw Error("The model interrupted its response. Please retry.");
          content += chunk.choices?.[0]?.delta?.content || "";
          if (ref.current === ctrl) O(content);
        }
        if (done) break;
      }
      if (!doneSignal || !content.trim())
        throw Error("The model returned an incomplete answer. Please retry.");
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
    <div className="aiText" role="status">
      {ai.output || "Connecting to the model…"}
    </div>
  );
}
