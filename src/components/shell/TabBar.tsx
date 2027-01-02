"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type CSSProperties, type MouseEvent } from "react";
import Icon from "@/components/Icon";
import { showSoon } from "@/components/Soon";
import type { TabSlides } from "@/components/shell/slides";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { mainTabs, rootTab, tabAt, type MainTab, type TabLink, type Where } from "@/lib/my-groups";
import { SLIDE_MS } from "@/lib/pager";
import { sameScreen } from "@/lib/paths";

// La marca de l'ajuda «?» de cada pestanya (src/lib/help-tasks.ts).
const HELP: Partial<Record<MainTab, string>> = { inici: "grup-tab-inici", equip: "grup-tab-equip", cancons: "grup-tab-cancons", grups: "agencia-tab-grups" };
const MANY = 6, grow = (tabs: unknown[]) => (tabs.length > MANY ? 1.1 : 0.8); // quant més ampla és l'activa, al mòbil (style.css: .tabbar > a)
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const phone = () => window.matchMedia("(max-width: 899px)").matches;

// Les pestanyes de l'app: a baix al mòbil i a dalt a l'escriptori (vegeu style.css). El fons de
// l'activa és una sola peça (.tab-pill) que va d'una a l'altra: seguint el dit quan es llisca la
// pantalla (shell/slides.ts), sola quan es toca, o arrossegant-la des del menú mateix.
export default function TabBar({ where, slides, onPlace }: {
  where: Where; slides: TabSlides | null;
  onPlace: (here: MainTab | null, within: MainTab | null) => void; // on s'és, tan bon punt hi és
}) {
  const path = usePathname(), now = tabAt(path), tabs = mainTabs(where), group = where && where !== "agencia" ? where : null, here = rootTab(tabs, path)?.key ?? null;
  const nav = useRef<HTMLElement>(null), pill = useRef<HTMLSpanElement>(null), at = useRef<number | null>(null);
  const live = useRef<{ tabs: TabLink[]; now: MainTab | null; slides: TabSlides | null }>({ tabs, now, slides });
  live.current = { tabs, now, slides };

  // Pinta el menú entre dues pestanyes: f, de 0 (la primera) a 1 (la segona).
  const paint = useRef((l: number, r: number, f: number) => {
    const el = nav.current, p = pill.current;
    if (!el || !p) return;
    const items = [...el.querySelectorAll<HTMLElement>(":scope > :not(.tab-pill)")], a = items[l], b = items[r];
    el.dataset.put = "";
    p.style.opacity = a ? "1" : "0";
    items.forEach((t, i) => t.style.setProperty("--a", String(clamp(l === r ? (i === l ? 1 : 0) : i === l ? 1 - f : i === r ? f : 0, 0, 1))));
    if (!a || !b) return;
    let x: number, w: number;
    const GROW = grow(items);
    if (phone()) { // l'amplada de cada una canvia amb l'activa, però la peça sempre fa el mateix
      const u = a.offsetWidth / (1 + GROW * (l === r ? 1 : 1 - f)), end = b.offsetLeft - (l === r ? 0 : GROW * (1 - f) * u);
      w = u * (1 + GROW);
      x = l === r ? a.offsetLeft + f * u : mix(a.offsetLeft, end, f);
    } else { x = mix(a.offsetLeft, b.offsetLeft, f) + (l === r ? f * 60 : 0); w = mix(a.offsetWidth, b.offsetWidth, f); }
    p.style.width = w + "px";
    p.style.transform = `translate3d(${x}px,0,0)`;
  }).current;
  const rest = useRef(() => {
    const { tabs, now, slides } = live.current, i = tabs.findIndex((t) => t.key === now);
    if (at.current === null && !slides?.busy) paint(i, i, 0);
  }).current;

  useIsomorphicLayoutEffect(() => {
    onPlace(here, now);
    slides?.arrived();
    rest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, group?.id, slides]);
  useEffect(() => slides?.watch((L, R, f) => {
    if (at.current !== null) return; // la porta el dit
    const { tabs } = live.current, i = (k: MainTab) => tabs.findIndex((t) => t.key === k);
    paint(i(L), i(R), f);
  }), [slides, paint]);
  useEffect(() => {
    const ro = new ResizeObserver(rest);
    ro.observe(nav.current!);
    void document.fonts?.ready.then(rest);
    return () => ro.disconnect();
  }, [rest]);

  // Arrossegar el dit per sobre del menú: la peça el segueix i s'obre la pestanya on es deixa.
  // Les que porten cadenat són al final i no s'hi arriba.
  useEffect(() => {
    const el = nav.current!;
    let on: "" | "wait" | "side" = "", id = 0, x0 = 0, to = 0, raf = 0, skip = -1e9;
    const max = () => live.current.tabs.filter((t) => !t.soon).length - 1;
    const put = (p: number) => { at.current = p; const l = clamp(Math.floor(p), 0, live.current.tabs.length - 1), r = Math.min(l + 1, live.current.tabs.length - 1); paint(l, r, r === l ? 0 : p - l); };
    const follow = () => {
      if (on !== "side" || at.current === null) return;
      if (Math.abs(to - at.current) > 0.004) put(mix(at.current, to, 0.45));
      raf = requestAnimationFrame(follow);
    };
    const down = (e: PointerEvent) => { if (e.button || !phone() || on) return; on = "wait"; id = e.pointerId; x0 = e.clientX; };
    const move = (e: PointerEvent) => {
      if (!on || e.pointerId !== id) return;
      const css = getComputedStyle(el), left = parseFloat(css.paddingLeft), n = live.current.tabs.length, GROW = grow(live.current.tabs);
      const u = (el.clientWidth - left - parseFloat(css.paddingRight)) / (n + GROW), t = (e.clientX - el.getBoundingClientRect().left - left) / u - (1 + GROW) / 2;
      if (on === "wait") {
        if (Math.abs(e.clientX - x0) < 7) return;
        on = "side";
        el.setPointerCapture(id);
        const i = live.current.tabs.findIndex((x) => x.key === live.current.now);
        cancelAnimationFrame(raf);
        put(at.current ?? (i < 0 ? clamp(t, 0, max()) : i));
        raf = requestAnimationFrame(follow);
      }
      to = clamp(t < 0 ? t / 4 : t > max() ? max() + (t - max()) / 4 : t, 0, max() + 0.12);
    };
    const up = (e: PointerEvent) => {
      if (!on || e.pointerId !== id) return;
      const was = on, { tabs, now, slides } = live.current;
      on = "";
      if (was !== "side" || at.current === null) return;
      cancelAnimationFrame(raf);
      skip = performance.now();
      const own = tabs.findIndex((t) => t.key === now), i = e.type === "pointercancel" ? Math.max(0, own) : clamp(Math.round(to), 0, max()), from = at.current, t0 = performance.now();
      if (i !== own && !slides?.tap(tabs[i].key)) el.querySelectorAll<HTMLElement>(":scope > :not(.tab-pill)")[i]?.click();
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const settle = (n: number) => {
        if (on === "side") return;
        const s = calm ? 1 : clamp((n - t0) / SLIDE_MS, 0, 1);
        put(mix(from, i, 1 - (1 - s) ** 3));
        if (s < 1) raf = requestAnimationFrame(settle); else at.current = null;
      };
      raf = requestAnimationFrame(settle);
    };
    const click = (e: Event) => { if ((e as globalThis.MouseEvent).isTrusted && performance.now() - skip < 80) { e.preventDefault(); e.stopPropagation(); } };
    el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("click", click, true);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
      el.removeEventListener("click", click, true);
    };
  }, [paint]);

  const open = (e: MouseEvent, t: TabLink) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    if (slides?.tap(t.key)) { e.preventDefault(); return; }
    const to = new URL(t.href, location.href);
    if (!sameScreen(to.pathname, location.pathname, !!group)) return;
    // Dins del grup ja hi és tot carregat: canviar de secció és instantani.
    e.preventDefault();
    if (to.pathname + to.search !== location.pathname + location.search) window.history.pushState(null, "", t.href);
    window.scrollTo(0, 0);
  };
  return (
    <nav ref={nav} className={"tabbar" + (where ? "" : " few") + (tabs.length > MANY ? " many" : "")} aria-label="Seccions">
      <span ref={pill} className="tab-pill" aria-hidden="true" />
      {tabs.map((t) => {
        const on = t.key === now, inside = <><span className="tabbar-ic"><Icon name={t.icon} size={20} />{t.soon && <i><Icon name="lock" size={9} /></i>}</span><b>{t.label}</b></>;
        return t.soon
          ? <button key={t.key} type="button" className="soon" aria-label={`${t.label}: ben aviat`} title="Ben aviat" onClick={() => showSoon(t.label)}>{inside}<em>Ben aviat</em></button>
          : <Link key={t.key} href={t.href} draggable={false} style={{ "--a": on ? 1 : 0 } as CSSProperties} aria-label={t.label} aria-current={on ? "page" : undefined} data-help={HELP[t.key]} onClick={(e) => open(e, t)}>{inside}</Link>;
      })}
    </nav>
  );
}
