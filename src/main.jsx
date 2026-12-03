import "./baseProvider.js";
import "./polyfills.js";
import "./style.css";
import React from "react";
import { createRoot } from "react-dom/client";
import Desk from "./Desk.jsx";
const url = new URL(location.href);
if (
  url.searchParams.get("studio") === "advanced" ||
  url.pathname.replace(/\/$/, "") === "/research"
) {
  const legacyResearch = url.pathname.startsWith("/research");
  url.pathname = "/";
  url.searchParams.delete("studio");
  url.hash = legacyResearch ? "research" : "treasury";
  history.replaceState(null, "", url);
}
createRoot(document.getElementById("root")).render(<Desk />);
