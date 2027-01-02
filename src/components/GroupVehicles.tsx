"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Band, Vehicle } from "@/lib/types";
import { normalize } from "@/lib/text";
import { MAX_SEATS } from "@/lib/trips";
import { cleanSeats, vehicleIcon, vehicleName } from "@/lib/vehicles";
import { saveBandVehiclesAction } from "@/app/(app)/grup/actions";
import Dropdown from "@/components/Dropdown";
import Icon from "@/components/Icon";
import Sheet from "@/components/Sheet";
import ConfirmDialog from "@/components/ConfirmDialog";
import { GsBtn, GsEmpty, GsHead } from "@/components/GroupParts";
import SaveButton from "@/components/SaveButton";
import { useSaveQuestion } from "@/components/useSaveQuestion";

const EMPTY: Vehicle = { type: "", brand: "", color: "", owner: "", plate: "" };
const GROUP = "Del grup", RENT = "De lloguer", OTHER = "*altre"; // «*altre» no es desa mai: obre el camp per escriure'l

// Vehicles del grup: es trien a «Matrícules autoritzades» del full de ruta
// en lloc d'escriure-les a mà cada cop, i les places van als viatges.
// «head»: a la llista de tots els grups, el nom del grup en lloc del títol.
export default function GroupVehicles({ band, canEdit, me, head }: { band: Band; canEdit: boolean; me?: string; head?: ReactNode }) {
  const router = useRouter();
  const [vehicles, setVehicles] = useState<Vehicle[]>(() => (band.vehicles || []).map((v) => ({ type: v.type || "", brand: v.brand || "", color: v.color || "", owner: v.owner || "", plate: v.plate || "", seats: cleanSeats(v.seats) })));
  const [draft, setDraft] = useState<{ v: Vehicle; was: Vehicle; i: number | null; other?: boolean } | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  const people = [...new Map([...band.members, ...band.crew].map((p) => [normalize(p.name), p.name])).values()];
  const shown = (n: string) => n + (me && normalize(n) === normalize(me) ? " (tu)" : "");
  async function persist(next: Vehicle[]): Promise<boolean> {
    const before = vehicles;
    let ok = true;
    setSaving(true); setError("");
    setVehicles(next);
    try {
      await saveBandVehiclesAction(band.id, next);
      router.refresh();
    } catch {
      ok = false;
      setVehicles(before);
      setError("No s'ha pogut desar. Torna-ho a provar.");
    }
    setRemoving(null);
    setSaving(false);
    return ok;
  }
  const put = (p: Partial<Vehicle>) => setDraft((d) => d && { ...d, v: { ...d.v, ...p } });
  // Els d'abans tenien el color a part: en editar-los, tot va al mateix camp.
  const begin = (v: Vehicle, i: number | null) => { setError(""); setDraft({ v, was: v, i }); };
  const edit = (v: Vehicle, i: number) => begin({ ...v, brand: vehicleName(v) === "Vehicle" ? "" : vehicleName(v), color: "" }, i);
  const owners = [GROUP, ...people, RENT];
  const seats = draft?.v.seats;
  // Un que ja hi era es desa i es continua editant; un de nou s'afegeix i es tanca.
  async function save(): Promise<boolean> {
    if (!draft || saving) return false;
    if (!(draft.v.brand.trim() || draft.v.plate.trim())) { setError("Escriu el model o la matrícula."); return false; }
    const sent = draft.v;
    const v = { ...draft.v, brand: draft.v.brand.trim(), owner: draft.v.owner.trim(), plate: draft.v.plate.replace(/[,;\s]+/g, " ").trim() };
    if (!(await persist(draft.i === null ? vehicles.concat([v]) : vehicles.map((x, j) => (j === draft.i ? v : x))))) return false;
    setDraft((d) => d && { ...d, v: d.v === sent ? v : d.v, was: v });
    return true;
  }
  const dirty = !!draft && JSON.stringify(draft.v) !== JSON.stringify(draft.was);
  const { leave, done, dialog } = useSaveQuestion({ dirty, saving, onSave: save, close: () => setDraft(null) });

  return (
    <section style={{ "--hue": 230 } as React.CSSProperties}>
      {head || <GsHead title="Vehicles" n={vehicles.length} busy={saving && !draft}>
        {canEdit && <GsBtn icon="plus" label="Afegeix un vehicle" look="tint" data-help="grup-vehicle-afegeix" onClick={() => begin(EMPTY, null)} />}
      </GsHead>}
      {vehicles.length ? (
        <div className="gs-vehicles">
          {vehicles.map((v, i) => (
            <div key={i} className="gs-card gs-vehicle">
              {canEdit && <button type="button" className="gr-hit" aria-label={`Edita ${vehicleName(v)} ${v.plate}`} onClick={() => edit(v, i)} />}
              <span className="gr-ic"><Icon name={vehicleIcon(v)} size={20} /></span>
              <div className="gv-t">
                <b>{vehicleName(v)}</b>
                {v.owner && <small>{shown(v.owner)}</small>}
                {(v.plate || v.seats) && (
                  <p>
                    {v.plate && <span className="gv-plate"><span className="sr-only">Matrícula </span>{v.plate}</span>}
                    {v.seats && <span className="gv-seats"><Icon name="users" size={14} />{v.seats}<span className="sr-only"> places</span></span>}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : <GsEmpty icon="van">Guarda&apos;ls aquí i les matrícules ja sortiran al full de ruta</GsEmpty>}

      {draft && removing === null && (
        <Sheet alone title={draft.i === null ? "Afegeix un vehicle" : "Edita el vehicle"} onClose={() => leave()}
          action={draft.i !== null && <SaveButton dirty={dirty} saving={saving} failed={!!error} help="grup-vehicle-desa" onSave={() => void save()} />}>
          <div className="gs-form">
            <div>
              <label className="form-label" htmlFor="gv-name">Model i color</label>
              <input id="gv-name" className="field-input" placeholder="Renault Trafic blanca" value={draft.v.brand} onChange={(e) => put({ brand: e.target.value })} />
            </div>
            <div>
              <span className="form-label">Propietari</span>
              <Dropdown className="field-input" title="Propietari" reveal value={draft.other ? OTHER : draft.v.owner} label={draft.other ? "Algú altre" : draft.v.owner ? shown(draft.v.owner) : "Tria de qui és"}
                onChange={(e) => { const to = e.target.value; setDraft({ ...draft, other: to === OTHER, v: { ...draft.v, owner: to === OTHER ? "" : to } }); }}>
                {owners.map((n) => <option key={n} value={n}>{shown(n)}</option>)}
                {draft.v.owner && !draft.other && !owners.includes(draft.v.owner) && <option value={draft.v.owner}>{draft.v.owner}</option>}
                <option value={OTHER}>Algú altre…</option>
              </Dropdown>
              {draft.other && <input className="field-input gv-other" autoFocus placeholder="Nom" aria-label="Nom del propietari" value={draft.v.owner} onChange={(e) => put({ owner: e.target.value })} />}
            </div>
            <div className="gv-two">
              <div>
                <label className="form-label" htmlFor="gv-plate">Matrícula</label>
                <input id="gv-plate" className="field-input" placeholder="1234 ABC" autoCapitalize="characters" autoComplete="off" value={draft.v.plate} onChange={(e) => put({ plate: e.target.value.toUpperCase() })} />
              </div>
              <div>
                <span className="form-label">Places</span>
                <div className="gv-step">
                  <button type="button" aria-label="Una plaça menys" disabled={seats === 1} onClick={() => put({ seats: seats ? seats - 1 : 5 })}>−</button>
                  <output aria-live="polite">{seats ?? "—"}</output>
                  <button type="button" aria-label="Una plaça més" disabled={seats === MAX_SEATS} onClick={() => put({ seats: seats ? seats + 1 : 5 })}>+</button>
                </div>
              </div>
            </div>
            {error && <p className="sh-error" role="alert">{error}</p>}
            <div className="te-sheet-foot">
              {draft.i !== null ? <button type="button" className="btn-danger-outline" disabled={saving} onClick={() => setRemoving(draft.i)}>Elimina</button>
              : <button type="button" className="btn-save" data-help="grup-vehicle-desa" disabled={saving || !(draft.v.brand.trim() || draft.v.plate.trim())} onClick={async () => { if (await save()) done(); }}>{saving ? "Desant…" : "Desa"}</button>}
            </div>
          </div>
        </Sheet>
      )}
      {removing !== null && (
        <ConfirmDialog title="Eliminar el vehicle?" message={<>S&apos;eliminarà <strong>{vehicleName(vehicles[removing])} {vehicles[removing].plate}</strong> de la llista del grup.</>} busy={saving}
          onCancel={() => setRemoving(null)} onConfirm={async () => { if (await persist(vehicles.filter((_, j) => j !== removing))) done(); }} />
      )}
      {dialog}
    </section>
  );
}
