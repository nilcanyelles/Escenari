"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { coverFocus, coverMotion, coverRoom, coverY, type CoverStep } from "@/lib/cover";

// La foto de portada de l'Inici del grup. Es veu retallada, com l'han enquadrat,
// i si es puja encara més amunt es va descobrint fins que la fitxa d'Equip comença a
// l'últim terç de la pantalla (coverRoom). En lliscar, la foto es mou més a poc a poc que el
// que té al davant, com si fos lluny (FAR). És desplaçament normal de la pàgina: la portada és
// més llarga (--open) i la pàgina s'obre ja baixada aquest tros. Per sota del nom
// la foto continua, cada cop més fluixa, fins al final de la fitxa d'Equip (--tail).

const ratios = new Map<string, number>(); // la forma de cada foto ja vista

/** Fins on arriba la foto per sota de la portada, l'últim cop que s'ha vist l'Inici amb aquesta amplada (per a GroupCoverEdit). */
export const lastTail = { width: 0, px: 0 };
/** S'acaba d'actualitzar la pàgina lliscant (AppShell): es torna a muntar, però a la vista no s'ha de moure res. */
export const refreshed = { at: -Infinity };
// On és a la pàgina, sense comptar els moviments que hi hagi a mig fer: l'entrada de la pantalla o, actualitzant, la pàgina encara baixada.
const placeOf = (el: HTMLElement | null): number => (el ? el.offsetTop + placeOf(el.offsetParent as HTMLElement | null) : 0);

/** L'alçada de la capçalera de l'app. */
export const headHeight = () => document.querySelector<HTMLElement>(".app-head")?.offsetHeight || 0;

export default function GroupCover({ src, pos }: { src: string; pos?: string }) {
  const cover = useRef<HTMLDivElement>(null), photo = useRef<HTMLDivElement>(null), opened = useRef(0), first = useRef(true), atTop = useRef(false);
  // Si la pàgina s'acaba de carregar sencera o s'hi ha arribat des d'una altra pantalla.
  const loaded = useRef(useSyncExternalStore(() => () => {}, () => false, () => true)).current;

  useIsomorphicLayoutEffect(() => {
    const box = cover.current!, img = photo.current!, hero = box.parentElement!, page = hero.parentElement!, root = document.documentElement;
    const mouse = window.matchMedia("(hover: hover)"), calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let alive = true, back = false, key = "", moved = 0, again = -Infinity, timer = 0, steps: CoverStep[] = [], anim: Animation | undefined, still = false;

    // Allargar la portada empeny tot el de sota: la pàgina baixa el mateix tros i
    // a la vista no es mou res.
    const setTail = () => {
      const card = page.querySelector(".gr-card");
      if (!card || !ratios.get(src)) return;
      const closed = box.offsetHeight - opened.current, end = card.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom + closed * 0.14; // una mica més enllà, perquè al final encara s'hi vegi
      const tail = Math.round(Math.min(Math.max(0, end), img.offsetHeight)); // no més que el reflex de la foto
      box.style.setProperty("--tail", tail + "px");
      Object.assign(lastTail, { width: box.clientWidth, px: tail });
    };
    const setOpen = (open: number) => {
      const was = opened.current, y = window.scrollY;
      opened.current = open;
      page.style.minHeight = "";
      hero.style.setProperty("--open", open + "px");
      const lack = open - (root.scrollHeight - window.innerHeight); // amb poc contingut no es podria baixar prou
      if (lack > 0) page.style.minHeight = page.offsetHeight + lack + "px";
      const stay = first.current && back; // el navegador ja ha tornat a on érem, amb la foto comptada
      const top = first.current && atTop.current; // actualitzada amb la foto oberta: s'hi queda
      if (open) first.current = false;
      if (top) window.scrollTo(0, 0);
      else if (!stay) window.scrollTo(0, y < was ? (y / was) * open : y + open - was);
    };
    // Clavada a la pantalla (far), només s'hi ha de moure el poc que es mou de lluny: si el
    // codi hi arriba un moment tard, la foto no fa cap salt, que és el que passava lliscant de pressa.
    const follow = () => { if (steps.length && !anim) img.style.transform = `translateY(${coverY(steps, window.scrollY) - (still ? window.scrollY : 0)}px)`; };
    const measure = () => {
      const width = box.clientWidth, ratio = ratios.get(src) || 0;
      // La barra d'adreces del mòbil canvia l'alçada a mig lliscar: no compta.
      const now = [width, ratio, mouse.matches ? window.innerHeight : 0].join();
      if (!alive || !width || now === key) return;
      key = now;
      const foot = box.getBoundingClientRect().bottom, card = page.querySelector(".gr-card");
      const room = coverRoom({ screen: window.innerHeight, head: headHeight(), name: hero.getBoundingClientRect().bottom - foot, card: card ? card.getBoundingClientRect().top - foot : undefined });
      const m = ratio ? coverMotion({ width, ratio, closed: box.offsetHeight - opened.current, room, focus: coverFocus(pos), past: calm.matches ? 0 : box.offsetHeight - opened.current + window.innerHeight }) : null;
      anim?.cancel();
      anim = undefined;
      still = false;
      img.parentElement!.classList.remove("on");
      steps = m?.steps || [];
      img.style.height = m ? m.tall + "px" : "";
      img.style.transform = "";
      setOpen(m?.open || 0);
      setTail();
      if (!m) return;
      // On es pot, la mou el mateix navegador amb el desplaçament (sense tremolors).
      const Timeline = (window as unknown as { ScrollTimeline?: new (o: { source: Element }) => AnimationTimeline }).ScrollTimeline;
      const end = steps[steps.length - 1].at;
      const far = img.parentElement!, safari = "GestureEvent" in window; // el Safari sap fer-ho, però al ritme de la pàgina: hi tremola
      if (end && Timeline && !safari && "rangeEnd" in Animation.prototype) {
        anim = img.animate(steps.map((s) => ({ offset: s.at / end, transform: `translateY(${s.y}px)` })), { fill: "both", timeline: new Timeline({ source: root }), rangeStart: "0px", rangeEnd: end + "px" } as KeyframeAnimationOptions);
      } else {
        still = steps.length > 1 && CSS.supports("overflow", "clip");
        far.style.top = still ? placeOf(box) + "px" : "";
        far.classList.toggle("on", still);
        follow();
      }
    };
    // La foto arriba al cap d'una estona: si s'està lliscant, espera que s'aturi.
    const whenStill = () => {
      if (performance.now() - moved < 250) timer = window.setTimeout(whenStill, 100);
      else measure();
    };
    const onMove = () => {
      moved = performance.now();
      // Tocar «Grup» quan ja s'hi és porta a dalt de tot: que sigui la vista de sempre, no la foto oberta.
      if (moved - again < 3000 && window.scrollY === 0 && opened.current) { again = -Infinity; window.scrollTo(0, opened.current); }
      follow();
    };
    const onClick = (e: MouseEvent) => { if ((e.target as Element).closest("a")?.href === window.location.href) again = performance.now(); };

    // Després que el Next posi la pàgina a dalt, i abans que es pinti.
    queueMicrotask(() => {
      if (!alive) return;
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      atTop.current = performance.now() - refreshed.at < 1500 && window.scrollY === 0;
      back = window.scrollY > 0 && (!loaded || nav?.type !== "navigate");
      measure();
    });
    if (!ratios.has(src)) {
      const im = new Image();
      im.onload = () => { if (im.naturalWidth) ratios.set(src, im.naturalHeight / im.naturalWidth); if (alive) whenStill(); };
      im.src = src;
    }
    const ro = new ResizeObserver(() => { measure(); setTail(); });
    ro.observe(box);
    ro.observe(hero);
    const card = page.querySelector(".gr-card");
    if (card) ro.observe(card);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", onMove, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("click", onClick, true);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      anim?.cancel();
      ro.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", onMove);
      window.removeEventListener("touchmove", onMove);
      document.removeEventListener("click", onClick, true);
      page.style.minHeight = "";
    };
  }, [src, pos, loaded]);

  // Si s'elimina la foto sense sortir de l'Inici, la capçalera torna a la mida
  // de sempre i la vista es queda on era.
  const here = useRef(false);
  useIsomorphicLayoutEffect(() => {
    const hero = cover.current!.parentElement!;
    here.current = true;
    return () => {
      here.current = false;
      const open = opened.current, y = window.scrollY;
      queueMicrotask(() => {
        if (here.current || !hero.isConnected) return;
        hero.style.removeProperty("--open");
        if (open) window.scrollTo(0, Math.max(0, y - open));
      });
    };
  }, []);

  return (
    <div ref={cover} className="gr-cover">
      <div className="gr-view"><div className="gr-far"><div ref={photo} className="gr-photo" style={{ backgroundImage: `url(${src})`, backgroundPosition: pos || "50% 50%" }} /></div></div>
    </div>
  );
}
