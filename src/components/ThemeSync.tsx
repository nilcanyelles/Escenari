"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { ALWAYS_DARK, type Theme } from "@/lib/theme";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function applyTheme(theme: Theme, path: string) {
  if (theme === "light" && !ALWAYS_DARK.test(path)) document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
}

// En canviar de pantalla sense recarregar: les que són sempre fosques treuen
// el mode clar, i en sortir-ne torna.
export default function ThemeSync({ theme }: { theme: Theme }) {
  const path = usePathname();
  useIsoLayoutEffect(() => applyTheme(theme, path), [theme, path]);
  return null;
}
