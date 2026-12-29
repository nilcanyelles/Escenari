"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveManagerRoleAction } from "@/app/(app)/manager-profile-actions";
import Icon from "@/components/Icon";

// El càrrec amb què qui gestiona surt a l'equip dels grups de l'agència. Es desa en sortir de la casella.
export default function ManagerRole({ role }: { role: string }) {
  const router = useRouter();
  const [value, setValue] = useState(role), [kept, setKept] = useState(role), [state, setState] = useState("");
  async function save() {
    const next = value.trim() || "Mànager";
    setValue(next);
    if (next === kept) return;
    const res = await saveManagerRoleAction(next).catch(() => ({ ok: false, error: "" }));
    if (!res.ok) return setState(res.error || "No s'ha pogut desar. Torna-ho a provar.");
    setKept(next);
    setState("saved");
    router.refresh();
  }
  return (
    <div className="gc-page gs-list">
      <label className="gs-card gc-row gc-field" style={{ "--hue": 70 } as React.CSSProperties} data-help="perfil-rol">
        <span className="gr-ic"><Icon name="user" size={18} /></span>
        <span className="gs-t"><b>El teu rol</b>
          {state === "saved" ? <small className="gc-saved" role="status"><Icon name="check" size={13} /> Desat</small> : <small>Com surts a l&apos;equip dels grups</small>}</span>
        <input className="field-input gc-role" value={value} maxLength={60} placeholder="Mànager" aria-label="El teu rol a l'equip dels grups"
          onChange={(e) => { setValue(e.target.value); setState(""); }} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      </label>
      {state && state !== "saved" && <p className="gs-error" role="alert">{state}</p>}
    </div>
  );
}
