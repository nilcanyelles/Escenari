"use client";

import { useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import type { Band } from "@/lib/types";
import { defaultRouteSheet, isParkingItem, isVehicleCount, rsBlankItem, stripSectionForDefault, type RouteSheet } from "@/lib/route-sheet";
import { saveDefaultRouteSheetSectionAction } from "@/app/(app)/grup/actions";
import ParamList from "@/components/ParamList";
import Icon, { type IconName } from "@/components/Icon";
import { GsBtn } from "@/components/GroupParts";

type Section = "lloc" | "schedule" | "hospitalitat" | "contacts" | "tecnic";
type Item = Record<string, unknown>;
const LOOK: { key: Section; title: string; icon: IconName; hue: number; add: string; field: "label" | "phase" | "role" }[] = [
  { key: "lloc", title: "Llocs", icon: "pin", hue: 330, add: "Afegeix un lloc", field: "label" },
  { key: "schedule", title: "Horaris", icon: "clock", hue: 290, add: "Afegeix una fase", field: "phase" },
  { key: "hospitalitat", title: "Hospitalitat", icon: "sleep", hue: 75, add: "Afegeix un camp", field: "label" },
  { key: "contacts", title: "Contactes", icon: "phone", hue: 230, add: "Afegeix un càrrec", field: "role" },
  { key: "tecnic", title: "Detalls tècnics", icon: "sliders", hue: 155, add: "Afegeix un camp", field: "label" },
];
// Els noms que l'app necessita tal com són.
const LOCKED: Partial<Record<Section, string[]>> = { schedule: ["concert"], hospitalitat: ["allotjament"], tecnic: ["pantalla led", "contra rider"] };

// «Valors per defecte»: els camps amb què surt el full de ruta dels bolos nous (els
// mateixos que es desen des d'un bolo amb «Desa com a predeterminat»). Hores,
// adreces i noms són de cada bolo.
export default function GroupDefaults({ band }: { band: Band }) {
  const router = useRouter();
  // El número de vehicles no és un camp a part: va i ve amb el Pàrquing.
  const read = (d: Band["defaultRouteSheet"] | null) => {
    const rs = defaultRouteSheet({}, d);
    return Object.fromEntries(LOOK.map(({ key }) => [key, (rs[key] as Item[]).filter((it) => key !== "lloc" || !isVehicleCount(it as never))])) as Record<Section, Item[]>;
  };
  const [rows, setRows] = useState(() => read(band.defaultRouteSheet));
  const [own, setOwn] = useState(() => LOOK.map((l) => l.key).filter((k) => ((band.defaultRouteSheet?.[k] as unknown[]) || []).length));
  const [open, setOpen] = useState<Section | "">("");
  const [touched, setTouched] = useState<Section[]>([]);
  const [busy, setBusy] = useState(false), [saved, setSaved] = useState<Section | "">(""), [error, setError] = useState("");
  const name = (key: Section, it: Item) => String(it[LOOK.find((l) => l.key === key)!.field] || "");
  function change(key: Section, next: Item[]) {
    setRows((r) => ({ ...r, [key]: next }));
    setTouched((t) => (t.includes(key) ? t : [...t, key]));
    setSaved(""); setError("");
  }
  async function send(key: Section, items: Item[]) {
    setBusy(true); setError("");
    try {
      await saveDefaultRouteSheetSectionAction(band.id, key, items);
      setOwn((o) => (items.length ? [...new Set([...o, key])] : o.filter((k) => k !== key)));
      setTouched((t) => t.filter((k) => k !== key));
      setSaved(key);
      router.refresh();
    } catch {
      setError("No s'ha pogut desar. Torna-ho a provar.");
    }
    setBusy(false);
  }
  function save(key: Section) {
    const named = rows[key].filter((it) => name(key, it).trim());
    if (!named.length) return setError("Deixa-hi almenys un camp.");
    setRows((r) => ({ ...r, [key]: named }));
    let clean = stripSectionForDefault(key, named as never) as unknown as Item[];
    if (key === "lloc") clean = clean.flatMap((it) => (isParkingItem(it as never) ? [it, { label: "Número de vehicles", value: "" }] : [it]));
    return send(key, clean);
  }
  // Tornar als camps d'Escenari: una secció buida vol dir que el grup no en té de propis.
  function reset(key: Section) {
    setRows((r) => ({ ...r, [key]: read(null)[key] }));
    return send(key, []);
  }

  return (
    <div className="gc-page gs-list" data-help="grup-valors-llista">
      <p className="gc-note"><Icon name="file" size={14} /> Els camps que porten els bolos nous. Les hores i les adreces es posen a cada bolo.</p>
      {LOOK.map(({ key, title, icon, hue, add }) => {
        const isOpen = open === key, list = rows[key];
        return (
          <section key={key} className="gs-card gc-def" style={{ "--hue": hue } as CSSProperties}>
            <button type="button" className="pm-who" aria-expanded={isOpen} onClick={() => { setOpen(isOpen ? "" : key); setError(""); }}>
              <span className="gr-ic"><Icon name={icon} size={18} /></span>
              <span className="gs-t"><b>{title}</b><small className="gc-wrap">{list.map((it) => name(key, it).trim()).filter(Boolean).join(" · ") || "Una fila en blanc"}</small></span>
              <svg className="pm-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            </button>
            {isOpen && (
              <div className="gc-open rs-form">
                <ParamList
                  items={list.map((it) => ({ label: name(key, it), locked: !!LOCKED[key]?.includes(name(key, it).trim().toLowerCase()) }))}
                  onLabel={(i, v) => change(key, list.map((x, j) => (j === i ? { ...x, [LOOK.find((l) => l.key === key)!.field]: v } : x)))}
                  onMove={(from, to) => { const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); change(key, next); }}
                  onRemove={(i) => change(key, list.filter((_, j) => j !== i))}
                />
                {error && <p className="gs-error" role="alert">{error}</p>}
                <div className="gc-foot">
                  <GsBtn icon="plus" label={add} text={add} onClick={() => change(key, [...list, rsBlankItem(key as keyof RouteSheet) as Item])} />
                  {own.includes(key) && <GsBtn icon="refresh" label="Torna als camps d'Escenari" title="Torna als camps d'Escenari" disabled={busy} onClick={() => reset(key)} />}
                  <button type="button" className="btn-save" disabled={busy || !touched.includes(key)} onClick={() => save(key)}>{busy ? "Desant…" : saved === key ? "Desat ✓" : "Desa"}</button>
                </div>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
