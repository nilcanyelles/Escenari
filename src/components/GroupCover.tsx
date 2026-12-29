"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { coverFade, coverFocus, coverMotion, coverRoom, coverY, rimOf, vividOver, type CoverStep } from "@/lib/cover";

// La foto de portada de l'Inici del grup. Es veu retallada, com l'han enquadrat,
// i si es puja encara més amunt es va descobrint fins que la fitxa d'Equip comença a
// l'últim terç de la pantalla (coverRoom). En lliscar, la foto es mou més a poc a poc que el
// que té al davant, com si fos lluny (FAR). És desplaçament normal de la pàgina: la portada és
// més llarga (--open) i la pàgina s'obre ja baixada aquest tros. Per sota del nom
// la foto continua, cada cop més fluixa, fins al final de la fitxa d'Equip (--tail).

const ratios = new Map<string, number>(); // la forma de cada foto ja vista
const minis = new Map<string, ImageData>(); // i una còpia petita, per saber de quin color és cada tros
const pixelsOf = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  draw(g);
  return g.getImageData(0, 0, w, h);
};

/** L'alçada de la capçalera de l'app. */
export const headHeight = () => document.querySelector<HTMLElement>(".app-head")?.offsetHeight || 0;

export default function GroupCover({ src, pos }: { src: string; pos?: string }) {
  const cover = useRef<HTMLDivElement>(null), photo = useRef<HTMLDivElement>(null), opened = useRef(0), first = useRef(true);
  // Si la pàgina s'acaba de carregar sencera o s'hi ha arribat des d'una altra pantalla.
  const loaded = useRef(useSyncExternalStore(() => () => {}, () => false, () => true)).current;

  useIsomorphicLayoutEffect(() => {
    const box = cover.current!, img = photo.current!, hero = box.parentElement!, page = hero.parentElement!, root = document.documentElement;
    const mouse = window.matchMedia("(hover: hover)"), calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let alive = true, back = false, key = "", moved = 0, again = -Infinity, timer = 0, steps: CoverStep[] = [], anim: Animation | undefined;

    // Allargar la portada empeny tot el de sota: la pàgina baixa el mateix tros i
    // a la vista no es mou res.
    const setTail = () => {
      const card = page.querySelector(".gr-card");
      if (!card || !ratios.get(src)) return;
      const closed = box.offsetHeight - opened.current, end = card.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom + closed * 0.14; // una mica més enllà, perquè al final encara s'hi vegi
      box.style.setProperty("--tail", Math.round(Math.min(Math.max(0, end), img.offsetHeight)) + "px"); // no més que el reflex de la foto
    };
    const setOpen = (open: number) => {
      const was = opened.current, y = window.scrollY;
      opened.current = open;
      page.style.minHeight = "";
      hero.style.setProperty("--open", open + "px");
      const lack = open - (root.scrollHeight - window.innerHeight); // amb poc contingut no es podria baixar prou
      if (lack > 0) page.style.minHeight = page.offsetHeight + lack + "px";
      const stay = first.current && back; // el navegador ja ha tornat a on érem, amb la foto comptada
      if (open) first.current = false;
      if (!stay) window.scrollTo(0, y < was ? (y / was) * open : y + open - was);
    };
    // L'engranatge, del color viu que més es distingeix del que té al darrere.
    const paintGear = () => {
      const gear = hero.querySelector(".gr-gear"), mini = minis.get(src);
      if (!gear || !mini || !alive) return;
      const [br, bg, bb] = pixelsOf(1, 1, (g) => { g.fillStyle = getComputedStyle(document.body).backgroundColor; g.fillRect(0, 0, 1, 1); }).data;
      const g = gear.getBoundingClientRect(), b = box.getBoundingClientRect(), W = img.offsetWidth, H = img.offsetHeight, k = Math.max(W / mini.width, H / mini.height);
      const shift = steps.length ? coverY(steps, opened.current) : 0, left = (W - mini.width * k) / 2, top = (H - mini.height * k) * coverFocus(pos);
      const tail = parseFloat(box.style.getPropertyValue("--tail")) || 0, len = 0.58 * (b.height - opened.current) + tail, points: [number, number, number][] = [];
      // Una mica més amunt i tot: en baixar la pàgina, hi passa per sobre.
      for (let y = g.top - b.top - 30; y < g.bottom - b.top; y += 5) for (let x = g.left - b.left; x < g.right - b.left; x += 5) {
        let down = y - shift;
        if (down > H) down = 2 * H - down; // el reflex
        const mx = Math.min(mini.width - 1, Math.max(0, Math.floor((x - left) / k))), my = Math.min(mini.height - 1, Math.max(0, Math.floor((down - top) / k)));
        const i = (my * mini.width + mx) * 4, a = coverFade((b.height + tail - y) / len);
        points.push([mini.data[i] * a + br * (1 - a), mini.data[i + 1] * a + bg * (1 - a), mini.data[i + 2] * a + bb * (1 - a)]);
      }
      const color = vividOver(points);
      hero.style.setProperty("--gear", color);
      hero.style.setProperty("--rim", rimOf(color));
    };
    const follow = () => { if (steps.length && !anim) img.style.transform = `translateY(${coverY(steps, window.scrollY)}px)`; };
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
      steps = m?.steps || [];
      img.style.height = m ? m.tall + "px" : "";
      img.style.transform = "";
      setOpen(m?.open || 0);
      setTail();
      paintGear();
      if (!m) return;
      // On es pot, la mou el mateix navegador amb el desplaçament (sense tremolors).
      const Timeline = (window as unknown as { ScrollTimeline?: new (o: { source: Element }) => AnimationTimeline }).ScrollTimeline;
      const end = steps[steps.length - 1].at;
      if (end && Timeline && "rangeEnd" in Animation.prototype) {
        anim = img.animate(steps.map((s) => ({ offset: s.at / end, transform: `translateY(${s.y}px)` })), { fill: "both", timeline: new Timeline({ source: root }), rangeStart: "0px", rangeEnd: end + "px" } as KeyframeAnimationOptions);
      } else follow();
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
      back = window.scrollY > 0 && (!loaded || nav?.type !== "navigate");
      measure();
    });
    if (!ratios.has(src)) {
      const im = new Image();
      im.onload = () => { if (im.naturalWidth) {
          ratios.set(src, im.naturalHeight / im.naturalWidth);
          const w = 160, h = Math.max(1, Math.round(w * ratios.get(src)!));
          try { minis.set(src, pixelsOf(w, h, (g) => g.drawImage(im, 0, 0, w, h))); } catch { /* el navegador no la deixa mirar: el color de l'app */ }
        }
        if (alive) whenStill(); };
      im.src = src;
    }
    const ro = new ResizeObserver(() => { measure(); setTail(); paintGear(); });
    const theme = new MutationObserver(paintGear);
    theme.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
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
      theme.disconnect();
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
        hero.style.removeProperty("--gear");
        if (open) window.scrollTo(0, Math.max(0, y - open));
      });
    };
  }, []);

  return (
    <div ref={cover} className="gr-cover">
      <div className="gr-view"><div ref={photo} className="gr-photo" style={{ backgroundImage: `url(${src})`, backgroundPosition: pos || "50% 50%" }} /></div>
    </div>
  );
}
