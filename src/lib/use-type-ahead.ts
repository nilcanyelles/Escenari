"use client";

import { useRef } from "react";
import { normalize } from "@/lib/text";

// Buscar en una llista oberta escrivint el començament d'un nom. Retorna la
// posició trobada i si és l'única que hi encaixa. Lletres seguides s'ajunten
// ("ni" → Nil) i repetir la mateixa lletra passa al següent.
export function useTypeAhead() {
  const state = useRef({ text: "", at: 0, last: -1 });
  return (key: string, labels: string[]): { index: number; only: boolean } | null => {
    const s = state.current, now = Date.now(), k = normalize(key);
    const before = now - s.at < 900 ? s.text : "";
    const find = (q: string) => labels.flatMap((l, i) => (normalize(l).trim().startsWith(q) ? [i] : []));
    let text = before + k, hits = find(text), next = hits[0];
    if (!hits.length) {
      hits = find(k);
      next = before === k ? (hits.find((i) => i > s.last) ?? hits[0]) : hits[0];
      text = k;
    }
    state.current = { text: hits.length ? text : "", at: now, last: next ?? -1 };
    return hits.length ? { index: next, only: hits.length === 1 } : null;
  };
}

// Una lletra o número escrit tal qual, sense cap drecera de teclat.
export function isTyped(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): boolean {
  return e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey;
}
