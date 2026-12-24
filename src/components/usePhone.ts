"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 640px)";
const subscribe = (cb: () => void) => {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

// Pantalla de mòbil, amb la mateixa amplada que fa servir style.css.
export default function usePhone(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
}
