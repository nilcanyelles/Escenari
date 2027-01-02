"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from "react";
import BandLogo from "@/components/BandLogo";
import Icon from "@/components/Icon";
import { groupInitials } from "@/lib/nav";
import { KIND_COUNT, KINDS } from "@/lib/event-screen";
import { hrefIn, ofAgency, sumComing, type MyGroup } from "@/lib/my-groups";
import { paths } from "@/lib/paths";

// El logo del grup, a la capçalera: un toc obre la llista per canviar de grup, i un
// altre la tanca. Amb un sol grup no hi ha res per triar, i porta a l'Inici. Qui té una
// agència sempre hi pot anar: és el que hi ha a «Tots els grups».

export const OPEN_PICKER = "escenari:tria-grup";
const SLACK = 12; // els px que es pot moure el dit sense que deixi de ser un toc

export type Agency = { name: string; logo: string };

export function GroupFace({ group, agency }: { group: MyGroup | null; agency?: Agency | null }) {
  if (!group && agency) return agency.logo
    ? <span className="gface"><BandLogo src={agency.logo} alt="" draggable={false} /></span>
    : <span className="gface none">{agency.name ? groupInitials(agency.name) : <Icon name="building" size={17} />}</span>;
  if (!group) return (
    <span className="gface all">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    </span>
  );
  return group.logo
    ? <span className="gface"><BandLogo src={group.logo} alt="" draggable={false} /></span>
    : <span className="gface none" style={group.color1 ? { background: group.color1 } : undefined}>{groupInitials(group.name)}</span>;
}

// «3 bolos · 2 assajos»: el que té programat, amb el color de cada tipus.
export function Coming({ of }: { of: Record<string, number> }) {
  const kinds = Object.keys(KINDS).filter((k) => of[k]);
  if (!kinds.length) return <small>Res programat</small>;
  return <small className="gpick-n">{kinds.map((k) => <span key={k} style={{ color: KINDS[k].color }}><b>{of[k]}</b> {KIND_COUNT[k][of[k] === 1 ? 0 : 1]}</span>)}</small>;
}

export default function GroupPicker({ groups, group, agency, onChoose }: { groups: MyGroup[]; group: MyGroup | null; agency: Agency | null; onChoose: (id: string) => void }) {
  const many = groups.length > (agency ? 0 : 1);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null), logo = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  const press = useRef({ x: 0, y: 0, on: false, done: 0 });
  useEffect(() => {
    if (!many) return;
    const on = () => setOpen(true);
    window.addEventListener(OPEN_PICKER, on);
    return () => window.removeEventListener(OPEN_PICKER, on);
  }, [many]);

  useEffect(() => {
    if (!open) return;
    (panel.current?.querySelector<HTMLElement>("[aria-current]") || panel.current?.querySelector("button"))?.focus({ preventScroll: true });
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [open]);

  // Amb el dit compta en aixecar-lo, hagi estat el que hagi estat: després d'una estona premut, alguns
  // mòbils ja no en fan un clic. Si abans s'ha mogut (es desplaça la pàgina), no.
  const tap = {
    onPointerDown: (e: RPointerEvent) => { press.current = { x: e.clientX, y: e.clientY, on: e.pointerType !== "mouse" && e.isPrimary, done: 0 }; },
    onPointerMove: (e: RPointerEvent) => { const p = press.current; if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLACK) p.on = false; },
    onPointerCancel: () => { press.current.on = false; },
    onPointerUp: () => { const p = press.current; if (!p.on) return; p.on = false; p.done = Date.now(); setOpen((v) => !v); },
    onClick: () => { if (Date.now() - press.current.done > 700) setOpen((v) => !v); }, // el ratolí i el teclat; el del dit ja ha comptat
  };

  function keys(e: KeyboardEvent) {
    if (!open) { if (e.key === "ArrowDown" && many) { e.preventDefault(); setOpen(true); } return; }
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
        <GroupFace group={g} agency={agency} />
        <span><b>{g?.name || "Tots els grups"}{!g && agency?.name && <i> · {agency.name}</i>}</b><Coming of={g ? g.coming || {} : sumComing(agency ? ofAgency(groups) : groups)} />{agency && g?.area === "artist" && <small>Fora de l&apos;agència</small>}</span>
        {on && <Icon name="check" size={16} />}
      </button>
    );
  };
  const mine = groups.filter((g) => g.mine), others = groups.filter((g) => !g.mine), split = mine.length > 0 && others.length > 0;
  const name = group?.name || (agency ? agency.name || "La teva agència" : many ? "Tots els grups" : "Inici"), none = !groups.length && !agency;

  return (
    <div className="gpick" ref={box} onKeyDown={keys} data-all={group ? undefined : agency ? "agencia" : many ? "tots" : undefined}>
      {many ? (
        <button ref={logo} type="button" className="gpick-logo" title="Canvia de grup" aria-label={`${name}. Canvia de grup`} aria-expanded={open} data-help="grup-logo" onContextMenu={(e) => e.preventDefault()} {...tap}>
          <GroupFace group={group} agency={agency} />
        </button>
      ) : (
        <Link href={none ? paths.entry : hrefIn(group || "agencia", "inici")} prefetch={false} className="gpick-logo" draggable={false} title={name} aria-label={none ? name : `${name}: ves a l'Inici`}>
          {!none ? <GroupFace group={group} agency={agency} /> : <span className="gface all"><Icon name="home" size={18} /></span>}
        </Link>
      )}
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
