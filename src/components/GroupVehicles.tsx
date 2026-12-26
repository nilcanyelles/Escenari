"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Band, Vehicle } from "@/lib/types";
import { normalize } from "@/lib/text";
import { saveBandVehiclesAction } from "@/app/(app)/grup/actions";
import Icon, { type IconName } from "@/components/Icon";
import Sheet from "@/components/Sheet";
import ConfirmDialog from "@/components/ConfirmDialog";
import { GsBtn, GsEmpty, GsHead } from "@/components/GroupParts";

const EMPTY: Vehicle = { type: "", brand: "", color: "", owner: "", plate: "" };
const TYPES: [string, IconName][] = [["Furgoneta", "van"], ["Cotxe", "car"], ["Autobús", "bus"]];
// El tipus s'escriu lliurement: la icona surt del que hi digui.
const vehicleIcon = (type: string): IconName => (/bus|autocar/.test(normalize(type)) ? "bus" : /cotxe|turisme|coche/.test(normalize(type)) ? "car" : "van");

// Vehicles del grup: es trien a «Matrícules autoritzades» del full de ruta
// en lloc d'escriure-les a mà cada cop.
export default function GroupVehicles({ band, canEdit }: { band: Band; canEdit: boolean }) {
  const router = useRouter();
  const [vehicles, setVehicles] = useState<Vehicle[]>(() => (band.vehicles || []).map((v) => ({ type: v.type || "", brand: v.brand || "", color: v.color || "", owner: v.owner || "", plate: v.plate || "" })));
  const [draft, setDraft] = useState<{ v: Vehicle; i: number | null } | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  async function persist(next: Vehicle[]) {
    const before = vehicles;
    setSaving(true);
    setVehicles(next);
    try {
      await saveBandVehiclesAction(band.id, next);
      setDraft(null);
      router.refresh();
    } catch (err) {
      setVehicles(before);
      alert(String(err instanceof Error ? err.message : err));
    }
    setRemoving(null);
    setSaving(false);
  }
  const what = (v: Vehicle) => [v.type, v.brand].filter(Boolean).join(" · ") || "Vehicle";
  const set = (k: keyof Vehicle) => (e: { target: { value: string } }) => draft && setDraft({ ...draft, v: { ...draft.v, [k]: e.target.value } });

  return (
    <section style={{ "--hue": 230 } as React.CSSProperties}>
      <GsHead title="Vehicles" n={vehicles.length} busy={saving && !draft}>
        {canEdit && <GsBtn icon="plus" label="Afegeix un vehicle" look="tint" data-help="grup-vehicle-afegeix" onClick={() => setDraft({ v: EMPTY, i: null })} />}
      </GsHead>
      {vehicles.length ? (
        <div className="gs-vehicles">
          {vehicles.map((v, i) => (
            <div key={i} className="gs-card gs-vehicle">
              {canEdit && <button type="button" className="gr-hit" aria-label={`Edita ${what(v)} ${v.plate}`} onClick={() => setDraft({ v, i })} />}
              <Icon name={vehicleIcon(v.type)} />
              <div className="gs-t">
                <b><span>{what(v)}</span></b>
                <small>{[v.color, v.owner].filter(Boolean).join(" · ")}</small>
              </div>
              {v.plate && <span className="gs-plate">{v.plate}</span>}
            </div>
          ))}
        </div>
      ) : <GsEmpty icon="van">Guarda&apos;ls aquí i les matrícules ja sortiran al full de ruta</GsEmpty>}

      {draft && removing === null && (
        <Sheet alone title={draft.i === null ? "Afegeix un vehicle" : "Edita el vehicle"} onClose={() => { if (!saving) setDraft(null); }}>
          <div className="gs-form">
            <div className="gs-chips">
              {TYPES.map(([t, icon]) => {
                const on = normalize(draft.v.type) === normalize(t);
                return <button key={t} type="button" className={"ev-chip" + (on ? " on" : "")} aria-pressed={on} onClick={() => setDraft({ ...draft, v: { ...draft.v, type: on ? "" : t } })}><Icon name={icon} />{t}</button>;
              })}
            </div>
            <div className="gs-form-two">
              <input className="field-input" placeholder="Tipus" aria-label="Tipus de vehicle" value={draft.v.type} onChange={set("type")} />
              <input className="field-input" placeholder="Marca i model" aria-label="Marca i model" value={draft.v.brand} onChange={set("brand")} />
              <input className="field-input" placeholder="Color" aria-label="Color" value={draft.v.color} onChange={set("color")} />
              <input className="field-input" placeholder="De qui és" aria-label="De qui és" value={draft.v.owner} onChange={set("owner")} />
            </div>
            <input className="field-input" placeholder="Matrícula" aria-label="Matrícula" autoCapitalize="characters" value={draft.v.plate} onChange={set("plate")} />
            <div className={"te-sheet-foot" + (draft.i === null ? "" : " two")}>
              {draft.i !== null && <button type="button" className="btn-danger-outline" disabled={saving} onClick={() => setRemoving(draft.i)}>Elimina</button>}
              <button type="button" className="btn-save" data-help="grup-vehicle-desa" disabled={saving || !Object.values(draft.v).some((x) => x.trim())}
                onClick={() => persist(draft.i === null ? vehicles.concat([draft.v]) : vehicles.map((v, j) => (j === draft.i ? draft.v : v)))}>{saving ? "Desant…" : "Desa"}</button>
            </div>
          </div>
        </Sheet>
      )}
      {removing !== null && (
        <ConfirmDialog title="Eliminar el vehicle?" message={<>S&apos;eliminarà <strong>{what(vehicles[removing])} {vehicles[removing].plate}</strong> de la llista del grup.</>} busy={saving}
          onCancel={() => setRemoving(null)} onConfirm={() => persist(vehicles.filter((_, j) => j !== removing))} />
      )}
    </section>
  );
}
