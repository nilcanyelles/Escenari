"use client";

import { useState } from "react";
import Icon from "@/components/Icon";
import Sheet from "@/components/Sheet";
import { useMedia } from "@/components/usePhone";
import { CREW_FAMILIES, CrewRoleSvg, crewRoleIconKey } from "@/lib/crewRoles";
import { normalize } from "@/lib/text";

// La finestra per triar funcions de crew: la mateixa que la dels instruments
// (InstrumentSheet), amb les funcions. Una que no hi sigui s'hi afegeix amb el seu nom.
export default function CrewSheet({ title = "Funcions de crew", value, onChange, onClose }: { title?: string; value: string[]; onChange: (next: string[]) => void; onClose: () => void }) {
  const [query, setQuery] = useState(""), [family, setFamily] = useState("");
  const mouse = useMedia("(hover: hover) and (pointer: fine)");
  const q = normalize(query.trim()), fresh = query.trim().replace(/[,\s]+/g, " ").trim();
  const isOn = (name: string) => value.some((v) => normalize(v) === normalize(name));
  // Les que no són al catàleg (escrites a mà) també hi surten, i en desmarcar-les no marxen.
  const [own, setOwn] = useState(() => value.filter((v) => !CREW_FAMILIES.some((f) => f.items.some((i) => normalize(i) === normalize(v)))));
  const all = own.length ? [{ name: "Ja triades", items: own }, ...CREW_FAMILIES] : CREW_FAMILIES;
  const shown = q ? all.map((f) => ({ ...f, items: f.items.filter((i) => normalize(i).includes(q)) })).filter((f) => f.items.length) : family ? all.filter((f) => f.name === family) : all;
  const found = shown.flatMap((f) => f.items), exact = found.find((i) => normalize(i) === q);

  const pick = (name: string) => onChange(isOn(name) ? value.filter((v) => normalize(v) !== normalize(name)) : [...value, name]);
  function create() {
    if (!fresh) return;
    setOwn((o) => [...o, fresh]);
    if (!isOn(fresh)) onChange([...value, fresh]);
    setQuery("");
  }
  function enter() {
    const one = exact || (found.length === 1 ? found[0] : "");
    if (!q) return;
    if (one) { pick(one); setQuery(""); } else if (!found.length) create();
  }
  return (
    <Sheet alone tall title={title} onClose={onClose}>
      <div className="me ins-pick">
        <div className="ins-head">
          <label className="me-find"><Icon name="search" size={18} />
            <input value={query} autoFocus={mouse} placeholder="Cerca una funció" aria-label="Cerca una funció" enterKeyHint="search" onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); enter(); } }} />
          </label>
          {!q && (
            <div className="ins-types" role="group" aria-label="Tipus de funció">
              {["", ...CREW_FAMILIES.map((f) => f.name)].map((f) => <button key={f} type="button" aria-pressed={family === f} onClick={() => setFamily(f)}>{f || "Totes"}</button>)}
            </div>
          )}
        </div>
        {shown.map((f) => (
          <section key={f.name}>
            <h4>{f.name}</h4>
            <div className="ins-cards">
              {f.items.map((name) => {
                const on = isOn(name);
                return (
                  <button key={name} type="button" className="ins-card crew" aria-pressed={on} onClick={() => pick(name)}>
                    <CrewRoleSvg icon={crewRoleIconKey(name)} size={28} /><span>{name}</span>{on && <Icon name="check" size={17} />}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        {q && !exact && <button type="button" className="me-btn soft wide" onClick={create}><Icon name="plus" size={18} />Afegeix «{fresh}»</button>}
        <div className="ins-foot"><button type="button" className="me-btn main wide" onClick={onClose}><Icon name="check" size={18} />Fet{value.length ? ` (${value.length})` : ""}</button></div>
      </div>
    </Sheet>
  );
}
