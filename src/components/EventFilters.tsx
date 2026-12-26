"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/Icon";
import { statusColors } from "@/lib/format";

// Botó únic «Filtres» de la pestanya Esdeveniments (substitueix els
// desplegables d'estat i d'etiquetes, i les caselles de tipus que hi havia
// a sobre la llista). Obre un panell amb fitxes que es poden combinar:
// tipus, estat, cobrament, etiquetes i —si tens el permís de
// veure-ho tot— tots els esdeveniments o només els teus. A l'ordinador surt
// sota el botó; al mòbil, com un full que puja des de baix.
export type PaidFilter = "" | "pending" | "paid";

export const STATUS_OPTS: { value: string; label: string }[] = [
  { value: "pendent", label: "Pendent" },
  { value: "reservat", label: "Reservat" },
  { value: "confirmat", label: "Confirmat" },
  { value: "cancel·lat", label: "Cancel·lat" },
];

export type KindOpt = { value: string; label: string; color: string; bg: string };

export default function EventFilters({
  kinds, setKinds, kindOpts, statuses, setStatuses, paid, setPaid, tags, setTags, tagOpts, showMine, onlyMine, setOnlyMine,
}: {
  kinds: string[]; setKinds: (v: string[]) => void; kindOpts: KindOpt[];
  statuses: string[]; setStatuses: (v: string[]) => void;
  paid: PaidFilter; setPaid: (v: PaidFilter) => void;
  tags: string[]; setTags: (v: string[]) => void; tagOpts: string[];
  showMine: boolean; onlyMine: boolean; setOnlyMine: (v: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [sheet, setSheet] = useState(false);
  const count = kinds.length + statuses.length + (paid ? 1 : 0) + tags.length + (showMine && onlyMine ? 1 : 0);

  function place() {
    const b = btnRef.current, p = popRef.current;
    if (!b || !p) return;
    const vw = document.documentElement.clientWidth || window.innerWidth;
    if (vw <= 640) { setSheet(true); setPos(null); return; }
    setSheet(false);
    const r = b.getBoundingClientRect();
    const w = p.offsetWidth;
    setPos({ top: r.bottom + 8, left: Math.max(8, Math.min(r.right - w, vw - w - 8)) });
  }
  useLayoutEffect(() => { if (open) place(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t && (popRef.current?.contains(t) || btnRef.current?.contains(t))) return;
      setOpen(false);
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const re = () => place();
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", re);
    window.addEventListener("scroll", re, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", re);
      window.removeEventListener("scroll", re, true);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  function clearAll() { setKinds([]); setStatuses([]); setPaid(""); setTags([]); if (showMine) setOnlyMine(false); }

  return (
    <>
      <button
        ref={btnRef} type="button"
        className={"ev-filters-btn" + (count ? " on" : "") + (open ? " open" : "")}
        aria-expanded={open} aria-haspopup="dialog" aria-label="Filtres" title="Filtres" data-help="esdeveniments-filtres"
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="sliders" />
        <span className="ev-filters-label">Filtres</span>
        {count > 0 && <span className="ev-filters-count">{count}</span>}
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <>
          {sheet && <div className="ev-filters-backdrop" aria-hidden="true" />}
          <div
            ref={popRef} role="dialog" aria-label="Filtres"
            className={"ev-filters-pop" + (sheet ? " sheet" : "")}
            style={sheet ? undefined : pos ? { top: pos.top, left: pos.left } : { visibility: "hidden" }}
          >
            <div className="ev-filters-sec">
              <div className="ev-filters-title">Tipus</div>
              <div className="ev-filters-chips one-line">
                {kindOpts.map((k) => {
                  const on = kinds.includes(k.value);
                  return (
                    <button key={k.value} type="button" className={"ev-chip" + (on ? " on" : "")} aria-pressed={on}
                      style={on ? { background: k.bg, color: k.color, borderColor: k.color } : undefined}
                      onClick={() => setKinds(toggle(kinds, k.value))}>
                      {k.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="ev-filters-sec">
              <div className="ev-filters-title">Estat</div>
              <div className="ev-filters-chips one-line">
                {STATUS_OPTS.map((s) => {
                  const on = statuses.includes(s.value);
                  const col = statusColors(s.value);
                  return (
                    <button key={s.value} type="button" className={"ev-chip" + (on ? " on" : "")} aria-pressed={on}
                      style={on ? { background: col.bg, color: col.color, borderColor: col.color } : undefined}
                      onClick={() => setStatuses(toggle(statuses, s.value))}>
                      {on && <Icon name="check" />}{s.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="ev-filters-sec">
              <div className="ev-filters-title">Cobrament</div>
              <div className="ev-filters-chips">
                {([["pending", "Pendent de cobrar"], ["paid", "Cobrat"]] as const).map(([v, label]) => {
                  const on = paid === v;
                  return (
                    <button key={v} type="button" className={"ev-chip" + (on ? " on" : "")} aria-pressed={on}
                      onClick={() => setPaid(on ? "" : v)}>
                      {on && <Icon name="check" />}{label}
                    </button>
                  );
                })}
              </div>
            </div>
            {tagOpts.length > 0 && (
              <div className="ev-filters-sec">
                <div className="ev-filters-title">Etiquetes</div>
                <div className="ev-filters-chips">
                  {tagOpts.map((t) => {
                    const on = tags.includes(t);
                    return (
                      <button key={t} type="button" className={"ev-chip" + (on ? " on" : "")} aria-pressed={on}
                        onClick={() => setTags(toggle(tags, t))}>
                        {on && <Icon name="check" />}{t}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {showMine && (
              <div className="ev-filters-sec">
                <div className="ev-filters-title">Mostra</div>
                <div className="ev-filters-chips">
                  <button type="button" className={"ev-chip" + (!onlyMine ? " on" : "")} aria-pressed={!onlyMine} onClick={() => setOnlyMine(false)}>
                    {!onlyMine && <Icon name="check" />}Tots els esdeveniments
                  </button>
                  <button type="button" className={"ev-chip" + (onlyMine ? " on" : "")} aria-pressed={onlyMine} onClick={() => setOnlyMine(true)}>
                    {onlyMine && <Icon name="check" />}Només els meus
                  </button>
                </div>
              </div>
            )}
            <div className="ev-filters-foot">
              <button type="button" className="ev-filters-clear" disabled={!count} onClick={clearAll}>Treu els filtres</button>
              <button type="button" className="ev-filters-done" onClick={() => setOpen(false)} data-help="esdeveniments-filtres-fet">Fet</button>
            </div>
          </div>
        </>,
        document.body
      )}
    </>
  );
}
