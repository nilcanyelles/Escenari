"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Contact } from "@/lib/types";
import { saveContactAction, deleteContactAction } from "@/app/(app)/contactes/actions";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import SaveButton from "@/components/SaveButton";
import Sheet from "@/components/Sheet";
import { useSaveQuestion } from "@/components/useSaveQuestion";

type Cf = { name: string; role: string; phone: string; email: string; company: string; cif: string; address: string; iban: string; notes: string };

// Crear o editar un contacte. Qui té compte d'Escenari no arriba mai aquí: les seves dades les porta ell.
// "defaults": per a la gent d'un grup sense compte, el telèfon i el correu que té al grup, per omplir-los
// quan el contacte encara no en té (mai es desen al grup, només al contacte, si es confirmen).
export default function ContactModal({ contact, onClose, defaults }: { contact: Contact | null; onClose: () => void; defaults?: { phone: string; email: string } }) {
  const router = useRouter();
  const [cf, setCf] = useState<Cf>({
    name: contact?.name || "", role: contact?.role || "", phone: contact?.phone || defaults?.phone || "", email: contact?.email || defaults?.email || "",
    company: contact?.company || "", cif: contact?.cif || "", address: contact?.address || "", iban: contact?.iban || "",
    notes: contact?.notes || "",
  });
  const [base, setBase] = useState(cf); // el que hi ha desat
  const [more, setMore] = useState(!!(cf.cif || cf.iban || cf.address || cf.notes));
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [removing, setRemoving] = useState(false);
  const dirty = JSON.stringify(cf) !== JSON.stringify(base);

  // Un de nou s'afegeix i es tanca; un que ja hi era es desa i es continua editant.
  async function save(): Promise<boolean> {
    if (busy) return false;
    if (!cf.name.trim()) { setError("Falta el nom"); return false; }
    setBusy(true); setError("");
    const res = await saveContactAction({ id: contact?.id || null, ...cf }).catch(() => ({ ok: false as const, error: "No s'ha pogut desar. Torna-ho a provar." }));
    setBusy(false);
    if (!res.ok) { setError(res.error); return false; }
    setBase(cf);
    router.refresh();
    return true;
  }
  const { leave, done, dialog } = useSaveQuestion({ dirty, saving: busy, onSave: save, close: onClose });
  const add = async () => { if (await save()) done(); };
  async function remove() {
    if (!contact) return;
    setBusy(true);
    try { await deleteContactAction(contact.id); router.refresh(); done(); }
    catch { setRemoving(false); setError("No s'ha pogut eliminar. Torna-ho a provar."); }
    setBusy(false);
  }
  const field = (k: keyof Cf, label: string, x: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="form-label" htmlFor={"ct-" + k}>{label}</label>
      <input id={"ct-" + k} className="field-input" autoComplete="off" value={cf[k]} onChange={(e) => setCf((p) => ({ ...p, [k]: e.target.value }))} {...x} />
    </div>
  );

  return (
    <>
      {!removing && (
        <Sheet alone title={contact ? "Edita el contacte" : "Nou contacte"} onClose={() => leave()}
          action={contact && <SaveButton dirty={dirty} saving={busy} failed={!!error} help="contacte-desa" onSave={() => void save()} />}>
          <form className="gs-form" onSubmit={(e) => { e.preventDefault(); if (contact) { if (dirty) void save(); } else void add(); }}>
            {field("name", "Nom", { autoFocus: !contact, ...({ "data-help": "contacte-nom" }) })}
            <div className="gv-two">{field("company", "Empresa")}{field("role", "Funció")}</div>
            <div className="gv-two">{field("phone", "Telèfon", { type: "tel", inputMode: "tel" })}{field("email", "Correu", { type: "email", inputMode: "email" })}</div>
            {more ? (
              <>
                <div className="gv-two">{field("cif", "CIF o NIF")}{field("iban", "IBAN")}</div>
                {field("address", "Adreça")}
                <div>
                  <label className="form-label" htmlFor="ct-notes">Notes</label>
                  <textarea id="ct-notes" className="field-input" rows={2} value={cf.notes} onChange={(e) => setCf((p) => ({ ...p, notes: e.target.value }))} />
                </div>
              </>
            ) : <button type="button" className="ev-chip ct-extra" onClick={() => setMore(true)}><Icon name="plus" />CIF, IBAN, adreça i notes</button>}
            {error && <p className="sh-error" role="alert">{error}</p>}
            <div className="te-sheet-foot">
              {contact ? <><button type="button" className="btn-danger-outline" disabled={busy} onClick={() => setRemoving(true)}>Elimina</button><button type="submit" hidden /></>
                : <button type="submit" className="btn-save" data-help="contacte-desa" disabled={busy || !cf.name.trim()}>{busy ? "Desant…" : "Desa"}</button>}
            </div>
          </form>
        </Sheet>
      )}
      {removing && contact && (
        <ConfirmDialog title="Eliminar el contacte?" message={<>S&apos;eliminarà <strong>{contact.name}</strong> dels contactes.</>} busy={busy} onCancel={() => setRemoving(false)} onConfirm={remove} />
      )}
      {dialog}
    </>
  );
}
