"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Band } from "@/lib/types";
import { defaultRouteSheet, isActuacioItem, isParkingItem, isVehicleCount, llocColor, llocIcon, renameLloc, rsBlankItem, stripSectionForDefault, type LlocItem, type RouteSheet } from "@/lib/route-sheet";
import { saveDefaultRouteSheetSectionAction } from "@/app/(app)/grup/actions";
import ParamList from "@/components/ParamList";
import Icon, { type IconName } from "@/components/Icon";
import { GsBtn } from "@/components/GroupParts";
import { SectionIcon, VehicleCountField } from "@/components/RouteSheetFields";
import SaveInBar, { type LeaveAsk } from "@/components/SaveInBar";
import { InfoButton, type InfoRow } from "@/components/ShareBits";

type Section = "lloc" | "schedule" | "hospitalitat" | "tecnic";
type Item = Record<string, unknown>;
const LOOK: { key: Section; title: string; icon?: IconName; add: string; field: "label" | "phase" }[] = [
  { key: "lloc", title: "Llocs", icon: "pin", add: "Afegeix un lloc", field: "label" },
  { key: "schedule", title: "Horaris", icon: "clock", add: "Afegeix una fase", field: "phase" },
  { key: "hospitalitat", title: "Hospitalitat", add: "Afegeix un camp", field: "label" },
  { key: "tecnic", title: "Detalls tècnics", icon: "sliders", add: "Afegeix un camp", field: "label" },
];
// Els noms que l'app necessita tal com són.
const LOCKED: Partial<Record<Section, string[]>> = { schedule: ["concert"], hospitalitat: ["allotjament"], tecnic: ["pantalla led", "contra rider"] };

export const DEFAULTS_HELP: InfoRow[] = [
  { icon: "file", text: "Són els camps que porten els bolos nous. Les hores i les adreces es posen a cada bolo." },
  { icon: "check", text: "Els bolos que ja tenen full de ruta es queden com estan." },
  { icon: "refresh", text: "Cada apartat pot tornar als valors de sèrie d'Escenari." },
];
const NO_CARS: LlocItem = { label: "Número de vehicles", value: "", plates: "" };

// «Valors per defecte»: els camps amb què surt el full de ruta dels bolos nous (els
// mateixos que es desen des d'un bolo amb «Desa com a predeterminat»). Hores,
// adreces i noms són de cada bolo.
export default function GroupDefaults({ band, leaving }: { band: Band; leaving: LeaveAsk }) {
  const router = useRouter();
  // El número de vehicles no és un camp a part: va i ve amb el Pàrquing.
  const read = (d: Band["defaultRouteSheet"] | null) => {
    const rs = defaultRouteSheet({}, d);
    return Object.fromEntries(LOOK.map(({ key }) => [key, (rs[key] as Item[]).filter((it) => key !== "lloc" || !isVehicleCount(it as never))])) as Record<Section, Item[]>;
  };
  const readCars = (d: Band["defaultRouteSheet"] | null) => defaultRouteSheet({}, d).lloc.find(isVehicleCount) || NO_CARS;
  const [cars, setCars] = useState(() => readCars(band.defaultRouteSheet));
  const [rows, setRows] = useState(() => read(band.defaultRouteSheet));
  const [open, setOpen] = useState<Section | "">("");
  const [touched, setTouched] = useState<Section[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const name = (key: Section, it: Item) => String(it[LOOK.find((l) => l.key === key)!.field] || "");
  function change(key: Section, next: Item[]) {
    setRows((r) => ({ ...r, [key]: next }));
    setTouched((t) => (t.includes(key) ? t : [...t, key]));
    setError("");
  }
  // Tal com es desa una secció, amb els vehicles darrere del Pàrquing.
  function pack(key: Section, items: Item[], count: LlocItem): Item[] {
    const clean = stripSectionForDefault(key, items as never) as unknown as Item[];
    let put = false;
    return key !== "lloc" ? clean : clean.flatMap((it) => (!put && isParkingItem(it as never) ? ((put = true), [it, { label: NO_CARS.label, value: count.value || "", plates: count.plates || "" }]) : [it]));
  }
  const isFactory = (key: Section, items: Item[]) => JSON.stringify(pack(key, items, cars)) === JSON.stringify(pack(key, read(null)[key], NO_CARS));
  // Desa tots els apartats que s'han tocat. El que es canvia mentrestant queda pendent.
  async function save(): Promise<boolean> {
    if (busy) return false;
    const list = touched, sent = rows;
    const empty = list.find((key) => !sent[key].some((it) => name(key, it).trim()));
    if (empty) { setOpen(empty); setError("Deixa-hi almenys un camp."); return false; }
    setBusy(true); setError("");
    let at: Section | undefined;
    try {
      for (const key of list) {
        at = key;
        const named = sent[key].filter((it) => name(key, it).trim());
        setTouched((t) => t.filter((k) => k !== key));
        // Una secció buida vol dir que el grup no en té de propis: té els de sèrie.
        await saveDefaultRouteSheetSectionAction(band.id, key, isFactory(key, named) ? [] : pack(key, named, cars));
      }
    } catch {
      setTouched((t) => [...new Set([...t, ...list.slice(list.indexOf(at!))])]);
      setOpen(at!); setError("No s'ha pogut desar. Torna-ho a provar.");
      setBusy(false);
      return false;
    }
    setBusy(false);
    router.refresh();
    return true;
  }
  // Els valors de sèrie d'Escenari. Es veuen a l'acte i es queden en prémer «Desa».
  function reset(key: Section) {
    change(key, read(null)[key]);
    if (key === "lloc") setCars(NO_CARS);
  }
  const rename = (key: Section, it: Item, v: string): Item => (key === "lloc" ? renameLloc(it as LlocItem, v) : { ...it, [LOOK.find((l) => l.key === key)!.field]: v });
  // El que un camp porta a sota: al Pàrquing, quants vehicles i quins; a Dietes i a
  // l'Allotjament, el botó que hi haurà a cada bolo (aquí només es veu).
  function extra(key: Section, it: Item, first: boolean) {
    const l = name(key, it).trim().toLowerCase();
    if (key === "lloc" && first) return (
      <div className="rs-param-extra rs-parking-vehicles"><span>Vehicles</span>
        <VehicleCountField item={cars} ctx={{ vehicles: band.vehicles || [] }} onChange={(p) => { setCars((c) => ({ ...c, ...p })); change("lloc", rows.lloc); }} /></div>
    );
    const what = key !== "hospitalitat" ? "" : it.dietes || l === "dietes" ? "restaurant" : l === "allotjament" ? "hotel" : "";
    return what && <div className="rs-param-extra"><span className="rs-meal-add sample" title="S'afegeix a cada bolo"><span aria-hidden="true">+</span> Afegir {what}</span></div>;
  }

  return (
    <div className="gc-page gs-list" data-help="grup-valors-llista">
      {LOOK.map(({ key, title, icon, add }) => {
        const isOpen = open === key, list = rows[key], factory = isFactory(key, list);
        const parking = key === "lloc" ? list.findIndex((it) => isParkingItem(it as never)) : -1;
        return (
          <section key={key} className="gs-card gc-def">
            <button type="button" className="pm-who" aria-expanded={isOpen} onClick={() => { setOpen(isOpen ? "" : key); setError(""); }}>
              <span className="gr-ic">{icon ? <Icon name={icon} size={18} /> : <SectionIcon title={title} size={18} />}</span>
              <span className="gs-t"><b>{title}</b></span>
              <svg className="pm-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            </button>
            {isOpen && (
              <div className="gc-open rs-form">
                <ParamList
                  items={list.map((it) => ({ label: name(key, it), locked: !!LOCKED[key]?.includes(name(key, it).trim().toLowerCase()), extra: extra(key, it, list.indexOf(it) === parking),
                    ...(key === "lloc" ? { icon: llocIcon(it as LlocItem), color: llocColor(it as LlocItem), gig: isActuacioItem(it as LlocItem) } : {}) }))}
                  onLook={(i, look) => change(key, list.map((x, j) => (j === i ? { ...x, ...look } : x)))}
                  onLabel={(i, v) => change(key, list.map((x, j) => (j === i ? rename(key, x, v) : x)))}
                  onMove={(from, to) => { const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); change(key, next); }}
                  onRemove={(i) => change(key, list.filter((_, j) => j !== i))}
                />
                {error && <p className="gs-error" role="alert">{error}</p>}
                <div className="gc-foot">
                  <GsBtn icon="plus" label={add} text={add} onClick={() => change(key, [...list, rsBlankItem(key as keyof RouteSheet) as Item])} />
                  <GsBtn icon="refresh" label={factory ? "Ja hi ha els valors de sèrie" : "Torna als valors de sèrie"} text="Valors de sèrie" disabled={busy || factory} onClick={() => reset(key)} />
                </div>
              </div>
            )}
          </section>
        );
      })}
      <SaveInBar leaving={leaving} dirty={touched.length > 0} saving={busy} failed={!!error} onSave={save} />
    </div>
  );
}
