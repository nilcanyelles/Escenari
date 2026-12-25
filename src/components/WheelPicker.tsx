"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import Icon from "@/components/Icon";
import usePhone from "@/components/usePhone";
import { capitalize, formatDate, formatDateShort, MONTH_FULL } from "@/lib/format";
import { openSpan, spanEnd, spanLater, spanStart, spanTimes } from "@/lib/phase-times";
import { rsFormatDuration } from "@/lib/route-sheet";
import { dayIso, dayNumber, isDate, isTime, mod, roundHour, stepDays, stepMinutes, stepMonths, timeOf, wheelState, type WheelState } from "@/lib/wheel";

// El selector de data i hora de tota l'app: unes rodes per lliscar, com la del
// rellotge del mòbil, dins d'una finestra. Res no canvia fins a «Fet»: la «X»
// tanca i ho deixa com estava.

const ROW = 36, SPAN = 160; // alçada d'una fila i files a cada banda de la del mig
const two = (n: number) => String(n).padStart(2, "0");

const Row = memo(function Row({ i, text, on }: { i: number; text: (i: number) => string; on: boolean }) {
  return <div data-i={i} aria-hidden="true" className={"te-roll-item" + (on ? " on" : "")}>{text(i)}</div>;
});

// Una roda sense final: només dibuixa les files del voltant de "pos". Avisa de
// cada fila que passa pel mig ("onStep"), i si "pos" canvia des de fora (els
// minuts han fet la volta i l'hora puja una) s'hi mou sola.
function Wheel({ label, pos, text, onStep }: { label: string; pos: number; text: (i: number) => string; onStep: (by: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [mid, setMid] = useState(pos);
  const [live, setLive] = useState(pos);
  const at = useRef(pos);        // la fila del mig que ja s'ha comunicat
  const wanted = useRef(pos);    // la que mana
  const auto = useRef(false);    // es mou sola: no és ningú que la llisqui
  const busy = useRef(false);    // algú l'està lliscant ara mateix
  const timer = useRef(0);
  const center = useRef(mid);    // la fila del mig de les dibuixades
  const topOf = (i: number) => (i - center.current + SPAN) * ROW;
  wanted.current = pos;
  center.current = mid;

  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = topOf(at.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mid]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const moveTo = (i: number) => {
    const el = ref.current, near = Math.abs(i - at.current) <= 3 && Math.abs(i - center.current) < SPAN;
    at.current = i;
    setLive(i);
    if (!el) return;
    if (!near) { if (i === center.current) el.scrollTop = topOf(i); else setMid(i); return; }
    auto.current = true;
    el.scrollTo({ top: topOf(i), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  useEffect(() => {
    // Mentre algú la llisca no se la toca: "pos" pot anar una mica enrere del
    // dit. En quedar quieta (settle) ja es posa on toca.
    if (pos !== at.current && !busy.current) moveTo(pos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos]);

  const row = () => center.current - SPAN + Math.round((ref.current?.scrollTop || 0) / ROW);
  // Comunica la fila que ha quedat al mig, si l'ha mogut algú. Amb "flushSync"
  // la pantalla es posa al dia de seguida i "pos" no queda mai enrere.
  const report = () => {
    const r = row(), by = r - at.current;
    if (auto.current || !by) return;
    at.current = r;
    busy.current = true;
    flushSync(() => { setLive(r); onStep(by); });
  };
  const settle = () => {
    report(); // si el telèfon va lent, l'última lliscada encara no s'ha comunicat
    auto.current = busy.current = false;
    // Si no s'ha pogut anar a la fila triada (una data massa d'hora), hi torna.
    if (row() !== wanted.current) { at.current = row(); moveTo(wanted.current); return; }
    if (Math.abs(row() - center.current) > SPAN / 2) setMid(row());
  };
  const onScroll = () => {
    report();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(settle, 130);
  };
  const byHand = () => { auto.current = false; };
  return (
    <div className="te-roll-col" ref={ref} role="spinbutton" aria-label={label} aria-valuenow={pos} aria-valuetext={text(pos)} tabIndex={0}
      onClick={(e) => { const i = (e.target as HTMLElement).dataset.i; if (i && Number(i) !== pos) onStep(Number(i) - pos); }}
      onScroll={onScroll} onPointerDown={byHand} onTouchStart={byHand} onWheel={byHand}
      onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); onStep(e.key === "ArrowDown" ? 1 : -1); } }}>
      <div className="te-roll-pad" aria-hidden="true" />
      {Array.from({ length: 2 * SPAN + 1 }, (_, k) => mid - SPAN + k).map((i) => (
        <Row key={i} i={i} text={text} on={i === live} />
      ))}
      <div className="te-roll-pad" aria-hidden="true" />
    </div>
  );
}

// «Ds 13 mar»: curt, perquè hi càpiga a la roda.
const WEEKDAY = new Intl.DateTimeFormat("ca", { weekday: "short", timeZone: "UTC" });
const dayLabel = (iso: string) => {
  const week = WEEKDAY.format(new Date(iso + "T12:00:00Z")).replace(/\./g, "");
  return `${capitalize(week)} ${formatDateShort(iso)}`;
};
const DAY_TEXT = (i: number) => dayLabel(dayIso(i));
const DAY_NO = (i: number) => String(Number(dayIso(i).slice(8)));
const MONTH_TEXT = (i: number) => capitalize(MONTH_FULL[mod(i, 12)]);
const HOUR_TEXT = (i: number) => two(mod(i, 24));
const MINUTE_TEXT = (i: number) => two(mod(i, 60));

// La finestra de les rodes: la capçalera amb el que hi ha triat, i «Fet». Agafa
// el focus en obrir-se i el torna, i «Esc» o la «X» la tanquen sense canviar res.
function WheelWindow({ title, value, sub, onDone, onClose, children }: { title: string; value: string; sub?: ReactNode; onDone: () => void; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); close.current(); } };
    window.addEventListener("keydown", onKey, true);
    return () => { window.removeEventListener("keydown", onKey, true); if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, []);
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return createPortal(
    <div className="te-scrim te-pop-scrim wheel-scrim" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}
      onPointerDown={stop} onMouseDown={stop} onTouchStart={stop} onTouchMove={stop} onKeyDown={stop} onFocus={stop} onBlur={stop} onChange={stop}>
      <div ref={box} className="te-pop wheel-pop" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="te-tip-head">
          <span><small>{title}</small><b aria-live="polite">{value}</b>{sub && <small className="wheel-sub">{sub}</small>}</span>
          <button type="button" className="cf-head-close" aria-label="Tanca sense desar" onClick={onClose}>✕</button>
        </div>
        {children}
        <div className="te-sheet-foot"><button type="button" className="btn-save" onClick={() => { onDone(); onClose(); }}>Fet</button></div>
      </div>
    </div>,
    document.body,
  );
}

// "kind": quines rodes hi ha. "base": la data que es proposa si no n'hi ha cap;
// "suggest", l'hora. "min": la primera data que es pot triar. "fixDay": l'últim
// retoc del dia en girar les hores. "note" i "links" surten sota les rodes.
export default function WheelPicker({ title, sub, kind, date = "", time = "", base, suggest, min, clearLabel, fixDay, note, links, onDone, onClear, onClose }: {
  title: string; sub?: ReactNode; kind: "datetime" | "time" | "date"; date?: string; time?: string; base?: string; suggest?: string; min?: string; clearLabel?: string;
  fixDay?: (was: string, day: string, time: string) => string;
  note?: (date: string, time: string) => ReactNode;
  links?: (date: string, time: string, set: (date: string, time: string) => void) => ReactNode;
  onDone: (date: string, time: string) => void; onClear?: () => void; onClose: () => void;
}) {
  const [s, setS] = useState<WheelState>(() => wheelState(
    isDate(date) ? date : isDate(base) ? base : new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date()),
    isTime(time) ? time : roundHour(suggest)));
  const bound = (n: WheelState) => (isDate(min) && n.day < dayNumber(min) ? { ...n, day: dayNumber(min) } : n);
  const byMinutes = (by: number) => setS((p) => {
    const n = stepMinutes(p, by);
    return bound(fixDay ? { ...n, day: dayNumber(fixDay(dayIso(p.day), dayIso(n.day), timeOf(n))) } : n);
  });
  const byDays = (by: number) => setS((p) => bound(stepDays(p, by)));
  const byMonths = (by: number) => setS((p) => bound(stepMonths(p, by)));

  const d = dayIso(s.day), h = timeOf(s), year = Number(d.slice(0, 4)), month = year * 12 + Number(d.slice(5, 7)) - 1;
  const more = links?.(d, h, (nd, nh) => setS(wheelState(nd, nh)));
  return (
    <WheelWindow title={title} sub={sub} value={kind === "date" ? `${dayLabel(d)} ${year}` : h} onDone={() => onDone(d, h)} onClose={onClose}>
        <div className={"te-roll" + (kind === "time" ? " two" : kind === "date" ? " date" : "")}>
          {kind === "date" ? (
            <>
              <Wheel label="Dia" pos={s.day} text={DAY_NO} onStep={byDays} />
              <Wheel label="Mes" pos={month} text={MONTH_TEXT} onStep={byMonths} />
              <Wheel label="Any" pos={year} text={String} onStep={(by) => byMonths(by * 12)} />
            </>
          ) : (
            <>
              {kind === "datetime" && <Wheel label="Dia" pos={s.day} text={DAY_TEXT} onStep={byDays} />}
              <Wheel label="Hora" pos={Math.floor(s.min / 60)} text={HOUR_TEXT} onStep={(by) => byMinutes(by * 60)} />
              <Wheel label="Minuts" pos={s.min} text={MINUTE_TEXT} onStep={byMinutes} />
            </>
          )}
        </div>
        {note?.(d, h)}
        <div className="te-pop-links">
          {more}
          {onClear && <button type="button" className="te-reset wheel-clear" onClick={() => { onClear(); onClose(); }}><Icon name="x" /><span>{clearLabel || (kind === "date" ? "Deixa-ho sense data" : "Deixa-ho sense hora")}</span></button>}
        </div>
    </WheelWindow>
  );
}

// L'inici i la fi d'una fase, en una sola finestra: una roda per a cada hora i,
// al costat de la fi, +15'. Com es mouen l'una amb l'altra ho diu phase-times.
export function SpanPicker({ title, start, end, side, suggest, onDone, onClose }: {
  title: string; start: string; end: string; side: "start" | "end"; suggest?: string;
  onDone: (start: string, end: string) => void; onClose: () => void;
}) {
  const [s, setS] = useState(() => openSpan(start, end, side, roundHour(suggest)));
  const t = spanTimes(s), base = roundHour(suggest);
  const at = (time: string) => wheelState("1970-01-01", time).min;
  const half = (name: string, min: number | null, set: (min: number | null) => void, propose: () => number, by: (n: number) => void, extra?: ReactNode) => (
    <div className="span-half" role="group" aria-label={name}>
      <div className="span-head"><b>{name}</b>{extra}
        {min !== null && <button type="button" className="span-x" title="Deixa-ho sense hora" aria-label={`${name}: deixa-ho sense hora`} onClick={() => set(null)}><Icon name="x" /></button>}
      </div>
      {min === null ? <button type="button" className="span-add" onClick={() => set(propose())}><Icon name="clock" /><span>Posa-hi hora</span></button> : (
        <div className="te-roll two">
          <Wheel label={`${name}: hora`} pos={Math.floor(min / 60)} text={HOUR_TEXT} onStep={(n) => by(n * 60)} />
          <Wheel label={`${name}: minuts`} pos={min} text={MINUTE_TEXT} onStep={by} />
        </div>
      )}
    </div>
  );
  return (
    <WheelWindow title={title} value={`${t.start || "--:--"} – ${t.end || "--:--"}`} sub={rsFormatDuration(t.start, t.end) || " "} onDone={() => onDone(t.start, t.end)} onClose={onClose}>
      <div className="span-pair">
        {half("Inici", s.start, (m) => setS((p) => spanStart(p, m)), () => s.end !== null ? s.end - 15 : at(base), (n) => setS((p) => spanStart(p, (p.start ?? 0) + n)))}
        {half("Fi", s.end, (m) => setS((p) => spanEnd(p, m)), () => s.start !== null ? s.start + 15 : at(base), (n) => setS((p) => spanEnd(p, (p.end ?? 0) + n)),
          <button type="button" className="rs-quarter" title="Un quart d'hora més" aria-label="Fi: un quart d'hora més" disabled={s.end === null && s.start === null} onClick={() => setS(spanLater)}>+15&apos;</button>)}
      </div>
    </WheelWindow>
  );
}

type FieldProps = {
  value: string; onChange: (v: string) => void; title: string;
  optional?: boolean; // es pot tornar a deixar buida
  className?: string; style?: CSSProperties; id?: string;
};

export function FieldButton({ text, empty, title, className, style, id, onClick }: { text: string; empty: boolean; title: string; className?: string; style?: CSSProperties; id?: string; onClick: () => void }) {
  return (
    <button type="button" id={id} className={(className || "field-input") + " wheel-field" + (empty ? " empty" : "")} style={style} aria-haspopup="dialog"
      aria-label={`${title}: ${empty ? "per posar" : text}`} onClick={onClick}>{text}</button>
  );
}

// Casella d'hora ("HH:MM"). Al mòbil obre les rodes; a l'ordinador, la del sistema.
export function TimeField({ value, onChange, title, optional = true, suggest, className = "field-input", style, id }: FieldProps & { suggest?: string }) {
  const phone = usePhone();
  const [open, setOpen] = useState(false);
  if (!phone) return <input id={id} type="time" className={className} style={style} value={value || ""} onChange={(e) => onChange(e.target.value)} />;
  return (
    <>
      <FieldButton id={id} text={value ? value.slice(0, 5) : "--:--"} empty={!value} title={title} className={className} style={style} onClick={() => setOpen(true)} />
      {open && <WheelPicker kind="time" title={title} time={value} suggest={suggest} onDone={(_, h) => { if (h !== value) onChange(h); }} onClear={optional && value ? () => onChange("") : undefined} onClose={() => setOpen(false)} />}
    </>
  );
}

// Casella de data ("AAAA-MM-DD"). "base": la que es proposa si és buida.
export function DateField({ value, onChange, title, optional = false, base, min, hint, className = "field-input", style, id }: FieldProps & { base?: string; min?: string; hint?: string }) {
  const phone = usePhone();
  const [open, setOpen] = useState(false);
  if (!phone) return <input id={id} type="date" className={className} style={style} min={min} title={hint} value={value} onChange={(e) => onChange(e.target.value)} />;
  return (
    <>
      <FieldButton id={id} text={isDate(value) ? formatDate(value) : "Tria la data"} empty={!isDate(value)} title={title} className={className} style={style} onClick={() => setOpen(true)} />
      {open && <WheelPicker kind="date" title={title} date={value} base={base} min={min} onDone={(d) => { if (d !== value) onChange(d); }} onClear={optional && value ? () => onChange("") : undefined} onClose={() => setOpen(false)} />}
    </>
  );
}
