"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { MouseEvent } from "react";
import Icon from "@/components/Icon";
import { showSoon } from "@/components/Soon";
import { mainTabs, tabAt, type GroupArea, type MainTab, type MyGroup } from "@/lib/my-groups";

// La marca de l'ajuda «?» de cada pestanya (src/lib/help-tasks.ts).
const HELP: Partial<Record<MainTab, string>> = { inici: "grup-tab-inici", equip: "grup-tab-equip", cancons: "grup-tab-cancons" };

// Les pestanyes de l'app: a baix al mòbil i a dalt a l'escriptori (vegeu style.css).
export default function TabBar({ group, all }: { group: MyGroup | null; all: GroupArea }) {
  const path = usePathname(), now = tabAt(path, useSearchParams().get("tab"));
  const open = (e: MouseEvent, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    const to = new URL(href, location.href);
    if (to.pathname !== location.pathname || !to.pathname.endsWith("/grup")) return;
    // Dins del grup ja hi és tot carregat: canviar de secció és instantani.
    e.preventDefault();
    if (to.search !== location.search) window.history.pushState(null, "", href);
    window.scrollTo(0, 0);
  };
  return (
    <nav className={"tabbar" + (group ? "" : " few")} aria-label="Seccions">
      {mainTabs(group, all).map((t) => {
        const on = t.key === now, inside = <><span className="tabbar-ic"><Icon name={t.icon} size={20} />{t.soon && <i><Icon name="lock" size={9} /></i>}</span><b>{t.label}</b></>;
        return t.soon
          ? <button key={t.key} type="button" className="soon" aria-label={`${t.label}: ben aviat`} title="Ben aviat" onClick={() => showSoon(t.label)}>{inside}<em>Ben aviat</em></button>
          : <Link key={t.key} href={t.href} className={on ? "on" : undefined} aria-label={t.label} aria-current={on ? "page" : undefined} data-help={HELP[t.key]} onClick={(e) => open(e, t.href)}>{inside}</Link>;
      })}
    </nav>
  );
}
