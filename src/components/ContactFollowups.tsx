"use client";

import Icon from "@/components/Icon";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Contact } from "@/lib/types";
import Dropdown from "@/components/Dropdown";
import type { ContactInteraction } from "@/lib/contacts-data";
import { formatDate, today } from "@/lib/format";
import { addInteractionAction, markInteractionDoneAction, deleteInteractionAction } from "@/app/(app)/contactes/actions";
import { DateField } from "@/components/WheelPicker";
import Sheet from "@/components/Sheet";
import { GsBtn, GsEmpty, GsHead } from "@/components/GroupParts";
import { useSaveQuestion } from "@/components/useSaveQuestion";

// Historial d'interaccions amb contactes + seguiments programats: no perdis
// mai un "truca'ls d'aquí a dues setmanes".
export default function ContactFollowups({ contacts, interactions, canEdit = true }: { contacts: Contact[]; interactions: ContactInteraction[]; canEdit?: boolean }) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyFor, setHistoryFor] = useState<string>("");
  const blank = { contactId: "", date: today(), note: "", nextDate: "", nextNote: "" };
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  async function save(): Promise<boolean> {
    if (saving) return false;
    if (!form.contactId) { setError("Tria amb qui has parlat."); return false; }
    setSaving(true); setError("");
    try { await addInteractionAction({ contactId: form.contactId, date: form.date, note: form.note, nextDate: form.nextDate || null, nextNote: form.nextNote }); }
    catch { setError("No s'ha pogut desar. Torna-ho a provar."); setSaving(false); return false; }
    setSaving(false);
    router.refresh();
    return true;
  }
  const { leave, done, dialog } = useSaveQuestion({ dirty: formOpen && JSON.stringify(form) !== JSON.stringify(blank), saving, onSave: save, close: () => { setFormOpen(false); setForm(blank); setError(""); } });

  const byId: Record<string, Contact> = {};
  contacts.forEach((c) => { byId[c.id] = c; });

  const todayStr = today();
  const pending = interactions
    .filter((i) => i.nextDate && !i.done)
    .sort((a, b) => (a.nextDate! < b.nextDate! ? -1 : 1));
  const due = pending.filter((i) => i.nextDate! <= todayStr);
  const upcoming = pending.filter((i) => i.nextDate! > todayStr).slice(0, 5);

  const history = historyFor ? interactions.filter((i) => i.contactId === historyFor) : [];
  const row = (i: ContactInteraction, late: boolean) => (
    <div key={i.id} className="gs-card gs-follow" style={{ "--hue": late ? 75 : 230 } as React.CSSProperties}>
      <span className="gr-ic"><Icon name={late ? "alert" : "clock"} /></span>
      <div className="gs-t">
        <b><span>{byId[i.contactId]?.name || "—"}</span></b>
        <small>{[formatDate(i.nextDate!), i.nextNote || i.note].filter(Boolean).join(" · ")}</small>
      </div>
      {canEdit && <GsBtn icon="check" label="Fet" text="Fet" look="tint" style={{ "--hue": 155 } as React.CSSProperties} onClick={async () => { await markInteractionDoneAction(i.id, true); router.refresh(); }} />}
    </div>
  );

  if (!canEdit && !interactions.length) return null;
  return (
    <section>
      <GsHead title="Seguiments" n={due.length + upcoming.length}>
        {interactions.length > 0 && <GsBtn icon="clock" label="Historial d'un contacte" onClick={() => setHistoryOpen(true)} />}
        {canEdit && <GsBtn icon="plus" label="Apunta una trucada o un correu" look="tint" onClick={() => setFormOpen(true)} />}
      </GsHead>
      {due.length || upcoming.length
        ? <div className="gs-list wide">{due.map((i) => row(i, true))}{upcoming.map((i) => row(i, false))}</div>
        : <GsEmpty icon="phone">{canEdit ? "Apunta una trucada i quan els has de tornar a dir res" : "Cap trucada pendent"}</GsEmpty>}

      {formOpen && (
        <Sheet alone title="Apunta una conversa" onClose={() => leave()}>
          <div className="gs-form">
            <Dropdown className="field-input" value={form.contactId} onChange={(e) => setForm({ ...form, contactId: e.target.value })}>
              <option value="">Amb qui?</option>
              {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Dropdown>
            <input className="field-input" placeholder="Què heu parlat?" aria-label="Què heu parlat" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            <div className="gs-form-two">
              <label className="gs-date">Quin dia<DateField title="Data" value={form.date} onChange={(date) => setForm({ ...form, date })} /></label>
              <label className="gs-date">Hi he de tornar el<DateField title="Data del proper seguiment" optional value={form.nextDate} onChange={(nextDate) => setForm({ ...form, nextDate })} /></label>
            </div>
            <input className="field-input" placeholder="Proper pas (tornar a trucar…)" aria-label="Proper pas" value={form.nextNote} onChange={(e) => setForm({ ...form, nextNote: e.target.value })} />
            {error && <p className="sh-error" role="alert">{error}</p>}
            <div className="te-sheet-foot">
              <button type="button" className="btn-save" disabled={saving || !form.contactId}
                onClick={async () => { if (await save()) done(); }}>{saving ? "Desant…" : "Desa"}</button>
            </div>
          </div>
        </Sheet>
      )}

      {dialog}

      {historyOpen && (
        <Sheet alone tall title="Historial" onClose={() => setHistoryOpen(false)}>
          <div className="gs-form">
            <Dropdown className="field-input" value={historyFor} onChange={(e) => setHistoryFor(e.target.value)}>
              <option value="">De quin contacte?</option>
              {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Dropdown>
            {historyFor && !history.length && <GsEmpty icon="clock">Encara no hi ha res apuntat</GsEmpty>}
            {history.map((i) => (
              <div key={i.id} className="gs-card gs-follow">
                <div className="gs-t">
                  <b><span>{formatDate(i.date)}</span></b>
                  <small>{i.note || "—"}{i.nextDate ? ` → ${formatDate(i.nextDate)}${i.done ? " (fet)" : ""}` : ""}</small>
                </div>
                {canEdit && <GsBtn icon="trash" label="Elimina-ho" look="danger" onClick={async () => { await deleteInteractionAction(i.id); router.refresh(); }} />}
              </div>
            ))}
          </div>
        </Sheet>
      )}
    </section>
  );
}
