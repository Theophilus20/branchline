import React, { useEffect, useRef } from "react";
// A swept torus knot. Depth sorting and the moving light expose the weave as it turns.
export default function Artwork() {
  const canvas = useRef(null);
  useEffect(() => {
    const el = canvas.current,
      ctx = el.getContext("2d"),
      motion = matchMedia("(prefers-reduced-motion: reduce)");
    let raf,
      visible = true,
      angle = 0,
      last = 0,
      W = 0,
      H = 0;
    const normalize = (v) => {
      const n = Math.hypot(...v);
      return v.map((x) => x / n);
    };
    const cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
    const spine = (t) => [
      (1.37 + 0.53 * Math.cos(3 * t)) * Math.cos(2 * t),
      (1.37 + 0.53 * Math.cos(3 * t)) * Math.sin(2 * t),
      0.74 * Math.sin(3 * t),
    ];
    const points = [],
      N = 216,
      K = 24;
    for (let i = 0; i < N; i++) {
      const t = (2 * Math.PI * i) / N,
        p = spine(t),
        p2 = spine(t + 0.001),
        tangent = normalize(p2.map((x, j) => x - p[j])),
        u = normalize(cross(tangent, [0, 0, 1])),
        v = cross(tangent, u);
      for (let k = 0; k < K; k++) {
        const s = (k * 2 * Math.PI) / K;
        points.push(
          p.map(
            (x, j) => x + 0.255 * (u[j] * Math.cos(s) + v[j] * Math.sin(s)),
          ),
        );
      }
    }
    const frame = (ts) => {
      if (!visible) return;
      if (ts - last > 32 || !last) {
        if (last && !motion.matches)
          angle += Math.min(ts - last, 65) * 0.000052;
        last = ts;
        ctx.clearRect(0, 0, W, H);
        const a = -0.35 + angle,
          b = 0.81 + 0.07 * Math.sin(angle),
          ca = Math.cos(a),
          sa = Math.sin(a),
          cb = Math.cos(b),
          sb = Math.sin(b),
          s = Math.min(W * 0.215, H * 0.55);
        const projected = points.map(([x, y, z]) => {
          const xx = x * ca - z * sa,
            zz = x * sa + z * ca,
            yy = y * cb - zz * sb,
            depth = y * sb + zz * cb;
          return [
            W * 0.55 + (xx * 0.93 - yy * 0.33) * s,
            H * 0.52 + (xx * 0.33 + yy * 0.93) * s * 0.8,
            depth,
          ];
        });
        const faces = [];
        for (let i = 0; i < N; i++)
          for (let k = 0; k < K; k++) {
            const p = i * K + k,
              q = ((i + 1) % N) * K + k,
              r = ((i + 1) % N) * K + ((k + 1) % K),
              o = i * K + ((k + 1) % K);
            faces.push([p, q, r, o, (projected[p][2] + projected[r][2]) / 2]);
          }
        faces.sort((a, b) => a[4] - b[4]);
        ctx.lineWidth = 0.63;
        for (const [p, q, r, o, d] of faces) {
          const l = Math.max(0, Math.min(1, (d + 1.7) / 3.4));
          ctx.beginPath();
          ctx.moveTo(projected[p][0], projected[p][1]);
          for (const j of [q, r, o])
            ctx.lineTo(projected[j][0], projected[j][1]);
          ctx.closePath();
          ctx.fillStyle =
            "rgb(" +
            [32 + Math.round(42 * l), 27 + Math.round(4 * l), 23].join(",") +
            ")";
          ctx.fill();
          ctx.strokeStyle =
            "rgb(" +
            [
              100 + Math.round(155 * l),
              48 + Math.round(89 * l),
              24 + Math.round(43 * l),
            ].join(",") +
            ")";
          ctx.stroke();
        }
      }
      if (!motion.matches) raf = requestAnimationFrame(frame);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const resize = new ResizeObserver(() => {
      W = el.clientWidth;
      H = el.clientHeight;
      const r = Math.min(devicePixelRatio, 1.75);
      el.width = W * r;
      el.height = H * r;
      ctx.setTransform(r, 0, 0, r, 0, 0);
      start();
    });
    resize.observe(el);
    const obs = new IntersectionObserver(([v]) => {
      visible = v.isIntersecting;
      if (visible) start();
      else cancelAnimationFrame(raf);
    });
    obs.observe(el);
    motion.addEventListener("change", start);
    return () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
      obs.disconnect();
      motion.removeEventListener("change", start);
    };
  }, []);
  return <canvas className="knot" ref={canvas} aria-hidden="true" />;
}
