import { useSyncExternalStore } from "react";
const key = "branchline-preferences-v1";
export const languages = {
  en: "English",
  "zh-CN": "简体中文",
  ru: "Русский",
  uk: "Українська",
  ja: "日本語",
  ko: "한국어",
  es: "Español",
  fr: "Français",
};
let prefs = { theme: "system", language: "en", automatic: false };
try {
  Object.assign(prefs, JSON.parse(localStorage.getItem(key) || "{}"));
} catch {}
let dict = {},
  generation = 0;
const listeners = new Set(),
  media = matchMedia("(prefers-color-scheme: dark)");
function appearance() {
  document.documentElement.dataset.theme =
    prefs.theme === "system" ? (media.matches ? "dark" : "light") : prefs.theme;
  document.documentElement.lang = prefs.language;
}
appearance();
media.addEventListener("change", () => {
  appearance();
  prefs = { ...prefs };
  listeners.forEach((f) => f());
});
export function setPref(name, value) {
  prefs = { ...prefs, [name]: value };
  try {
    localStorage.setItem(key, JSON.stringify(prefs));
  } catch {}
  appearance();
  listeners.forEach((f) => f());
  if (name === "language") loadLanguage();
}
export const usePrefs = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => prefs,
  );
async function loadLanguage() {
  const id = ++generation,
    lang = prefs.language;
  dict = {};
  if (lang !== "en" && languages[lang]) {
    try {
      const res = await fetch("/languages/" + lang + ".json");
      if (!res.ok) throw Error();
      const messages = await res.json();
      if (id !== generation) return;
      dict = messages;
    } catch {
      if (id !== generation) return;
      setPref("language", "en");
      return;
    }
  }
  prefs = { ...prefs };
  listeners.forEach((f) => f());
}
export function translate(s) {
  if (typeof s !== "string") return s;
  const k = s.trim();
  return Object.hasOwn(dict, k) ? s.replace(k, () => dict[k]) : s;
}
loadLanguage();
