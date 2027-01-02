"use client";

import { useEffect, useRef } from "react";
import { useSearchParams, type useRouter } from "next/navigation";
import { goGroup } from "./band-cookie";
import { toAgency } from "./paths";

// Un paràmetre de l'adreça que obre alguna cosa a la pantalla (?tab=membres,
// ?contacte=<id>, ?factura=<id>: els enllaços del menú del compte, de la cerca
// i de l'ajuda). Anar a la mateixa pantalla amb un altre paràmetre ja la torna a
// muntar i el llegeix; anar a l'adreça exacta on ja ets no fa res a Next.js, i
// per això goTo i openHere ho diuen amb un avís (OPEN_HERE) que useUrlParam també escolta.

export const OPEN_HERE = "escenari:obre";

/** Si l'adreça (amb paràmetres) és exactament on ja ets, avisa la pantalla i torna true. */
export function openHere(href: string): boolean {
  const url = new URL(href, window.location.href);
  if (!url.search || url.pathname + url.search !== window.location.pathname + window.location.search) return false;
  window.dispatchEvent(new CustomEvent(OPEN_HERE, { detail: Object.fromEntries(url.searchParams) }));
  return true;
}

/** router.push, o l'avís si ja hi ets. Un enllaç a l'agència hi passa abans d'anar-hi, si hi ha un grup obert. */
export function goTo(router: ReturnType<typeof useRouter>, href: string): void {
  const agency = toAgency(href);
  if (agency) goGroup("", agency);
  else if (!openHere(href)) router.push(href);
}

export function useUrlParam(name: string, apply: (value: string) => void): void {
  const value = useSearchParams().get(name);
  const latest = useRef(apply);
  useEffect(() => { latest.current = apply; });
  useEffect(() => {
    if (value !== null) latest.current(value);
  }, [value]);
  useEffect(() => {
    const on = (e: Event) => {
      const v = (e as CustomEvent<Record<string, string>>).detail?.[name];
      if (v) latest.current(v);
    };
    window.addEventListener(OPEN_HERE, on);
    return () => window.removeEventListener(OPEN_HERE, on);
  }, [name]);
}
