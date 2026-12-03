/** @jsxRuntime classic */
/** @jsx branchlineElement */
import { h as branchlineElement } from "./localElement.js";
import React, { useRef } from "react";
import { Settings2, X } from "lucide-react";
import { languages, usePrefs, setPref } from "./preferences.js";
export default function Settings() {
  const p = usePrefs(),
    ref = useRef(null);
  return (
    <>
      <button
        className="prefsBtn"
        title="Settings"
        aria-label="Settings"
        onClick={() => ref.current.showModal()}
      >
        <Settings2 size={19} />
      </button>
      <dialog ref={ref} className="prefDialog">
        <form method="dialog">
          <h2>Settings</h2>
          <button aria-label="Close settings">
            <X />
          </button>
        </form>
        <label>
          Appearance
          <select
            value={p.theme}
            onChange={(e) => setPref("theme", e.target.value)}
          >
            <option value="system">Use device setting</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label>
          Language
          <select
            value={p.language}
            onChange={(e) => setPref("language", e.target.value)}
          >
            {Object.entries(languages).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="prefCheck">
          <input
            type="checkbox"
            checked={p.automatic}
            onChange={(e) => setPref("automatic", e.target.checked)}
          />
          Automatic research summaries
        </label>
        <p>Create a summary when the selected market’s checks finish.</p>
      </dialog>
    </>
  );
}
