import React from "react";
const variants = {
  Payments: [-28, 22, 1],
  Swap: [18, -22, -1],
  Liquidity: [35, 30, 1],
  Portfolio: [-14, -35, 1],
  Treasury: [18, 40, -1],
  Research: [30, -8, -1],
};
export default function MotionArt({ section }) {
  const [roll, tilt, dir] = variants[section] || variants.Payments;
  return (
    <div className={"motionArt art" + section} aria-hidden="true">
      <div
        className="sculpture"
        style={{ "--roll": roll + "deg", "--tilt": tilt + "deg" }}
      >
        {Array.from({ length: 15 }, (_, i) => (
          <i key={i} style={{ "--slice": i, "--twist": dir * i * 4 + "deg" }} />
        ))}
      </div>
    </div>
  );
}
