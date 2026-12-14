"use client";
import { useLayoutEffect, useRef } from "react";

// Counts a formatted figure ("₹1,800.00", "22", "36%") up from zero when it
// first shows, and from the old figure to the new one when it changes (live
// refresh). It only rewrites React's own text node while it runs and ends on
// the exact text React rendered; screen readers get the final value at once.
const NUMBER = /\d[\d,]*(?:\.\d+)?/;
const DURATION = 900;
const ease = (t) => 1 - Math.pow(1 - t, 3);

function parse(text) {
  const match = typeof text === "string" ? text.match(NUMBER) : null;
  if (!match) return null;
  const digits = match[0];
  const decimals = digits.includes(".") ? digits.split(".")[1].length : 0;
  return {
    value: Number(digits.replace(/,/g, "")),
    before: text.slice(0, match.index),
    after: text.slice(match.index + digits.length),
    decimals,
    grouped: digits.includes(","),
  };
}

function format(n, { before, after, decimals, grouped }) {
  const body = grouped
    ? n.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    : n.toFixed(decimals);
  return before + body + after;
}

export default function AnimatedNumber({ value, className }) {
  const ref = useRef(null);
  const shown = useRef(null);

  useLayoutEffect(() => {
    const node = ref.current?.firstChild;
    const target = parse(value);
    const from = shown.current ?? 0;
    if (!node || node.nodeType !== Node.TEXT_NODE || !target) return;
    shown.current = target.value;
    if (from === target.value || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame;
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / DURATION);
      node.nodeValue = t < 1 ? format(from + (target.value - from) * ease(t), target) : value;
      if (t < 1) frame = requestAnimationFrame(step);
    };
    node.nodeValue = format(from, target);
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  if (typeof value !== "string") return value;
  return (
    <>
      <span ref={ref} className={className} aria-hidden="true">
        {value}
      </span>
      <span className="sr-only">{value}</span>
    </>
  );
}
