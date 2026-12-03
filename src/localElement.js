import React from "react";
import { translate, usePrefs } from "./preferences.js";
function LocalElement({ tag, attrs, parts }) {
  usePrefs();
  const props = { ...attrs };
  for (const k of ["aria-label", "placeholder", "title", "alt"])
    if (props[k]) props[k] = translate(props[k]);
  if (
    tag === "option" &&
    props.value === undefined &&
    typeof parts[0] === "string"
  )
    props.value = parts[0];
  return React.createElement(tag, props, ...parts.map(translate));
}
export function h(tag, attrs, ...parts) {
  if (
    typeof tag !== "string" ||
    (!parts.some((p) => typeof p === "string") &&
      !["aria-label", "placeholder", "title", "alt"].some((k) => attrs?.[k]))
  )
    return React.createElement(tag, attrs, ...parts);
  const { key, ...properties } = attrs || {};
  return React.createElement(LocalElement, {
    key,
    tag,
    attrs: properties,
    parts,
  });
}
