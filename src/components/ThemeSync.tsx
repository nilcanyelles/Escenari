"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { BAR_COLOR, type Theme } from "@/lib/theme";
import { ALWAYS_DARK } from "@/lib/paths";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function applyTheme(theme: Theme, path: string) {
  const light = theme === "light" && !ALWAYS_DARK.test(path);
  if (light) document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR_COLOR[light ? "light" : "dark"]);
}

// En canviar de pantalla sense recarregar: les que són sempre fosques treuen
// el mode clar, i en sortir-ne torna.
export default function ThemeSync({ theme }: { theme: Theme }) {
  const path = usePathname();
  useIsoLayoutEffect(() => applyTheme(theme, path), [theme, path]);
  return null;
}
