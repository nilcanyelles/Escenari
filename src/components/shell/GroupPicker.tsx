"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent as RPointerEvent } from "react";
import BandLogo from "@/components/BandLogo";
import Icon from "@/components/Icon";
import { initialsOf } from "@/lib/nav";
import { KIND_COUNT, KINDS } from "@/lib/event-screen";
import { hrefIn, sumComing, type GroupArea, type MyGroup } from "@/lib/my-groups";

// El logo del grup, a la capçalera: un toc porta a l'Inici del grup i, si se'n
// té més d'un, mantenir-lo apretat un segon obre la llista (o el botó dret del
// ratolí, o la fletxa avall del teclat).

export const OPEN_PICKER = "escenari:tria-grup";
const HOLD = 1000, SLACK = 12; // ms, i els px que es pot moure el dit sense que deixi de comptar
const SEEN = "escenari_avis_grup_2";

export function GroupFace({ group }: { group: MyGroup | null }) {
  if (!group) return (
    <span className="gface all">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    </span>
  );
  return group.logo
    ? <span className="gface"><BandLogo src={group.logo} alt="" draggable={false} /></span>
    : <span className="gface none" style={group.color1 ? { background: group.color1 } : undefined}>{initialsOf(group.name)}</span>;
}

// «3 bolos · 2 assajos»: el que té programat, amb el color de cada tipus.
function Coming({ of }: { of: Record<string, number> }) {
  const kinds = Object.keys(KINDS).filter((k) => of[k]);
  if (!kinds.length) return <small>Res programat</small>;
  return <small className="gpick-n">{kinds.map((k) => <span key={k} style={{ color: KINDS[k].color }}><b>{of[k]}</b> {KIND_COUNT[k][of[k] === 1 ? 0 : 1]}</span>)}</small>;
}

export default function GroupPicker({ groups, group, all, onChoose }: { groups: MyGroup[]; group: MyGroup | null; all: GroupArea; onChoose: (id: string) => void }) {
  const many = groups.length > 1;
  const [open, setOpen] = useState(false), [hint, setHint] = useState(false);
  const box = useRef<HTMLDivElement>(null), logo = useRef<HTMLAnchorElement>(null), panel = useRef<HTMLDivElement>(null);
  const press = useRef({ timer: 0, x: 0, y: 0, held: false, touch: false });

  function show(byHold = false) {
    window.clearTimeout(press.current.timer);
    press.current.held = byHold;
    setHint(false);
    try { localStorage.setItem(SEEN, "1"); } catch { /* sense emmagatzematge */ }
    setOpen(true);
    if (byHold) navigator.vibrate?.(12);
  }
  const showRef = useRef(show);
  useEffect(() => { showRef.current = show; });

  // El primer cop que se'n té més d'un, un avís curt de com es canvia.
  useEffect(() => {
    if (!many || document.querySelector(".route-modal-overlay:not([data-leaving])")) return;
    try { if (localStorage.getItem(SEEN)) return; localStorage.setItem(SEEN, "1"); } catch { return; }
    setHint(true);
    const t = window.setTimeout(() => setHint(false), 7000);
    return () => window.clearTimeout(t);
  }, [many]);
  useEffect(() => {
    if (!many) return;
    const on = () => showRef.current();
    window.addEventListener(OPEN_PICKER, on);
    return () => window.removeEventListener(OPEN_PICKER, on);
  }, [many]);
  useEffect(() => () => window.clearTimeout(press.current.timer), []);

  useEffect(() => {
    if (!open) return;
    // Sense moure la vista: qui l'ha obert amb el dit encara no l'ha aixecat.
    (panel.current?.querySelector<HTMLElement>("[aria-current]") || panel.current?.querySelector("button"))?.focus({ preventScroll: true });
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [open]);

  const hold = many ? {
    onPointerDown: (e: RPointerEvent) => {
      const p = press.current;
      p.held = false; p.touch = e.pointerType !== "mouse"; p.x = e.clientX; p.y = e.clientY;
      window.clearTimeout(p.timer);
      if (e.button === 0 && !open) p.timer = window.setTimeout(() => show(true), HOLD);
    },
    onPointerMove: (e: RPointerEvent) => { if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > SLACK) window.clearTimeout(press.current.timer); },
    onPointerUp: () => window.clearTimeout(press.current.timer),
    onPointerCancel: () => window.clearTimeout(press.current.timer),
    onPointerLeave: () => window.clearTimeout(press.current.timer),
  } : { onPointerDown: (e: RPointerEvent) => { press.current.touch = e.pointerType !== "mouse"; } };
  // El menú del sistema (desa la imatge, obre l'enllaç…) no hi ha de sortir mai per sobre.
  // Amb el ratolí, el botó dret obre la llista de seguida.
  const context = (e: MouseEvent) => {
    if (many || press.current.touch) e.preventDefault();
    if (many && !open && !press.current.touch) show();
  };
  // En aixecar el dit després de mantenir-lo, no s'ha d'anar enlloc.
  const click = (e: MouseEvent) => { if (press.current.held) { e.preventDefault(); e.stopPropagation(); press.current.held = false; } };

  function keys(e: KeyboardEvent) {
    if (!open) { if (e.key === "ArrowDown" && many) { e.preventDefault(); show(); } return; }
    if (e.key === "Escape") { e.preventDefault(); setOpen(false); logo.current?.focus(); return; }
    if (e.key === "Tab") { setOpen(false); return; }
    const opts = [...panel.current!.querySelectorAll("button")], i = opts.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: opts.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    opts[(to + opts.length) % opts.length].focus();
  }

  const option = (g: MyGroup | null) => {
    const on = (g?.id || "") === (group?.id || "");
    return (
      <button key={g?.id || "tots"} type="button" className={on ? "on" : undefined} aria-current={on || undefined} onClick={() => { setOpen(false); if (!on) onChoose(g?.id || ""); }}>
        <GroupFace group={g} />
        <span><b>{g?.name || "Tots els grups"}</b><Coming of={g ? g.coming || {} : sumComing(groups)} /></span>
        {on && <Icon name="check" size={16} />}
      </button>
    );
  };
  const mine = groups.filter((g) => g.mine), others = groups.filter((g) => !g.mine), split = mine.length > 0 && others.length > 0;
  const name = group?.name || (many ? "Tots els grups" : "Inici");

  return (
    <div className="gpick" ref={box} onKeyDown={keys} data-all={many && !group ? "" : undefined}>
      <div className="gpick-hit" {...hold} onContextMenu={context} onClickCapture={click}>
        <Link ref={logo} href={groups.length ? hrefIn(group, all, "inici") : "/resum"} prefetch={false} className="gpick-logo" draggable={false} title={many ? `${name}. Mantén apretat un segon per canviar de grup` : name} aria-label={group ? `${name}: ves a l'Inici` : name}
          aria-expanded={many ? open : undefined} aria-description={many ? "Mantén apretat un segon, o prem la fletxa avall, per canviar de grup" : undefined}>
          {groups.length ? <GroupFace group={group} /> : <span className="gface all"><Icon name="home" size={18} /></span>}
        </Link>
      </div>
      {hint && !open && <button type="button" className="gpick-hint" onClick={() => setHint(false)}>Mantén apretat un segon per canviar de grup</button>}
      <span className="sr-only" role="status">{hint ? "Mantén apretat el logo un segon per canviar de grup" : ""}</span>
      {open && (
        <div className="gpick-panel" ref={panel} role="group" aria-label="Canvia de grup">
          {option(null)}
          <hr />
          {split && <h3>Hi toco o en soc crew</h3>}
          {mine.map(option)}
          {split && <h3>Només de l&apos;agència</h3>}
          {others.map(option)}
        </div>
      )}
    </div>
  );
}
