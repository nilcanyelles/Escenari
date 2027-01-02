"use client";

import { useMemo, useState } from "react";
import { addCustomInstrumentAction } from "@/app/instrument-actions";
import Icon from "@/components/Icon";
import Sheet from "@/components/Sheet";
import { useMedia } from "@/components/usePhone";
import { FORMATION_TYPES, INSTRUMENT_CATEGORIES } from "@/lib/instruments";
import { customInstrumentList, INSTRUMENT_ICON_CHOICES, instrumentIconFor, registerCustomInstruments } from "@/lib/tags";
import { normalize } from "@/lib/text";

type Family = { name: string; items: string[] };
const families = (list: { name: string; items: { name: string }[] }[]): Family[] => list.map((c) => ({ name: c.name, items: c.items.map((i) => i.name) }));

// La finestra per triar instruments, la mateixa a tota l'app: cerca, tipus de formació i, per
// famílies, fitxes grans amb la icona i el nom. Els que no hi són es creen aquí mateix, amb la
// icona d'un altre, i surten a «Personalitzats».
// «inline»: sense finestra, com a part d'una pantalla; «first», els que van a dalt de tot.
export default function InstrumentSheet({ title = "Afegeix un instrument", picked, count, inline = false, first, onPick, onClose }: {
  title?: string;
  inline?: boolean; first?: string[];
  picked?: string[]; // se'n poden triar més d'un: els que ja ho estan, marcats
  count?: (name: string) => number; // quants n'hi ha ja
  onPick: (name: string) => void;
  onClose?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [formation, setFormation] = useState("");
  const [naming, setNaming] = useState(""); // un de nou: falta triar-li la icona
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  const [added, setAdded] = useState(0);
  const mouse = useMedia("(hover: hover) and (pointer: fine)");
  const many = !!picked, q = normalize(query.trim()), fresh = query.trim().replace(/\s+/g, " ");
  const isOn = (name: string) => many && picked.some((p) => normalize(p) === normalize(name));

  // Els que ja hi eren i no són enlloc del catàleg (escrits a mà fa temps) també hi surten.
  const [before] = useState(() => picked || []);
  const all = useMemo(() => {
    const own = customInstrumentList(), list = [...families(INSTRUMENT_CATEGORIES), ...(own.length ? [{ name: "Personalitzats", items: own.map((c) => c.name) }] : [])];
    const known = new Set(list.flatMap((c) => c.items).map(normalize)), rest = before.filter((name) => !known.has(normalize(name)));
    const all = rest.length ? [{ name: "Ja triats", items: rest }, ...list] : list;
    if (!first?.length) return all;
    const top = new Set(first.map(normalize));
    return [{ name: "Els teus", items: first }, ...all.map((c) => ({ ...c, items: c.items.filter((name) => !top.has(normalize(name))) })).filter((c) => c.items.length)];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [added]);
  // La cerca mira sempre tot el catàleg, encara que hi hagi una formació triada.
  const shown = q
    ? all.map((c) => ({ ...c, items: c.items.filter((i) => normalize(i).includes(q)) })).filter((c) => c.items.length)
    : formation ? families(FORMATION_TYPES).filter((f) => f.name === formation) : all;
  const found = shown.flatMap((c) => c.items), exact = found.find((i) => normalize(i) === q);

  function enter() {
    const one = exact || (found.length === 1 ? found[0] : "");
    if (!q) return;
    if (one) { onPick(one); setQuery(""); } else if (!found.length) setNaming(fresh);
  }
  async function create(icon: string) {
    setSaving(true); setError("");
    const res = await addCustomInstrumentAction(naming, icon).catch(() => ({ ok: false, error: "No s'ha pogut desar. Torna-ho a provar." }));
    setSaving(false);
    if (!res.ok) { setError(res.error || "No s'ha pogut desar."); return; }
    registerCustomInstruments([{ name: naming, icon }]);
    setAdded((n) => n + 1);
    if (!isOn(naming)) onPick(naming);
    setNaming(""); setQuery("");
  }

  if (naming) {
    return (
      <Sheet alone tall title={naming} sub="Quina icona li posem?" onClose={() => setNaming("")}>
        <div className="me ins-pick">
          {error && <p className="me-error" role="alert">{error}</p>}
          <div className="ins-cards icons">
            {INSTRUMENT_ICON_CHOICES.map((c) => (
              <button key={c.file} type="button" className="ins-card" disabled={saving} onClick={() => create(c.file)}><img src={"/instruments/" + c.file} alt="" loading="lazy" /><span>{c.label}</span></button>
            ))}
          </div>
          <div className="ins-foot two">
            <button type="button" className="me-btn quiet" disabled={saving} onClick={() => setNaming("")}>Torna</button>
            <button type="button" className="me-btn soft" disabled={saving} onClick={() => create("")}>Sense icona</button>
          </div>
        </div>
      </Sheet>
    );
  }
  const body = (
      <div className={"me ins-pick" + (inline ? " inline" : "")}>
        <div className="ins-head">
          <label className="me-find"><Icon name="search" size={18} />
            <input value={query} autoFocus={mouse && !inline} placeholder="Cerca un instrument" aria-label="Cerca un instrument" enterKeyHint="search" onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); enter(); } }} />
          </label>
          {!q && (
            <div className="ins-types" role="group" aria-label="Tipus de formació">
              {["", ...FORMATION_TYPES.map((f) => f.name)].map((f) => <button key={f} type="button" aria-pressed={formation === f} onClick={() => setFormation(f)}>{f || "Tots"}</button>)}
            </div>
          )}
        </div>
        {shown.map((c) => (
          <section key={c.name}>
            <h4>{c.name}</h4>
            <div className="ins-cards">
              {c.items.map((name) => {
                const n = count?.(name) || 0, on = isOn(name);
                return (
                  <button key={name} type="button" className="ins-card" aria-pressed={many ? on : undefined} onClick={() => onPick(name)}>
                    <img src={instrumentIconFor(name)} alt="" loading="lazy" /><span>{name}{n > 0 && <small>Ja n&apos;hi ha {n}</small>}</span>{on && <Icon name="check" size={17} />}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        {q && !exact && <button type="button" className="me-btn soft wide" onClick={() => setNaming(fresh)}><Icon name="plus" size={18} />Afegeix «{fresh}»</button>}
        {many && !inline && <div className="ins-foot"><button type="button" className="me-btn main wide" onClick={onClose}><Icon name="check" size={18} />Fet{picked.length ? ` (${picked.length})` : ""}</button></div>}
      </div>
  );
  return inline ? body : <Sheet alone tall title={title} onClose={() => onClose?.()}>{body}</Sheet>;
}
