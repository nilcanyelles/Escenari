"use client";

import Icon from "@/components/Icon";
import { useMemo, useState } from "react";
import { INSTRUMENT_CATEGORIES, FORMATION_TYPES, InstrumentSvg, instrumentIconKey } from "@/lib/instruments";
import { instrumentIconFit, instrumentIconFor, customInstrumentList, registerCustomInstruments, INSTRUMENT_ICON_CHOICES } from "@/lib/tags";
import { normalize } from "@/lib/text";
import { addCustomInstrumentAction } from "@/app/instrument-actions";

// Per als instruments amb una imatge (public/instruments/), es mostra
// aquesta abans que la icona vectorial genèrica. Amb `disc`, omple la rodona
// d'una formació (.fm-disc): el cos s'hi talla i la punta en surt una mica.
export function InstrumentIcon({ name, icon, size = 15, disc = false }: { name: string; icon: Parameters<typeof InstrumentSvg>[0]["icon"]; size?: number; disc?: boolean }) {
  const photo = instrumentIconFor(name);
  if (photo && disc) return <img className={"fm-pic " + instrumentIconFit(photo)} src={photo} alt="" />;
  if (photo) return <img className="instr-photo-icon" src={photo} alt="" style={{ width: size, height: size }} />;
  return <InstrumentSvg icon={icon} size={size} />;
}

// Selector d'instruments: cerca en viu, agrupat per família, selecció múltiple
// amb un clic. Els que no són al catàleg s'afegeixen com a instrument
// personalitzat, triant-li la icona d'un altre instrument; a partir
// d'aleshores surten a "Personalitzats" per a tothom.
export default function InstrumentPicker({
  value,
  onChange,
}: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [customTick, setCustomTick] = useState(0);
  const [iconPickerFor, setIconPickerFor] = useState<string | null>(null);
  const [savingCustom, setSavingCustom] = useState(false);
  // Per defecte, agrupat per família (com sempre); triant un tipus de
  // formació del selector de filtres, es veuen només els instruments
  // habituals d'aquell estil — un instrument hi pot sortir a més d'una
  // formació, no cal que siguin exclusius.
  const [formation, setFormation] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const q = normalize(query.trim());

  const selectedLower = useMemo(() => new Set(value.map((v) => v.toLowerCase())), [value]);

  const allCategories = useMemo(() => {
    if (formation) {
      const f = FORMATION_TYPES.find((ft) => ft.name === formation);
      return f ? [f] : [];
    }
    const custom = customInstrumentList();
    if (!custom.length) return INSTRUMENT_CATEGORIES;
    return INSTRUMENT_CATEGORIES.concat([{ name: "Personalitzats", items: custom.map((c) => ({ name: c.name, icon: instrumentIconKey(c.name) })) }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customTick, formation]);

  // La cerca sempre mira a tot el catàleg, encara que hi hagi un filtre de
  // formació actiu: el filtre només restringeix la llista quan no es cerca.
  const searchCategories = useMemo(() => {
    const custom = customInstrumentList();
    if (!custom.length) return INSTRUMENT_CATEGORIES;
    return INSTRUMENT_CATEGORIES.concat([{ name: "Personalitzats", items: custom.map((c) => ({ name: c.name, icon: instrumentIconKey(c.name) })) }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customTick]);

  const categories = useMemo(() => {
    if (!q) return allCategories;
    return searchCategories.map((c) => ({
      name: c.name,
      items: c.items.filter((i) => normalize(i.name).includes(q)),
    })).filter((c) => c.items.length > 0);
  }, [q, allCategories, searchCategories]);

  const exactMatch = useMemo(
    () => searchCategories.some((c) => c.items.some((i) => normalize(i.name) === q)),
    [q, searchCategories]
  );

  function toggle(name: string) {
    if (selectedLower.has(name.toLowerCase())) {
      onChange(value.filter((v) => v.toLowerCase() !== name.toLowerCase()));
    } else {
      onChange([...value, name]);
    }
  }

  function startCustom() {
    const custom = query.trim();
    if (!custom || selectedLower.has(custom.toLowerCase())) return;
    setIconPickerFor(custom);
  }

  async function confirmCustom(icon: string) {
    const name = iconPickerFor;
    if (!name) return;
    setSavingCustom(true);
    const res = await addCustomInstrumentAction(name, icon);
    if (!res.ok) { alert(res.error); setSavingCustom(false); return; }
    registerCustomInstruments([{ name, icon }]);
    setCustomTick((t) => t + 1);
    onChange([...value, name]);
    setIconPickerFor(null);
    setQuery("");
    setSavingCustom(false);
  }

  return (
    <div className="instr-picker">
      {value.length > 0 && (
        <div className="chip-row" style={{ marginBottom: 8 }}>
          {value.map((inst) => (
            <span className="instrument-chip" key={inst}>
              <InstrumentIcon name={inst} icon={instrumentIconKey(inst)} />
              {inst}
              <button type="button" onClick={() => toggle(inst)} aria-label={`Treu ${inst}`}>✕</button>
            </span>
          ))}
        </div>
      )}
      <div className="instr-search-row">
        <input
          className="field-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              const first = categories[0]?.items[0];
              if (first && exactMatch) toggle(first.name);
              else if (first && categories.length === 1 && categories[0].items.length === 1) toggle(first.name);
              else if (!first) startCustom();
            }
          }}
          placeholder="Cerca un instrument…"
        />
        <div className="instr-filter-wrap">
          <button
            type="button" className={"instr-filter-btn" + (formation ? " active" : "")}
            title="Filtra per tipus de formació" onClick={() => setFilterOpen((v) => !v)}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
          </button>
          {filterOpen && (
            <>
              <div className="instr-filter-backdrop" onClick={() => setFilterOpen(false)} />
              <div className="instr-filter-menu">
                <button type="button" className={"instr-filter-item" + (!formation ? " active" : "")} onClick={() => { setFormation(null); setFilterOpen(false); }}>
                  Tots els instruments
                </button>
                <div className="instr-filter-sep" />
                {FORMATION_TYPES.map((f) => (
                  <button
                    key={f.name} type="button" className={"instr-filter-item" + (formation === f.name ? " active" : "")}
                    onClick={() => { setFormation(f.name); setFilterOpen(false); }}
                  >{f.name}</button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      {iconPickerFor ? (
        <div className="instr-panel instr-custom-panel">
          <div className="instr-cat-title">Tria una icona per a «{iconPickerFor}»</div>
          <div className="t-dim" style={{ fontSize: 12 }}>Fes servir la d&apos;un instrument semblant: es veurà a tot arreu on surti «{iconPickerFor}».</div>
          <div className="instr-icon-grid">
            {INSTRUMENT_ICON_CHOICES.map((c) => (
              <button key={c.file} type="button" className="instr-icon-choice" disabled={savingCustom} title={c.label} onClick={() => confirmCustom(c.file)}>
                <img src={"/instruments/" + c.file} alt="" />
                <span>{c.label}</span>
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn-outline" disabled={savingCustom} onClick={() => setIconPickerFor(null)}>Cancel·la</button>
            <button type="button" className="btn-ghost-sm" disabled={savingCustom} onClick={() => confirmCustom("")}>Sense icona</button>
          </div>
        </div>
      ) : (
        <div className="instr-panel">
          {categories.map((c) => (
            <div key={c.name}>
              <div className="instr-cat-title">{c.name}</div>
              <div className="instr-grid">
                {c.items.map((i) => {
                  const active = selectedLower.has(i.name.toLowerCase());
                  return (
                    <button
                      key={i.name}
                      type="button"
                      className={"instr-pill" + (active ? " active" : "")}
                      onClick={() => toggle(i.name)}
                    >
                      <InstrumentIcon name={i.name} icon={i.icon} />
                      {i.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {q && !exactMatch && (
            <button type="button" className="btn-ghost-sm" onClick={startCustom}>
              + Afegeix «{query.trim()}» com a instrument nou
            </button>
          )}
        </div>
      )}
    </div>
  );
}
