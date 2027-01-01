"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Band, Formation, FormationSlot } from "@/lib/types";
import { formatDateShort } from "@/lib/format";
import { instrumentsFor } from "@/lib/tags";
import { instrumentIconKey } from "@/lib/instruments";
import { arc, freeSize, guessRows, layFormation, layRows, MAX_ROWS, moveTo, nearestRow, placeLabels, rowsOf, slotLabel, slotsFromRows, snapRows, SMALL_STAGE, START_BEND, type StageBox, type StageItem, type StageRow } from "@/lib/formation-layout";
import { InstrumentIcon, InstrumentsSheet } from "@/components/InstrumentPicker";
import { saveFormationAction, deleteFormationAction } from "@/app/(app)/grup/formation-actions";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useDraftQuestion } from "@/lib/leave-question";
import SaveButton from "@/components/SaveButton";
import SaveChangesDialog from "@/components/SaveChangesDialog";
import FormationSaveWhere from "@/components/FormationSaveWhere";
import { gigOf, type FormationDraft } from "@/lib/formations";
import Icon, { type IconName } from "@/components/Icon";

let idCounter = 0;
function nextId(): string {
  idCounter += 1;
  return "fs" + Date.now() + "_" + idCounter;
}

export function formationSummary(f: Formation): string {
  return f.slots.map((s) => slotLabel(f.slots, s)).join(", ");
}

// Les mides de l'escenari a la pantalla, sense comptar si està girat.
export function useStageBox(ref: RefObject<HTMLElement | null>): StageBox {
  const [box, setBox] = useState<StageBox>(SMALL_STAGE);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => { if (el.clientWidth && el.clientHeight) setBox((b) => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight })); };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, [ref]);
  return box;
}

type Point = { x: number; y: number };
type Drag = Point & { id: string; moved: boolean };
type State = { rows: StageRow[]; spots: Record<string, Point>; free: boolean };

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const all = (rows: StageRow[]) => rows.flatMap((r) => r.items);

function begin(f: Formation | null): State {
  const slots = f?.slots || [], rows = rowsOf(slots);
  if (rows || !slots.length) return { rows: rows || [{ bend: START_BEND, items: [] }], spots: {}, free: false };
  return { rows: guessRows(slots), spots: Object.fromEntries(slots.map((s) => [s.id, { x: s.x, y: s.y }])), free: true };
}

// En col·locació lliure, un instrument nou va al primer lloc buit: davant, al
// mig i darrere, del centre cap enfora. Si tot és ple, al centre.
function freeSpot(taken: Point[]): Point {
  for (const y of [70, 46, 20]) for (const x of [50, 34, 66, 18, 82]) if (!taken.some((s) => Math.abs(s.x - x) < 9 && Math.abs(s.y - y) < 13)) return { x, y };
  return { x: 50, y: 50 };
}

function Round({ icon, label, onClick, look = "", ...rest }: { icon: IconName; label: string; onClick: () => void; look?: string; disabled?: boolean; "aria-pressed"?: boolean }) {
  return <button type="button" className={"fm-rb " + look} aria-label={label} title={label} onClick={onClick} {...rest}><Icon name={icon} size={18} /></button>;
}

// Editor d'una formació: l'escenari vist des de dalt, amb el públic a baix. En
// files (com una orquestra, cada una més o menys corbada) o lliure. Al mòbil es
// pot girar per veure'l més gran; no cal que el telèfon tingui el gir activat.
// Des d'un bolo (onSave) es pot canviar però no eliminar, perquè la fan servir tots; i en
// desar-la es pregunta si es canvia sencera o només per a aquell bolo («only»). «onSave» torna l'id amb què s'ha desat.
export default function FormationEditor({ band, formation, date = "", onSave, onClose: shut }: { band: Band; formation: Formation | null; date?: string; onSave?: (f: FormationDraft, only: boolean) => Promise<string>; onClose: () => void }) {
  const router = useRouter();
  const [id, setId] = useState(formation?.id || ""); // un cop desada, la mateixa: desar-la més cops no n'ha de crear cap altra
  const [name, setName] = useState(formation?.name || "");
  const [preferred, setPreferred] = useState(formation?.preferred || false);
  const [st, setSt] = useState<State>(() => begin(formation));
  const [cur, setCur] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [drag, showDrag] = useState<Drag | null>(null);
  const [turned, setTurned] = useState(false);
  const [picking, setPicking] = useState(false);
  const [asking, setAsking] = useState<"" | "leave" | "delete" | "whole">("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [edits, setEdits] = useState(0), [savedAt, setSavedAt] = useState(0), touched = edits !== savedAt; // el que es canvia mentre desa queda pendent
  const touch = () => setEdits((n) => n + 1);
  const [pick, setPick] = useState<boolean | null>(null), going = useRef(false); // per a qui es desa, un cop triat, i si en acabar se'n surt
  const stage = useRef<HTMLDivElement>(null), grab = useRef<(Point & { sx: number; sy: number }) | null>(null), held = useRef<Drag | null>(null), pull = useRef<{ y: number; bend: number } | null>(null);
  const box = useStageBox(stage);
  const { rows, spots, free } = st;
  const own = !!gigOf(id), chooses = !!onSave && !own && pick === null; // «own»: ja només és d'aquest bolo

  const change = (next: Partial<State>) => { setSt((s) => ({ ...s, ...next })); touch(); };

  // Si el telèfon es gira de veritat, ja no cal girar-ho nosaltres.
  useEffect(() => {
    const wide = window.matchMedia("(orientation: landscape)"), back = () => { if (wide.matches) setTurned(false); };
    wide.addEventListener("change", back);
    return () => wide.removeEventListener("change", back);
  }, []);

  // Els instruments que ja toca algú del grup o que ja són a la formació, sense
  // repetir-ne cap; amb «Altres» se n'hi afegeixen més.
  const [palette, setPalette] = useState<string[]>(() => {
    const seen = new Set<string>();
    return [...(formation?.slots || []).map((s) => s.instrument), ...(band.members || []).flatMap((p) => instrumentsFor(p))].filter((i) => i && !seen.has(i.toLowerCase()) && seen.add(i.toLowerCase()));
  });

  const items = all(rows), row = Math.min(cur, rows.length - 1);
  const shown = !free && drag?.moved ? moveTo(rows, drag.id, drag, box).rows : rows;
  const lay = useMemo(() => layRows(shown, box), [shown, box]);
  const at = (id: string): Point => (drag?.moved && drag.id === id ? drag : (free ? spots[id] : lay.at[id]) || { x: 50, y: 50 });
  // Mentre se n'arrossega un, la mida no canvia.
  const freePx = useMemo(() => freeSize(items.map((i) => spots[i.id]).filter(Boolean), box), [rows, spots, box]); // eslint-disable-line react-hooks/exhaustive-deps
  const size = free ? freePx : lay.size, hit = Math.max(size + 4, Math.min(44, size * 1.25));
  const chosen = items.find((i) => i.id === sel), selRow = chosen ? rows.findIndex((r) => r.items.includes(chosen)) : -1;

  // Un sol nom per a cada colla del mateix instrument. Amb molta gent i poc lloc,
  // només els de la fila triada: tocant-ne una altra, surten els seus.
  const roomy = size >= 40 || rows.length < 3;
  const labels = placeLabels(free
    ? items.map((i) => ({ key: i.id, texts: [i.instrument], at: [at(i.id)], above: true }))
    : shown.flatMap((r, i) => {
      if (!roomy && (drag?.moved || i !== row)) return [];
      const runs: StageItem[][] = [];
      r.items.forEach((it) => { const last = runs[runs.length - 1]; if (last && last[0].instrument === it.instrument) last.push(it); else runs.push([it]); });
      return runs.map((run) => ({ key: run[0].id, texts: [run[0].instrument + (run.length > 1 ? " ×" + run.length : "")], at: run.map((x) => lay.at[x.id]), above: !roomy || i === shown.length - 1 }));
    }), items.map((i) => at(i.id)), size, box);

  function point(e: React.PointerEvent | React.MouseEvent): Point {
    const r = stage.current!.getBoundingClientRect();
    return turned ? { x: ((e.clientY - r.top) / r.height) * 100, y: ((r.right - e.clientX) / r.width) * 100 } : { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
  }
  // En un gest ràpid es deixa anar abans que la pantalla s'hagi repintat: el que
  // val és «held», i «drag» només és per pintar-ho.
  const setDrag = (d: Drag | null) => { held.current = d; showDrag(d); };
  function down(e: React.PointerEvent, id: string) {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = point(e), a = at(id);
    grab.current = { x: p.x - a.x, y: p.y - a.y, sx: e.clientX, sy: e.clientY };
    setDrag({ id, ...a, moved: false });
  }
  function move(e: React.PointerEvent) {
    const g = grab.current, now = held.current;
    if (!g || !now || (!now.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 6)) return;
    const p = point(e);
    setDrag({ id: now.id, moved: true, x: clamp(p.x - g.x, 3, 97), y: clamp(p.y - g.y, 5, 93) });
  }
  function up() {
    const d = held.current;
    grab.current = null;
    if (!d) return;
    setDrag(null);
    setSel(d.id);
    if (!d.moved) { if (!free) setCur(rows.findIndex((r) => r.items.some((i) => i.id === d.id))); return; }
    if (free) return change({ spots: { ...spots, [d.id]: { x: d.x, y: d.y } } });
    const to = moveTo(rows, d.id, d, box);
    setCur(to.row);
    change({ rows: to.rows });
  }

  // El nou va al costat del que hi ha triat o, si no, al final de la fila.
  function add(instrument: string) {
    const it = { id: nextId(), instrument }, to = chosen ? selRow : row, pos = chosen ? rows[to].items.indexOf(chosen) + 1 : rows[to].items.length;
    change({
      rows: rows.map((r, i) => (i === to ? { ...r, items: [...r.items.slice(0, pos), it, ...r.items.slice(pos)] } : r)),
      ...(free ? { spots: { ...spots, [it.id]: freeSpot(items.map((i) => spots[i.id]).filter(Boolean)) } } : {}),
    });
    setCur(to);
    setSel(it.id);
  }
  function shift(by: number) {
    if (!chosen) return;
    if (free) return change({ spots: { ...spots, [chosen.id]: { ...spots[chosen.id], x: clamp(spots[chosen.id].x + by * 2, 3, 97) } } });
    const list = [...rows[selRow].items], i = list.indexOf(chosen), j = i + by;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    change({ rows: rows.map((r, k) => (k === selRow ? { ...r, items: list } : r)) });
  }
  function drop() {
    if (!chosen) return;
    const list = rows[selRow].items, i = list.indexOf(chosen);
    setSel(free ? null : (list[i + 1] || list[i - 1])?.id ?? null);
    change({ rows: rows.map((r) => ({ ...r, items: r.items.filter((x) => x !== chosen) })) });
  }
  const bend = (n: number) => change({ rows: rows.map((r, i) => (i === row ? { ...r, bend: clamp(n, 0, 1) } : r)) });
  function addRow() {
    if (rows.length >= MAX_ROWS) return;
    change({ rows: [...rows, { bend: rows[rows.length - 1].bend, items: [] }] });
    setCur(rows.length);
    setSel(null);
  }
  // Treure una fila no treu ningú: passen a la del costat.
  function dropRow() {
    if (rows.length < 2) return;
    const to = row ? row - 1 : 1;
    change({ rows: rows.map((r, i) => (i === to ? { ...r, items: [...r.items, ...rows[row].items] } : r)).filter((_, i) => i !== row) });
    setCur(Math.max(0, row - 1));
  }
  function setFree(on: boolean) {
    if (on === free) return;
    setSel(null);
    if (on) change({ free: true, spots: Object.fromEntries(items.map((i) => [i.id, { x: lay.at[i.id].x, y: lay.at[i.id].y }])) });
    else change({ free: false, rows: snapRows(rows, spots, box) });
  }

  const count = items.length, same = rows.every((r) => Math.abs(r.bend - rows[row].bend) < 0.005), widest = Math.max(...rows.map((r) => r.items.length));
  const leave = () => { going.current = true; if (touched && !saving) setAsking(chooses ? "whole" : "leave"); else if (!saving) onClose(); };
  const release = useDraftQuestion(touched, () => { if (!saving) leave(); }), onClose = () => void release().then(shut);
  // Esc tanca només el que hi ha a sobre, mai la finestra del bolo de sota (per això, en captura).
  const back = useRef(leave);
  back.current = () => { if (saving) return; if (asking) setAsking(""); else if (picking) setPicking(false); else leave(); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); back.current(); } };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  // «Desa» desa i es continua editant. Des d'un bolo, el primer cop es tria per a qui; els altres, igual.
  const done = () => { going.current = false; if (chooses) setAsking("whole"); else void save(own || !!pick); };
  async function save(only: boolean) {
    const at = edits;
    setSaving(true);
    setError("");
    const slots: FormationSlot[] = free ? items.map((i) => ({ ...i, x: Math.round(spots[i.id].x * 10) / 10, y: Math.round(spots[i.id].y * 10) / 10 })) : slotsFromRows(rows);
    try {
      const f = { id: id || null, name: name.trim() || "Formació", preferred: preferred && !only, slots };
      setId(onSave ? await onSave(f, only) : (await saveFormationAction({ ...f, bandId: band.id })).id);
      if (onSave) setPick(only); else router.refresh();
      setSavedAt(at); setAsking(""); setSaving(false);
      if (going.current) onClose();
    } catch { setError("No s'ha pogut desar. Torna-ho a provar."); setSaving(false); setAsking(""); }
  }
  async function remove() {
    if (!id) return;
    setSaving(true);
    try { await deleteFormationAction(band.id, id); onClose(); } catch { setError("No s'ha pogut eliminar. Torna-ho a provar."); setSaving(false); setAsking(""); }
  }

  const line = lay.rows[row];
  return (
    <div className="modal-overlay fm-overlay" onClick={(e) => { if (e.target === e.currentTarget) leave(); }}>
      <div className={"fm-ed" + (turned ? " turned" : "")} role="dialog" aria-modal="true" aria-label="Formació">
        <div className="fm-in">
          <header className="fm-top">
            <Round icon="x" label="Tanca" onClick={leave} look="fm-close" />
            <input className="fm-name" value={name} onChange={(e) => { setName(e.target.value); touch(); }} placeholder="Posa-hi un nom" aria-label="Nom de la formació" />
            <div className="fm-bar">
              <div className="fm-seg" role="group" aria-label="Manera de col·locar">
                <button type="button" aria-pressed={!free} onClick={() => setFree(false)}><Icon name="rows" size={17} />Files</button>
                <button type="button" aria-pressed={free} onClick={() => setFree(true)}><Icon name="dots" size={17} />Lliure</button>
              </div>
              <span className="fm-count">{count} {count === 1 ? "músic" : "músics"}</span>
              {id && !onSave && <Round icon="trash" label="Elimina la formació" look="red" onClick={() => setAsking("delete")} disabled={saving} />}
            </div>
            {!own && <Round icon="star" label="Formació de preferència" look={preferred ? "fav" : ""} aria-pressed={preferred} onClick={() => { setPreferred(!preferred); touch(); }} />}
            <SaveButton dirty={touched} saving={saving} failed={!!error} fresh={!id} help="formacio-desa" onSave={done} />
          </header>

          <div className="fm-stage" ref={stage} onClick={(e) => { if (e.target !== e.currentTarget) return; setSel(null); if (!free) setCur(nearestRow(lay, point(e))); }}>
            {!free && (
              <svg className="fm-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                {lay.rows.map((r, i) => <path key={i} d={arc(r)} className={i === row && !chosen ? "on" : ""} vectorEffect="non-scaling-stroke" />)}
              </svg>
            )}
            <span className="fm-public">PÚBLIC</span>
            {labels.map((l) => <span key={l.key} className="fm-label" style={{ left: l.x + "%", top: l.y + "%" }}>{l.text}</span>)}
            {!free && !chosen && !drag?.moved && count > 1 && [-1, 1].map((side) => (
              <span key={side} className="fm-pull" aria-hidden="true" style={{ left: 50 + side * line.reach + "%", top: line.y(50 + side * line.reach) + "%" }}
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pull.current = { y: point(e).y, bend: rows[row].bend }; }}
                onPointerMove={(e) => { if (pull.current) bend(pull.current.bend + (point(e).y - pull.current.y) / 14); }}
                onPointerUp={() => { pull.current = null; }} onPointerCancel={() => { pull.current = null; }}><i /></span>
            ))}
            {[...items].sort((a, b) => (a.id < b.id ? -1 : 1)).map((i) => {
              const p = at(i.id), live = drag?.moved && drag.id === i.id;
              return (
                <button key={i.id} type="button" className={"fm-slot" + (sel === i.id ? " sel" : "") + (live ? " live" : "")} style={{ left: p.x + "%", top: p.y + "%", width: hit, height: hit }}
                  aria-label={i.instrument + (free ? "" : ", fila " + (rows.findIndex((r) => r.items.includes(i)) + 1))} aria-pressed={sel === i.id}
                  onPointerDown={(e) => down(e, i.id)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { grab.current = null; setDrag(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(i.id); setCur(Math.max(0, rows.findIndex((r) => r.items.includes(i)))); } }}>
                  <span className="fm-disc" style={{ width: size, height: size }}><InstrumentIcon name={i.instrument} icon={instrumentIconKey(i.instrument)} size={Math.round(size * 0.8)} disc /></span>
                </button>
              );
            })}
            {!count && <p className="fm-empty">Toca un instrument per afegir-lo</p>}
            {!free && !turned && widest > 8 && <span className="fm-tip">Gira&apos;l i es veurà més gran</span>}
            <span className="fm-turn"><Round icon="rotate" label={turned ? "Torna'l a posar dret" : "Gira l'escenari"} onClick={() => setTurned(!turned)} /></span>
          </div>

          <div className="fm-tools">
            {!free && (
              <div className="fm-rows" role="group" aria-label="Files">
                {rows.map((r, i) => <button key={i} type="button" className="fm-pill" aria-pressed={i === row} aria-label={`Fila ${i + 1}${i ? "" : ", la de davant"}: ${r.items.length}`} onClick={() => { setCur(i); setSel(null); }}><span className="fm-word">Fila </span>{i + 1} <small>{r.items.length}</small></button>)}
                {rows.length < MAX_ROWS && <button type="button" className="fm-pill plus" aria-label="Afegeix una fila darrere" title="Afegeix una fila darrere" onClick={addRow}><Icon name="plus" size={16} /></button>}
              </div>
            )}
            {chosen ? (
              <div className="fm-card">
                <InstrumentIcon name={chosen.instrument} icon={instrumentIconKey(chosen.instrument)} size={30} />
                <b>{chosen.instrument}</b>
                <Round icon="prev" label="Mou a l'esquerra" onClick={() => shift(-1)} />
                <Round icon="next" label="Mou a la dreta" onClick={() => shift(1)} />
                <Round icon="copy" label="Afegeix-ne un altre igual" onClick={() => add(chosen.instrument)} />
                <Round icon="trash" label="Treu-lo" look="red" onClick={drop} />
              </div>
            ) : !free ? (
              <div className="fm-card">
                <Icon name="flat" size={20} className="fm-dim" />
                <input type="range" min={0} max={100} value={Math.round(rows[row].bend * 100)} onChange={(e) => bend(Number(e.target.value) / 100)} aria-label={`Corba de la fila ${row + 1}`} />
                <Icon name="arc" size={20} className="fm-on" />
                {rows.length > 1 && <button type="button" className="fm-pill" aria-pressed={same} title="Totes les files amb la mateixa corba" onClick={() => change({ rows: rows.map((r) => ({ ...r, bend: rows[row].bend })) })}>Totes igual</button>}
                {rows.length > 1 && <Round icon="trash" label={`Treu la fila ${row + 1}: qui hi ha passa a la del costat`} look="red" onClick={dropRow} />}
              </div>
            ) : <div className="fm-card fm-dim">Arrossega cada músic on vulguis</div>}
            {error && <p className="fm-error" role="alert">{error}</p>}
          </div>

          <div className="fm-pal">
            {palette.map((i) => (
              <button key={i} type="button" className="fm-add" aria-label={`Afegeix ${i}`} onClick={() => add(i)}>
                <InstrumentIcon name={i} icon={instrumentIconKey(i)} size={32} /><span>{i}</span>
              </button>
            ))}
            <button type="button" className="fm-add" onClick={() => setPicking(true)}><span className="fm-plus"><Icon name="plus" size={20} /></span><span>Altres</span></button>
          </div>

          {picking && <InstrumentsSheet title="Altres instruments" value={palette} onChange={setPalette} onClose={() => setPicking(false)} />}
        </div>
      </div>
      {asking === "leave" && <SaveChangesDialog busy={saving} onSave={() => void save(own || !!pick)} onDiscard={onClose} onStay={() => setAsking("")} />}
      {asking === "whole" && <SaveChangesDialog busy={saving} onDiscard={onClose} onStay={() => setAsking("")} where={{ ask: formation ? "On la vols canviar?" : "On la vols fer servir?", choose:
        <FormationSaveWhere now={items.map((i) => at(i.id))} was={formation && Object.values(layFormation(formation.slots, box).at)} day={date && formatDateShort(date)} busy={saving} onSave={(only) => void save(only)} /> }} />}
      {asking === "delete" && <ConfirmDialog title={`Vols eliminar «${name.trim() || "Formació"}»?`} message="Els bolos que la fan servir es quedaran sense formació." confirmLabel="Elimina" busy={saving} onConfirm={remove} onCancel={() => setAsking("")} />}
    </div>
  );
}
