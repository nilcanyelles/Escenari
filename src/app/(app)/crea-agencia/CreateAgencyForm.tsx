"use client";

import { useRef, useState } from "react";
import BackLink from "@/components/BackLink";
import BandLogo from "@/components/BandLogo";
import Icon, { type IconName } from "@/components/Icon";
import { readImage } from "@/lib/read-image";
import { useSaveQuestion } from "@/components/useSaveQuestion";
import { createAgencyAction } from "@/app/(artist)/actions";
import { paths } from "@/lib/paths";

const GETS: [IconName, string][] = [["users", "Els grups que portes, junts"], ["receipt", "Factures i contactes"], ["check", "Els teus grups d'ara segueixen igual"]];

export default function CreateAgencyForm() {
  const [name, setName] = useState(""), [role, setRole] = useState(""), [logo, setLogo] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), file = useRef<HTMLInputElement>(null);
  async function create(): Promise<boolean> {
    if (busy) return false;
    if (!name.trim()) { setError("Escriu el nom de l'agència."); return false; }
    setBusy(true);
    setError("");
    const res = await createAgencyAction({ name, role, logo }).catch(() => ({ ok: false as const, error: "No s'ha pogut crear. Torna-ho a provar." }));
    if (res.ok) { await free(); window.location.assign(paths.agency()); return new Promise(() => {}); } // de cap i de nou: canvia tot el que es pot fer
    setBusy(false);
    setError(res.error);
    return false;
  }
  const { free, dialog } = useSaveQuestion({ dirty: !!(name.trim() || role.trim() || logo), saving: busy, onSave: create, make: { ask: "Crear l'agència?", yes: "Crea-la" } });
  return (
    <div className="ca">
      <BackLink href={paths.joinGroup()}>Torna enrere</BackLink>
      <h1 className="routes-title">Crea una agència</h1>
      <ul className="ca-gets">{GETS.map(([icon, text]) => <li key={text}><Icon name={icon} size={18} />{text}</li>)}</ul>
      <div className="ob-row-logo">
        <button type="button" className="ob-logo-btn" onClick={() => file.current?.click()} aria-label="Tria el logotip de l'agència" title="Logotip de l'agència">{logo ? <BandLogo src={logo} alt="" /> : <span>Logo</span>}</button>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => readImage(e.target.files?.[0], setLogo)} />
        <label className="field-group" style={{ flex: 1 }}><span className="field-label">Nom de l&apos;agència</span>
          <input className="field-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Bona Nit Produccions" data-help="agencia-nova-nom" /></label>
      </div>
      <label className="field-group"><span className="field-label">El teu càrrec</span>
        <input className="field-input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Mànager, booking, producció…" /></label>
      {error && <div className="onboarding-error" role="alert">{error}</div>}
      <button type="button" className="btn-primary" disabled={busy || !name.trim()} onClick={() => void create()} data-help="agencia-nova-crea">{busy ? "Creant l'agència…" : "Crea l'agència"}</button>
      {dialog}
    </div>
  );
}
