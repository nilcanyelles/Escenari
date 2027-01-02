"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Icon from "@/components/Icon";
import { useMedia } from "@/components/usePhone";
import { normalize } from "@/lib/text";

const key = (name: string) => normalize(name).trim().replace(/\s+/g, " ");
export const sameOne = (a: string, b: string) => !!key(a) && key(a) === key(b);

/** Una fila de la llista: la cara, el nom sencer i què hi fa. */
export function PersonRow({ face, name, does, on, off, tag, help, onClick }: { face: ReactNode; name: string; does?: string; on?: boolean; off?: boolean; tag?: ReactNode; help?: string; onClick?: () => void }) {
  const inside = <><span className="stp-face">{face}</span><span className="stp-who"><b>{name}</b>{does && <small>{does}</small>}</span>{tag}</>;
  return onClick ? <button type="button" className="stp-row" aria-pressed={on} disabled={off} data-help={help} onClick={onClick}>{inside}</button> : <div className={"stp-row still" + (off ? " off" : "")}>{inside}</div>;
}

// Qui més hi ha: s'escriu el nom, es tria què hi fa i s'afegeix. Tocant algú de la llista, es canvia o es treu allà
// mateix. Un nom que es quedi a mig escriure també compta: ho fa qui crea (withDraft).
export default function PeopleStep<P extends { name: string }>({ placeholder, me, mine = "", people, draft, blank, choose, face, says, help, onPeople, onDraft }: {
  placeholder: string; me?: ReactNode; mine?: string; people: P[]; draft: P; blank: P;
  choose: (p: P, set: (next: P) => void) => ReactNode; face: (p: P) => ReactNode; says: (p: P) => string;
  help?: string; onPeople: (next: P[]) => void; onDraft: (next: P) => void;
}) {
  const [open, setOpen] = useState<number | null>(null), [twice, setTwice] = useState(false);
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null), grown = useRef(people.length), mouse = useMedia("(hover: hover) and (pointer: fine)");
  const typing = open === null && !!draft.name.trim();
  // La persona que s'acaba d'afegir es veu, encara que la llista sigui llarga.
  useEffect(() => { if (people.length > grown.current) list.current?.lastElementChild?.scrollIntoView({ block: "nearest" }); grown.current = people.length; }, [people.length]);
  const isTwice = (name: string, but = -1) => sameOne(name, mine) || people.some((p, j) => j !== but && sameOne(p.name, name));
  function add() {
    if (!draft.name.trim()) { input.current?.focus(); return; }
    if (isTwice(draft.name)) { setTwice(true); return; }
    onPeople([...people, { ...draft, name: draft.name.trim() }]);
    onDraft(blank);
    input.current?.focus();
  }
  const change = (i: number, next: P) => onPeople(people.map((p, j) => (j === i ? next : p)));
  // Es tanca el que hi hagi obert per obrir-ne un altre (o cap). Sense nom, no és ningú; i si es diu com un altre, s'hi queda.
  function show(next: number | null) {
    const was = open === null ? undefined : people[open];
    if (was && isTwice(was.name, open!)) { setTwice(true); return; }
    setTwice(false);
    if (was && !was.name.trim()) { onPeople(people.filter((_, j) => j !== open)); setOpen(next !== null && next > open! ? next - 1 : next); } else setOpen(next);
  }
  return (
    <>
      <div className="stp-add">
        <label className="stp-field"><input ref={input} aria-label="Nom de la persona" placeholder={placeholder} value={draft.name} autoFocus={mouse} autoComplete="off" autoCapitalize="words" enterKeyHint="done" maxLength={80} data-help={help}
          onFocus={() => show(null)} onChange={(e) => { setTwice(false); onDraft({ ...draft, name: e.target.value }); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} /></label>
        <button type="button" className="stp-plus" aria-label="Afegeix" title="Afegeix" onClick={add}><Icon name="plus" size={22} /></button>
      </div>
      {twice && <p className="stp-note" role="alert">Ja hi ha algú que es diu així. Afegeix-hi un cognom.</p>}
      {typing && <div className="stp-what">{choose(draft, onDraft)}</div>}
      <div className="stp-list" ref={list}>
        {me}
        {people.map((p, i) => open === i ? (
          <div key={i} className="stp-edit">
            <div className="stp-edit-top">
              <label className="stp-field"><input aria-label="Nom" value={p.name} autoComplete="off" autoCapitalize="words" maxLength={80} onChange={(e) => change(i, { ...p, name: e.target.value })} /></label>
              <button type="button" className="stp-out" onClick={() => { setOpen(null); setTwice(false); onPeople(people.filter((_, j) => j !== i)); }}><Icon name="trash" size={17} />Treu</button>
              <button type="button" className="stp-ok" aria-label="Fet" title="Fet" onClick={() => show(null)}><Icon name="check" size={19} /></button>
            </div>
            {choose(p, (next) => change(i, next))}
          </div>
        ) : <PersonRow key={i} face={face(p)} name={p.name} does={says(p)} tag={<Icon name="pencil" size={17} />} onClick={() => show(i)} />)}
      </div>
    </>
  );
}

/** Un nom que hi surt dues vegades, o "". */
export const twiceIn = (names: string[]) => names.find((n, i) => names.slice(0, i).some((x) => sameOne(x, n))) || "";
/** Tothom, amb qui s'hagués quedat a mig escriure. */
export const withDraft = <P extends { name: string }>(people: P[], draft: P): P[] => {
  const all = draft.name.trim() && !people.some((p) => sameOne(p.name, draft.name)) ? [...people, { ...draft, name: draft.name.trim() }] : people;
  return all.map((p) => ({ ...p, name: p.name.trim() })).filter((p) => p.name);
};
