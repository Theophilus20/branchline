import React, { useState, useRef, useEffect } from "react";
import {
  GitFork,
  GitBranch,
  Code2,
  Minus,
  Plus,
  Maximize,
  Minimize,
  Focus,
  Box,
  Landmark,
  Layers3,
  MousePointer2,
  Check,
  Copy,
} from "lucide-react";
export const info = {
  source: {
    label: "Funding source",
    type: "INPUT",
    sub: "USDC on Base",
    color: "blue",
  },
  swap: {
    label: "Cross-chain swap",
    type: "SWAP",
    sub: "Omniston",
    color: "violet",
  },
  liquidity: {
    label: "Provide liquidity",
    type: "LIQUIDITY",
    sub: "STON.fi",
    color: "orange",
  },
  reserve: {
    label: "Treasury reserve",
    type: "RESERVE",
    sub: "TON wallet",
    color: "green",
  },
};
export function Token({ id, size = 30 }) {
  return (
    <span className={"token " + id} style={{ width: size, height: size }}>
      {id === "source" ? (
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <circle cx="16" cy="16" r="13.4" fill="#2774d6" />
          <path
            d="M11 6.7a10.2 10.2 0 0 0 0 18.6m10-18.6a10.2 10.2 0 0 1 0 18.6M19.5 12.3c-.5-2.8-7.5-3.5-7.5.5 0 4.8 8.4 1.7 8 6.7-.3 3.8-8.3 4-8.6 0m4.7-11.1v2.1m0 11.4v2.2"
            stroke="white"
            fill="none"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      ) : id === "swap" ? (
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            transform="rotate(-32 16 16)"
          >
            <ellipse cx="16" cy="16" rx="12" ry="7.4" />
            <ellipse cx="16" cy="16" rx="7.7" ry="12" />
          </g>
        </svg>
      ) : id === "liquidity" ? (
        <Layers3 size={size * 0.65} />
      ) : (
        <Landmark size={size * 0.62} />
      )}
    </span>
  );
}
const places = {
  source: [38, 100],
  swap: [273, 100],
  liquidity: [534, 29],
  reserve: [534, 174],
};
export default function Graph({
  p,
  selected,
  select,
  source,
  setSource,
  onCompile,
  sourceError,
  view,
  setView,
}) {
  const [zoom, Z] = useState(1),
    [full, F] = useState(false),
    [w, W] = useState(800),
    [copied, C] = useState(false);
  const board = useRef(null);
  useEffect(() => {
    if (!board.current) return;
    const ro = new ResizeObserver(([r]) => W(r.contentRect.width));
    ro.observe(board.current);
    return () => ro.disconnect();
  }, [view, full]);
  useEffect(() => {
    const esc = (e) => {
      if (e.key === "Escape") F(false);
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  const compact = w < 545;
  const [layout, Layout] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("branchline-canvas")) || places;
    } catch {
      return places;
    }
  });
  const drag = useRef(null);
  const positions = compact
    ? {
        source: [12, 24],
        swap: [222, 24],
        liquidity: [12, 175],
        reserve: [222, 175],
      }
    : layout;
  const paths = compact
    ? [
        "M187 66H222",
        "M309 108V133Q309 143 299 143H109Q99 143 99 153V175",
        "M309 108V175",
      ]
    : [
        ["source", "swap"],
        ["swap", "liquidity"],
        ["swap", "reserve"],
      ].map(([a, b]) => {
        const x = positions[a][0] + 175,
          y = positions[a][1] + 42,
          xx = positions[b][0],
          yy = positions[b][1] + 42,
          mid = (x + xx) / 2;
        return (
          "M" +
          x +
          " " +
          y +
          "C" +
          mid +
          " " +
          y +
          " " +
          mid +
          " " +
          yy +
          " " +
          xx +
          " " +
          yy
        );
      });
  function down(e, id) {
    if (compact) return;
    drag.current = { id, x: e.clientX, y: e.clientY, origin: positions[id] };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e) {
    const d = drag.current;
    if (!d) return;
    const x = Math.round(
        Math.max(5, Math.min(564, d.origin[0] + (e.clientX - d.x) / scale)),
      ),
      y = Math.round(
        Math.max(4, Math.min(194, d.origin[1] + (e.clientY - d.y) / scale)),
      );
    Layout((v) => ({ ...v, [d.id]: [x, y] }));
  }
  function up() {
    if (drag.current) {
      drag.current = null;
      try {
        localStorage.setItem("branchline-canvas", JSON.stringify(layout));
      } catch {}
    }
  }
  const sceneWidth = compact ? 410 : 744;
  const scale = compact
    ? Math.min(w / 410, 1.15) * zoom
    : Math.max(0.72, Math.min(w / 744, full ? 1.7 : 1.25)) * zoom;
  return (
    <section className={"panel graph-panel " + (full ? "expanded" : "")}>
      <div className="panel-heading">
        <h2>
          <GitFork />
          Workflow canvas
        </h2>
        <div className="seg">
          <button
            className={view === "graph" ? "sel" : ""}
            onClick={() => setView("graph")}
          >
            <GitBranch />
            Graph
          </button>
          <button
            className={view === "code" ? "sel" : ""}
            onClick={() => setView("code")}
          >
            <Code2 />
            Source
          </button>
        </div>
      </div>
      {view === "graph" ? (
        <>
          <div className="board" ref={board}>
            <div
              className="diagramwrap"
              style={{
                width: sceneWidth * scale,
                minWidth: "100%",
                height: Math.max(285, 286 * scale),
              }}
            >
              <div
                className="diagram"
                style={{
                  width: sceneWidth,
                  transform: "translate(-50%, -50%) scale(" + scale + ")",
                }}
              >
                <svg
                  className="wires"
                  viewBox={"0 0 " + sceneWidth + " 282"}
                  aria-hidden="true"
                >
                  <defs>
                    <pattern
                      id="flow"
                      width="8"
                      height="8"
                      patternUnits="userSpaceOnUse"
                    />
                  </defs>
                  {paths.map((d, i) => (
                    <g key={i}>
                      <path d={d} className="wire" />
                      <path
                        d={d}
                        className="signal"
                        style={{ animationDelay: i * -0.8 + "s" }}
                      />
                    </g>
                  ))}
                </svg>
                {Object.entries(info).map(([id, n]) => (
                  <button
                    key={id}
                    className={
                      "node " + (id === selected ? "chosen " : "") + n.color
                    }
                    style={{ left: positions[id][0], top: positions[id][1] }}
                    onPointerDown={(e) => down(e, id)}
                    onPointerMove={move}
                    onPointerUp={up}
                    onPointerCancel={up}
                    onClick={() => select(id)}
                  >
                    <span className="node-type">
                      <i />
                      {n.type}
                    </span>
                    <span className="node-content">
                      <Token id={id} size={27} />
                      <strong>{n.label}</strong>
                    </span>
                    <small>
                      {id === "source"
                        ? Number(p.amount).toLocaleString() + " USDC"
                        : id === "swap"
                          ? "Base → TON"
                          : id === "liquidity"
                            ? p.liquidity + "% · TON / USD₮"
                            : (100 - Number(p.liquidity))
                                .toFixed(2)
                                .replace(/\.?0+$/, "") + "% · USD₮"}
                    </small>
                    {id !== "source" && <i className="port left" />}
                    {["source", "swap"].includes(id) && (
                      <i className="port right" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="canvas-foot">
            <span>
              <MousePointer2 size={13} /> Select a node to inspect
            </span>
            <div className="zoom">
              <button
                title="Zoom out"
                aria-label="Zoom out"
                onClick={() => Z(Math.max(0.7, zoom - 0.1))}
              >
                <Minus />
              </button>
              <span>{Math.round(zoom * 100)}%</span>
              <button
                title="Zoom in"
                aria-label="Zoom in"
                onClick={() => Z(Math.min(1.6, zoom + 0.1))}
              >
                <Plus />
              </button>
              <i />
              <button
                title="Reset zoom"
                aria-label="Reset zoom"
                onClick={() => {
                  Z(1);
                  Layout(places);
                  localStorage.removeItem("branchline-canvas");
                }}
              >
                <Focus />
              </button>
              <button
                title="Expand canvas"
                aria-label="Toggle expanded canvas"
                onClick={() => F(!full)}
              >
                {full ? <Minimize /> : <Maximize />}
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="source">
          <textarea
            spellCheck="false"
            aria-label="Workflow source code"
            value={source}
            onChange={(e) => setSource(e.target.value)}
          />
          {sourceError && <p role="alert">{sourceError}</p>}
          <div>
            <button
              className="btn"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(source);
                  C(true);
                  setTimeout(() => C(false), 1300);
                } catch {
                  C(false);
                }
              }}
            >
              {copied ? <Check /> : <Copy />}Copy
            </button>
            <button className="btn charcoal" onClick={onCompile}>
              Compile source
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
