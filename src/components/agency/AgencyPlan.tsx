"use client";

import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { createPortalSessionAction } from "@/app/(app)/billing-actions";
import BackLink from "@/components/BackLink";
import Icon from "@/components/Icon";
import UpgradeModal from "@/components/UpgradeModal";
import { PLANS, type BillingInfo } from "@/lib/plans";
import { paths } from "@/lib/paths";
import { SOON } from "@/lib/soon";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("ca-ES") : "");
/** Fins quan, i què passa després. */
function until(b: BillingInfo): string {
  const without = SOON.contracts ? "sense factures" : "sense contractes ni factures", free = `1 grup, 3 enllaços actius per grup, ${without}`;
  if (b.status === "comped") return "Sense cost.";
  if (b.trialActive) return `Prova amb tot inclòs fins al ${day(b.trialEndsAt)}. Després, pla gratuït: ${free}.`;
  if (b.status === "past_due") return "Hi ha un pagament pendent: revisa la targeta a «Gestiona la subscripció».";
  if (b.plan !== "free" && b.status === "active") return b.currentPeriodEnd ? `Es renova el ${day(b.currentPeriodEnd)}.` : "Pla actiu.";
  if (b.plan !== "free" && ["canceled", "unpaid", "incomplete_expired"].includes(b.status)) return "La subscripció s'ha cancel·lat: torneu al pla gratuït.";
  return b.founder ? "Membre fundador: pla Grup de per vida." : `Pla gratuït: ${free}.`;
}

// El pla de l'agència, quants grups en fa servir i, per a qui hi mana, canviar-lo o gestionar la subscripció (Stripe).
export default function AgencyPlan({ name, billing, groups: { count, cap }, owner, notice }: { name: string; billing: BillingInfo; groups: { count: number; cap: number | null }; owner: boolean; notice: string }) {
  const router = useRouter(), [choosing, setChoosing] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function portal() {
    setBusy(true); setError("");
    const res = await createPortalSessionAction().catch(() => ({ url: "", error: "" }));
    if (res.url) { window.location.href = res.url; return; }
    setError(res.error || "No s'ha pogut obrir. Torna-ho a provar.");
    setBusy(false);
  }
  const late = billing.status === "past_due", tag = late ? "Pagament pendent" : billing.trialActive ? "Prova" : billing.founder ? "Fundador" : "";
  return (
    <div className="glow" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="glow-blooms" aria-hidden="true"></div>
      <div className="gr-back">
        <BackLink onClick={() => router.push(paths.home("config"))} className="icon-only"><span className="sr-only">Torna a la configuració de l&apos;agència</span></BackLink>
        <h1 className="routes-title">Pla i subscripció<span className="sr-only"> · {name}</span></h1>
      </div>
      <div className="gc-page gs-list">
        {notice === "ok" && <p className="sx-notice ok" role="status">Pagament fet, gràcies! El pla ja està actiu.</p>}
        {notice === "cancel" && <p className="sx-notice err" role="status">Pagament cancel·lat: no s&apos;ha canviat res.</p>}
        <section className="gr-card ag-plan" style={{ "--hue": 230 } as CSSProperties} data-help="agencia-pla">
          <div><span className="gr-ic"><Icon name="receipt" size={20} /></span><h2>{PLANS[billing.effective].label}</h2>{tag && <span className="gr-pill" style={{ "--hue": late ? 25 : 290 } as CSSProperties}>{tag}</span>}</div>
          <p>{until(billing)}</p>
          <p className="ag-used"><b>{cap === null ? count : `${count} de ${cap}`}</b> {(cap ?? count) === 1 ? "grup" : "grups"}</p>
          {cap !== null && <span className="dv-line" aria-hidden="true"><i style={{ width: `${Math.min(100, (count / Math.max(1, cap)) * 100)}%` }} /></span>}
          {error && <p className="gs-error" role="alert">{error}</p>}
          {owner && billing.status !== "comped" && <footer>
            <button type="button" className="ag-new" onClick={() => setChoosing(true)} data-help="pla-tria">{billing.plan === "free" ? "Tria un pla" : "Canvia de pla"}</button>
            {billing.hasSubscription && <button type="button" className="ag-new soft" disabled={busy} onClick={() => void portal()} data-help="pla-portal">{busy ? "Obrint…" : "Gestiona la subscripció"}</button>}
          </footer>}
          {!owner && <p>El pla el canvia qui mana a l&apos;agència.</p>}
        </section>
      </div>
      {choosing && <UpgradeModal billing={billing} onClose={() => setChoosing(false)} />}
    </div>
  );
}
