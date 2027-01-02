"use client";

import { useRef, useState } from "react";
import type { Concert, Band, Formation, Person, BackupPerson } from "@/lib/types";
import { setConvocatoriaAction } from "@/app/(app)/concerts/actions";
import { excludedNames, playsAt } from "@/lib/callup";
import { normalize } from "@/lib/text";
import { instrumentsFor, instrumentIconFor, personPhotoDataUri } from "@/lib/tags";
import VerifiedTick from "@/components/VerifiedTick";

function EditIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path></svg>
  );
}

// Fila d'assistència de només lectura, mateix format que la targeta d'equip
// (foto, nom, xips d'instrument). Amb una formació concreta assignada, els
// músics que hi toquen surten tal com s'han seleccionat (instrument de la
// plaça, ressaltat), independentment del que digui la convocatòria — una
// formació només cobreix músics, així que l'equip tècnic (o algú no
// assignat a cap plaça) que hagi confirmat "sí" també hi surt, amb els
// seus instruments/càrrec sense ressaltar. Sense formació, tothom surt
// només pel que hagi confirmat a la convocatòria, com fins ara.
export function AttendingRows({ concert, people, backups, activeFormation, linkedSet, photosByName }: {
  concert: Concert; people: Person[]; backups: BackupPerson[]; activeFormation: Formation | null;
  linkedSet: Set<string>; photosByName: Record<string, string>;
}) {
  type Row = { key: string; name: string; chips: { label: string; highlighted: boolean }[] };
  const rows: Row[] = [];
  const already = new Set<string>();
  if (activeFormation) {
    const bySlotName: Record<string, string[]> = {};
    activeFormation.slots.forEach((s) => {
      const n = (concert.formationAssignments || {})[s.id];
      // Qui té plaça però ha dit que no no ve: hi surt el seu suplent, si en té.
      if (!n || (concert.attendance || {})[n] === "no") return;
      (bySlotName[n] = bySlotName[n] || []).push(s.instrument);
    });
    Object.entries(bySlotName).forEach(([name, instruments]) => {
      rows.push({ key: name, name, chips: instruments.map((label) => ({ label, highlighted: true })) });
      already.add(normalize(name));
    });
  }
  const attendance = concert.attendance || {};
  const substitutes = concert.substitutes || {};
  people.forEach((p) => {
    if (already.has(normalize(p.name))) return;
    const a = attendance[p.name];
    const sub = substitutes[p.name];
    if (a === "yes") {
      rows.push({ key: p.name, name: p.name, chips: playsAt(p, activeFormation?.slots, concert.formationAssignments, concert.personRoles).map((label) => ({ label, highlighted: false })) });
      already.add(normalize(p.name));
    } else if (a === "no" && sub && !already.has(normalize(sub))) {
      const subPerson = backups.find((b) => normalize(b.name) === normalize(sub));
      const labels = subPerson
        ? (subPerson.instruments?.length ? subPerson.instruments : (subPerson.role ? [subPerson.role] : []))
        : instrumentsFor(p);
      rows.push({ key: p.name + "-sub", name: sub, chips: labels.map((label) => ({ label, highlighted: false })) });
      already.add(normalize(sub));
    }
  });
  if (rows.length === 0) {
    return <span className="t-dim" style={{ fontSize: 13 }}>Encara ningú ha confirmat.</span>;
  }
  return (
    <div className="cd-attendance-list">
      {rows.map((r) => (
        <div key={r.key} className="cd-att-row att-yes">
          <img className="member-photo backup-photo" src={photosByName[normalize(r.name)] ? `/api/file/${photosByName[normalize(r.name)]}` : personPhotoDataUri(r.name)} alt="" />
          <div className="cd-att-main">
            <div className="member-name">{r.name}{linkedSet.has(normalize(r.name)) && <VerifiedTick size={13} />}</div>
            {r.chips.length > 0 && (
              <div className="member-instruments">
                {r.chips.map((c, i) => {
                  const icon = instrumentIconFor(c.label);
                  return (
                    <span key={i} className={"member-instrument-chip" + (c.highlighted ? " slot-assigned" : "")}>
                      {icon && <img src={icon} alt="" />}{c.label}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// "Qui ve" de la vista del dia de bolo. De sèrie només mostra qui hi va
// (bombolles de lectura, com sempre); amb "editable" (només el gestor —
// mai a la pàgina pública /confirma/[token]) hi apareix un llapis al costat
// del títol que obre una edició ràpida d'assistència i substituts, sense
// haver d'anar a la pestanya "Convocatòria" de la fitxa completa.
// "linkedNames": qui té compte d'Escenari vinculat (tick lila al costat del nom).
export default function DiaQuiVeCard({ concert, band, editable = false, linkedNames = [], formations = [], photosByName = {} }: { concert: Concert; band: Band | null; editable?: boolean; linkedNames?: string[]; formations?: Formation[]; photosByName?: Record<string, string> }) {
  const linkedSet = new Set(linkedNames.map(normalize));
  // Amb una formació concreta assignada al bolo, "Qui ve" en mostra les
  // places (instrument + qui hi està assignat) en comptes de tota la
  // plantilla del grup — el mateix que ja es veu a la fitxa del concert.
  const activeFormation = concert.formationId ? formations.find((f) => f.id === concert.formationId) ?? null : null;
  const [editing, setEditing] = useState(false);
  const [attendance, setAttendanceState] = useState<Record<string, string>>({ ...(concert.attendance || {}) });
  const [substitutes, setSubstitutesState] = useState<Record<string, string>>({ ...(concert.substitutes || {}) });
  // Escriure el nom d'un suplent no el confirma sol — cal marcar-lo amb el
  // tick del costat.
  const [substituteConfirmed, setSubstituteConfirmedState] = useState<Record<string, boolean>>({ ...(concert.substituteConfirmed || {}) });
  const [saving, setSaving] = useState(false);
  const saveTimer = useRef<number | null>(null);

  const attExcluded = excludedNames(band, concert.convocatoriaExcluded, activeFormation?.slots, concert.formationAssignments);
  const people = [...(band?.members || []), ...(band?.crew || [])].filter((p) => !attExcluded[p.name]);
  const backups = band?.backups || [];

  function persist(att: Record<string, string>, subs: Record<string, string>, debounce: boolean, subConfirmed: Record<string, boolean> = substituteConfirmed) {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    const run = async () => {
      setSaving(true);
      await setConvocatoriaAction(concert.id, att as Record<string, "yes" | "no">, subs, subConfirmed);
      setSaving(false);
    };
    if (debounce) saveTimer.current = window.setTimeout(run, 600);
    else run();
  }

  function setAtt(name: string, val: "yes" | "no" | null) {
    const nextAtt = { ...attendance };
    if (val) nextAtt[name] = val; else delete nextAtt[name];
    // Si deixa de ser "no", el substitut que hi hagués ja no pinta res.
    const nextSubs = val === "no" ? substitutes : (() => { const s = { ...substitutes }; delete s[name]; return s; })();
    setAttendanceState(nextAtt);
    if (nextSubs !== substitutes) setSubstitutesState(nextSubs);
    persist(nextAtt, nextSubs, false);
  }
  function setSub(name: string, val: string) {
    const next = { ...substitutes };
    if (val) next[name] = val; else delete next[name];
    setSubstitutesState(next);
    // Canviar (o esborrar) el nom treu qualsevol confirmació anterior.
    const nextConfirmed = { ...substituteConfirmed };
    let confirmedChanged = false;
    if (nextConfirmed[name]) { delete nextConfirmed[name]; confirmedChanged = true; }
    if (confirmedChanged) setSubstituteConfirmedState(nextConfirmed);
    persist(attendance, next, true, nextConfirmed);
  }
  function toggleSubConfirmed(name: string) {
    const next = { ...substituteConfirmed };
    if (next[name]) delete next[name]; else next[name] = true;
    setSubstituteConfirmedState(next);
    persist(attendance, substitutes, false, next);
  }

  return (
    <div className="dia-card">
      <div className="dia-card-title-row">
        <div className="dia-card-title">Qui ve</div>
        {editable && (
          <button type="button" className="dia-edit-btn" title={editing ? "Tanca l'edició" : "Edita l'assistència"} onClick={() => setEditing((v) => !v)}>
            <EditIcon />
          </button>
        )}
      </div>
      {editing ? (
        <div className="dia-quive-edit">
          <datalist id="dia-backups-list">
            {backups.map((b) => <option key={b.name} value={b.name} />)}
          </datalist>
          {people.length === 0 && <span className="t-dim" style={{ fontSize: 13 }}>Sense formació assignada.</span>}
          {people.map((p) => {
            const a = attendance[p.name];
            return (
              <div key={p.name} className="dia-quive-edit-row">
                <span className="dia-quive-edit-name">{p.name}{linkedSet.has(normalize(p.name)) && <VerifiedTick size={11} />}</span>
                <div className="cd-att-controls">
                  <button type="button" className={"cd-att-btn yes" + (a === "yes" ? " active" : "")} onClick={() => setAtt(p.name, a === "yes" ? null : "yes")}>Sí</button>
                  <button type="button" className={"cd-att-btn no" + (a === "no" ? " active" : "")} onClick={() => setAtt(p.name, a === "no" ? null : "no")}>No</button>
                </div>
                {a === "no" && (
                  <>
                    <input className="field-input compact-field" type="text" list="dia-backups-list" placeholder="Nom del suplent…"
                      value={substitutes[p.name] || ""} onChange={(e) => setSub(p.name, e.target.value)} />
                    {substitutes[p.name] && (
                      <button
                        type="button" className={"cd-att-btn cd-att-icon-btn yes" + (substituteConfirmed[p.name] ? " active" : "")}
                        title={substituteConfirmed[p.name] ? "Suplent confirmat — toca per treure la confirmació" : "Marca el suplent com a confirmat"}
                        onClick={() => toggleSubConfirmed(p.name)}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
          {saving && <span className="t-dim" style={{ fontSize: 11 }}>Desant…</span>}
        </div>
      ) : (
        <AttendingRows
          concert={concert} people={people} backups={backups} activeFormation={activeFormation}
          linkedSet={linkedSet} photosByName={photosByName}
        />
      )}
    </div>
  );
}
