import React from "react";
export default function RouteArt() {
  return (
    <div
      className="routeArt"
      aria-label="Base USDC splits into a STON.fi pool and a TON wallet reserve"
    >
      <svg viewBox="0 0 350 176" aria-hidden="true">
        <defs>
          <pattern
            id="dots"
            width="12"
            height="12"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="6" cy="6" r=".85" fill="#adbaac" opacity=".24" />
          </pattern>
        </defs>
        <rect width="350" height="176" fill="url(#dots)" />
        <g fill="none" strokeWidth="2">
          {[
            "M45 87 H122 C159 87 156 46 195 46 H287",
            "M45 87 H122 C159 87 156 133 195 133 H287",
          ].map((d, i) => (
            <g key={d}>
              <path d={d} stroke={i ? "#728e81" : "#c37954"} />
              <path
                className="flowDash"
                d={d}
                pathLength="100"
                stroke={i ? "#c1f5da" : "#ffc395"}
                strokeDasharray="6 94"
              />
            </g>
          ))}
        </g>
        {[
          [45, 87, "USDC"],
          [287, 46, "Pool"],
          [287, 133, "Reserve"],
        ].map(([x, y, label], i) => (
          <g key={label}>
            <circle
              cx={x}
              cy={y}
              r="16"
              fill="#1d2926"
              stroke={i === 1 ? "#ffae77" : "#91bbab"}
            />
            <circle
              cx={x}
              cy={y}
              r="5"
              fill={i === 1 ? "#ffae77" : "#91bbab"}
            />
            <text
              x={x}
              y={y + 33}
              textAnchor="middle"
              fill="#e3ebe4"
              fontFamily="monospace"
              fontSize="12"
            >
              {label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
