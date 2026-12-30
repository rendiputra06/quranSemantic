import React from "react";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Pure React text highlighter that returns ReactNode[] (ZERO dangerouslySetInnerHTML).
 */
export function highlightText(
  text: string,
  terms: string[],
  regexPattern?: string | null
): React.ReactNode[] {
  if (!text) return [text];

  let matcher: RegExp | null = null;

  if (regexPattern) {
    try {
      matcher = new RegExp(`(${regexPattern})`, "gi");
    } catch {
      return [text];
    }
  } else {
    const cleanTerms = terms
      .map((t) => t.trim())
      .filter((t) => t.length > 0)
      .sort((a, b) => b.length - a.length);
    if (cleanTerms.length === 0) return [text];
    const union = cleanTerms.map(escapeRegExp).join("|");
    matcher = new RegExp(`(${union})`, "gi");
  }

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;
  let guard = 0;

  while ((match = matcher.exec(text)) !== null && guard < 200) {
    guard += 1;
    if (match[0].length === 0) {
      matcher.lastIndex += 1;
      continue;
    }
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    nodes.push(
      React.createElement(
        "mark",
        { key: `hl-${keyCounter++}`, className: "search-highlight" },
        match[0]
      )
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [text];
}

