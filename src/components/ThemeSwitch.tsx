"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname } from "next/navigation";
import Icon from "@/components/Icon";
import { applyTheme } from "@/components/ThemeSync";
import { setThemeAction } from "@/app/theme-actions";
import type { Theme } from "@/lib/theme";

const OPTIONS: { value: Theme; label: string; icon: "moon" | "sun" }[] = [
  { value: "dark", label: "Fosc", icon: "moon" },
  { value: "light", label: "Clar", icon: "sun" },
];

// Mode fosc / mode clar, al peu del perfil personal. Canvia a l'instant i es
// recorda en aquest aparell.
export default function ThemeSwitch() {
  const path = usePathname();
  const [theme, setTheme] = useState<Theme>("dark");
  useEffect(() => { if (document.documentElement.dataset.theme === "light") setTheme("light"); }, []);
  const [, start] = useTransition();

  function choose(next: Theme) {
    if (next === theme) return;
    setTheme(next);
    applyTheme(next, path);
    start(() => setThemeAction(next));
  }

  return (
    <div className="theme-switch" role="group" aria-labelledby="theme-switch-label">
      <span id="theme-switch-label" className="theme-switch-label">Aparença</span>
      <div className="cd-seg theme-switch-seg">
        {OPTIONS.map((o) => (
          <button key={o.value} type="button" aria-pressed={theme === o.value}
            className={"cd-seg-btn" + (theme === o.value ? " on" : "")} onClick={() => choose(o.value)}>
            <Icon name={o.icon} /> {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
