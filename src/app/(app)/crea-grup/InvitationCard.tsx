"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { respondInvitationAction } from "@/app/(artist)/actions";
import BandLogo from "@/components/BandLogo";
import Icon from "@/components/Icon";
import { goGroup } from "@/lib/band-cookie";
import { paths } from "@/lib/paths";

/** Una invitació feta amb el correu del compte. En acceptar-la, s'obre el grup. */
export default function InvitationCard({ id, bandName, managerName, logo }: { id: string; bandName: string; managerName: string; logo: string }) {
  const router = useRouter(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function respond(accept: boolean) {
    if (busy) return;
    setBusy(true); setError("");
    const res = await respondInvitationAction(id, accept).catch(() => ({ ok: false as const, error: "No s'ha pogut respondre. Torna-hi." }));
    if (res.ok && accept) { goGroup(res.bandId, paths.home()); return; }
    if (!res.ok) setError(res.error);
    setBusy(false);
    router.refresh();
  }
  return (
    <div className="stp-invited">
      <BandLogo src={logo} alt="" />
      <span><b>{bandName}</b><small>{managerName ? `T'hi convida ${managerName}` : "T'hi han convidat"}</small>{error && <small role="alert" className="bad">{error}</small>}</span>
      <div data-help="invitacio-botons">
        <button type="button" className="yes" disabled={busy} onClick={() => void respond(true)}>Accepta</button>
        <button type="button" className="no" aria-label={`Rebutja la invitació de ${bandName}`} title="Rebutja" disabled={busy} onClick={() => void respond(false)}><Icon name="x" size={18} /></button>
      </div>
    </div>
  );
}
