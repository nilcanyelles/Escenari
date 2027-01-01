"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import BandLogo from "@/components/BandLogo";
import CrewField from "@/components/CrewField";
import Icon from "@/components/Icon";
import ImageCropModal from "@/components/ImageCropModal";
import InstrumentPicker from "@/components/InstrumentPicker";
import NavAppBadge from "@/components/NavAppBadge";
import SaveButton from "@/components/SaveButton";
import Sheet from "@/components/Sheet";
import UsernameField from "@/components/UsernameField";
import { saveManagerRoleAction } from "@/app/(app)/manager-profile-actions";
import { saveSoloProfileAction, setNavAppAction, uploadSoloPhotoAction } from "@/app/p/own-actions";
import { updatePersonAction, updateProfileInfoAction, updateUsernameAction, uploadProfilePhotoAction } from "@/app/p/profile-actions";
import { NAV_APP_OPTIONS, type NavApp } from "@/lib/nav-app";
import type { PersonCardData } from "@/lib/person-card";
import { bandColor } from "@/lib/tags";
import { useSaveQuestion } from "@/components/useSaveQuestion";

type Res = { ok: boolean; error?: string };
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="ped-f"><span>{label}</span>{children}</label>;

// L'edició d'un perfil: la persona mateixa o, si no té compte, qui porta l'agència. Tot es
// desa de cop amb «Desa»; en tancar amb canvis, es pregunta. Sense cap grup encara (sense
// codi), es desa al compte.
export default function ProfileEditor({ card, onSaved, onClose }: { card: PersonCardData; onSaved: () => void; onClose: () => void }) {
  const router = useRouter();
  const d = card.full!, mine = card.mine, solo = !d.token;
  const start = { name: d.name, username: card.accountUsername || "", phone: d.phone, email: d.email, ig: d.igHandle, bio: d.bio, instruments: d.instruments, crew: d.crew, hidden: d.hiddenBands, nav: card.navApp || ("google" as NavApp), role: card.managerRole || "" };
  const [was, setWas] = useState(start), [f, setF] = useState(start);
  const set = (patch: Partial<typeof start>) => setF((x) => ({ ...x, ...patch }));
  const [userOk, setUserOk] = useState(true);
  const [crop, setCrop] = useState<File | null>(null), [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [sent, setSent] = useState<Blob | null>(null); // la foto que ja s'ha desat
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const pick = useRef<HTMLInputElement>(null), oops = useRef<HTMLParagraphElement>(null);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  useEffect(() => { if (error) oops.current?.scrollIntoView({ block: "nearest" }); }, [error]);

  const changed = {
    person: f.name.trim() !== was.name || f.phone !== was.phone || f.email !== was.email || !same(f.instruments, was.instruments) || !same(f.crew, was.crew),
    info: f.bio !== was.bio || f.ig !== was.ig || !same(f.hidden, was.hidden),
    username: mine && f.username !== was.username, nav: f.nav !== was.nav, role: card.managerRole !== undefined && (f.role.trim() || "Mànager") !== was.role,
  };
  const newPhoto = photo && photo.blob !== sent ? photo.blob : null;
  const dirty = !!newPhoto || Object.values(changed).some(Boolean);
  const wrong = !f.name.trim() ? "Escriu el nom." : changed.username && !userOk ? "Tria un nom d'usuari que estigui lliure." : "";

  // Es desa i es continua editant. Torna si ha anat bé.
  async function save(): Promise<boolean> {
    if (busy) return false;
    if (wrong) { setError(wrong); return false; }
    setBusy(true); setError("");
    // Un pas darrere l'altre: si un falla, els d'abans ja són desats i es pot tornar a provar.
    const steps: [boolean, () => Promise<Res | void>, Partial<typeof start>][] = solo ? [
      [changed.person || changed.info, () => saveSoloProfileAction({ name: f.name, bio: f.bio, igHandle: f.ig, phone: f.phone, instruments: f.instruments }), { name: f.name.trim(), bio: f.bio, ig: f.ig, phone: f.phone, instruments: f.instruments }],
    ] : [
      [changed.person, () => updatePersonAction(d.token, { name: f.name, instruments: f.instruments, instrumentsWas: was.instruments, crew: f.crew, phone: f.phone, email: f.email }), { name: f.name.trim(), instruments: f.instruments, crew: f.crew, phone: f.phone, email: f.email }],
      [changed.info, () => updateProfileInfoAction(d.token, { bio: f.bio, igHandle: f.ig, hiddenBands: f.hidden }), { bio: f.bio, ig: f.ig, hidden: f.hidden }],
    ];
    steps.push(
      [changed.username, () => updateUsernameAction(f.username), { username: f.username }],
      [changed.nav, () => setNavAppAction(f.nav), { nav: f.nav }],
      [changed.role, () => saveManagerRoleAction(f.role), { role: f.role.trim() || "Mànager" }],
      [!!newPhoto, async () => {
        const fd = new FormData();
        fd.set("token", d.token);
        fd.set("file", new File([newPhoto!], "perfil.jpg", { type: newPhoto!.type }));
        const res = await (solo ? uploadSoloPhotoAction(fd) : uploadProfilePhotoAction(fd));
        if (res.ok) setSent(newPhoto);
        return res;
      }, {}],
    );
    let some = false;
    for (const [needed, run, now] of steps) {
      if (!needed) continue;
      const res = await run().catch(() => ({ ok: false, error: "" })) || { ok: true };
      if (!res.ok) {
        setBusy(false);
        setError(("error" in res && res.error) || "No s'ha pogut desar. Torna-ho a provar.");
        if (some) onSaved();
        return false;
      }
      some = true;
      setWas((w) => ({ ...w, ...now }));
    }
    if (some) { onSaved(); router.refresh(); }
    setBusy(false);
    return true;
  }
  // Tancar (creu, Esc, lliscar o tocar a fora) mai no perd res sense preguntar.
  const { leave: out, dialog } = useSaveQuestion({ dirty, saving: busy, onSave: save, close: onClose });
  const leave = () => { if (crop && !busy) setCrop(null); else out(); };

  const face = photo?.url || (card.photo && `/api/file/${card.photo}`);
  return (
    <Sheet alone tall title="Edita el perfil" onClose={leave} action={<SaveButton dirty={dirty} saving={busy} failed={!!error} help="perfil-desa" onSave={() => void save()} />}>
      <div className="ped">
        <div className="ped-photo">
          <span>{face ? <img src={face} alt="" /> : <Icon name="user" />}</span>
          <button type="button" className="per-btn" onClick={() => pick.current?.click()} data-help="perfil-foto"><Icon name="camera" />{face ? "Canvia la foto" : "Afegeix una foto"}</button>
          <input ref={pick} type="file" hidden accept="image/*" aria-label="Foto de perfil" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) setCrop(file); }} />
        </div>
        <Field label="Nom"><input className="field-input" value={f.name} maxLength={80} autoComplete="off" onChange={(e) => set({ name: e.target.value })} /></Field>
        {mine && <UsernameField value={f.username} onChange={(username) => set({ username })} fullName={f.name} onReady={setUserOk} excludeUsername={was.username} />}
        <div className="ped-two">
          <Field label="Telèfon i WhatsApp"><input className="field-input" type="tel" placeholder="+34 600 000 000" value={f.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
          <Field label="Instagram"><input className="field-input" placeholder="@usuari" autoCapitalize="none" autoCorrect="off" value={f.ig} onChange={(e) => set({ ig: e.target.value })} /></Field>
        </div>
        {!solo && <Field label="Correu"><input className="field-input" type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} /></Field>}
        <div className="ped-f"><span>Instruments</span><InstrumentPicker value={f.instruments} onChange={(instruments) => set({ instruments })} /></div>
        {!solo && <div className="ped-f"><span>Funcions de crew</span><CrewField help="perfil-crew" value={f.crew} onChange={(crew) => set({ crew })} /></div>}
        <Field label="Bio"><textarea className="field-input" rows={3} placeholder="Presenta't en dues frases" value={f.bio} onChange={(e) => set({ bio: e.target.value })} /></Field>
        {mine && (
          <div className="ped-f" role="group" aria-label="Per anar als bolos, obre"><span>Per anar als bolos, obre</span>
            <div className="ped-pick">{NAV_APP_OPTIONS.map((o) => <button key={o.value} type="button" aria-pressed={f.nav === o.value} onClick={() => set({ nav: o.value })}><NavAppBadge app={o.value} size={14} />{o.label}</button>)}</div>
          </div>
        )}
        {card.managerRole !== undefined && <div data-help="perfil-rol"><Field label="El teu rol als grups que portes"><input className="field-input" value={f.role} maxLength={60} placeholder="Mànager" onChange={(e) => set({ role: e.target.value })} /></Field></div>}
        {card.groups.length > 0 && (
          <div className="ped-f" role="group" aria-label="Quins grups es veuen"><span>Quins grups es veuen</span>
            {card.groups.map((g) => {
              const off = f.hidden.includes(g.id);
              return (
                <button key={g.id} type="button" className="ped-see" aria-pressed={!off} onClick={() => set({ hidden: off ? f.hidden.filter((x) => x !== g.id) : [...f.hidden, g.id] })}>
                  {g.logo ? <BandLogo className="per-logo" src={g.logo} alt="" /> : <i className="per-logo none" style={{ background: g.color1 || bandColor(g.id).color }} />}
                  <b>{g.name}</b><small><Icon name={off ? "lock" : "eye"} />{off ? "Amagat" : "Es veu"}</small>
                </button>
              );
            })}
          </div>
        )}
        {error && <p ref={oops} className="sh-error" role="alert">{error}</p>}
      </div>
      {crop && createPortal(
        <ImageCropModal photo file={crop} aspect={1} title="Retalla la foto" onCancel={() => setCrop(null)}
          onDone={(blob) => { setCrop(null); setPhoto({ blob, url: URL.createObjectURL(blob) }); }} />, document.body)}
      {dialog}
    </Sheet>
  );
}
