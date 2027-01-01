"use client";

import { useState } from "react";
import type { BackupPerson } from "@/lib/types";
import type { BackupRequest } from "@/lib/group-data";
import { respondBackupApplicationAction } from "@/app/(app)/grup/actions";
import { OtherName } from "@/components/FormationCallup";
import Icon from "@/components/Icon";
import VerifiedTick from "@/components/VerifiedTick";
import { paths } from "@/lib/paths";

// Cerca de suplent oberta d'un membre: d'on ve (borsa o enllaç de
// confirmació), l'enllaç del suplent proposat (per copiar-lo) i les
// candidatures, que el gestor accepta o rebutja aquí mateix — en acceptar,
// la persona passa a suplent d'aquest concert i a suplent de confiança.
function SubRequestBox({ req, onDecided, onWithdraw }: {
  req: BackupRequest;
  onDecided: (app: BackupRequest["applications"][number], status: "acceptada" | "rebutjada") => void;
  onWithdraw: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  async function decide(app: BackupRequest["applications"][number], status: "acceptada" | "rebutjada") {
    setBusy(app.clerkUserId + status);
    await respondBackupApplicationAction(req.id, app.clerkUserId, status);
    setBusy(null);
    onDecided(app, status);
  }
  const n = req.applications.length;
  return (
    <div className="cd-sub-box">
      <span className="cd-search-open">
        <span>{req.proposedBy ? "Suplent proposat des de l'enllaç de confirmació" : "Cerca publicada"} · {n} {n === 1 ? "candidatura" : "candidatures"}</span>
        {req.token && (
          <button type="button" className="fm-pill" onClick={() => { navigator.clipboard.writeText(window.location.origin + paths.links.sub(req.token)); setCopied(true); window.setTimeout(() => setCopied(false), 1500); }}>
            <Icon name={copied ? "check" : "link"} size={15} />{copied ? "Copiat" : "Copia l'enllaç"}
          </button>
        )}
        <button type="button" className="fm-pill" onClick={onWithdraw}><Icon name="x" size={15} />Retira-la</button>
      </span>
      {n > 0 && (
        <div className="cd-sub-apps">
          {req.applications.map((a) => (
            <div key={a.clerkUserId} className="cd-sub-app">
              <span className="cd-sub-app-name">
                {a.name}<VerifiedTick size={11} />
                {a.instruments.length > 0 && <span className="t-dim"> · {a.instruments.slice(0, 2).join(", ")}</span>}
              </span>
              {a.message && <span className="cd-sub-app-msg t-dim">&ldquo;{a.message}&rdquo;</span>}
              {a.status === "pendent" ? (
                <span className="cd-sub-app-actions">
                  <button type="button" className="btn-save" disabled={!!busy} onClick={() => decide(a, "acceptada")}>{busy === a.clerkUserId + "acceptada" ? "…" : "Accepta"}</button>
                  <button type="button" className="btn-outline" disabled={!!busy} onClick={() => decide(a, "rebutjada")}>Rebutja</button>
                </span>
              ) : (
                <span className={"cfm-badge " + (a.status === "acceptada" ? "yes" : "no")}>{a.status}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Qui cobreix algú que no pot venir. Surt a la plaça de la formació (allà el
// suplent ja es tria a sobre: sense «assign») o al panell de la persona.
export default function SubstituteBox({ name, assign, sub, confirmed, req, backups, instruments, onSub, onConfirm, onPublish, onAccepted, onWithdraw }: {
  name: string; assign: boolean; sub: string; confirmed: boolean; req?: BackupRequest;
  backups: BackupPerson[]; // els de confiança, primer els que fan el mateix
  instruments: number; // quants dels primers fan el mateix
  onSub: (name: string) => void; onConfirm: () => void; onPublish?: () => Promise<unknown>; // sense: només els de confiança
  onAccepted: (name: string) => void; onWithdraw: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="cv-cover" role="group" aria-label={`Suplent de ${name}`}>
      {assign && <h4>Suplent</h4>}
      {sub && (
        <div className="cv-cover-row">
          {assign && <b><Icon name="swap" size={16} />{sub}</b>}
          <button type="button" className="fm-pill" aria-pressed={confirmed} title={confirmed ? "Toca per treure la confirmació" : "Marca el suplent com a confirmat"} onClick={onConfirm}>
            <Icon name={confirmed ? "check" : "clock"} size={15} />{confirmed ? "Suplent confirmat" : "Per confirmar"}
          </button>
          <button type="button" className="fm-pill plus" aria-label={`Treu el suplent ${sub}`} title="Treu el suplent" onClick={() => onSub("")}><Icon name="x" size={15} /></button>
        </div>
      )}
      {req && <SubRequestBox req={req} onDecided={(app, status) => { if (status === "acceptada") onAccepted(app.name); }} onWithdraw={onWithdraw} />}
      {!sub && !req && (<>
        {assign && instruments > 0 && (
          <div className="cv-cover-row">{backups.slice(0, instruments).map((b) => <button key={b.name} type="button" className="fm-pill" onClick={() => onSub(b.name)}><Icon name="swap" size={15} />{b.name}</button>)}</div>
        )}
        <div className="cv-cover-row">
          {assign && <OtherName backups={backups} suggest={false} onCommit={onSub} />}
          {onPublish && <button type="button" className="fm-pill" data-help="bolo-suplent-publica" title="Publica la cerca de suplent a la borsa" disabled={busy} onClick={async () => { setBusy(true); try { await onPublish(); } finally { setBusy(false); } }}>
            <Icon name="search" size={15} />Publica cerca
          </button>}
        </div>
      </>)}
    </div>
  );
}
