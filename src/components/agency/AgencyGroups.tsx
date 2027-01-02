"use client";

import { useSearchParams } from "next/navigation";
import { useRef } from "react";
import Icon from "@/components/Icon";
import PlanLock from "@/components/PlanLock";
import CreateGroup from "@/components/steps/CreateGroup";
import { Coming, GroupFace } from "@/components/shell/GroupPicker";
import { goGroup } from "@/lib/band-cookie";
import type { MyGroup } from "@/lib/my-groups";
import { paths } from "@/lib/paths";
import { AGENCY_TIERS, PLANS, type BillingInfo, type PlanKey } from "@/lib/plans";

/** El pla d'agència que ve després, per a qui arriba al límit de grups. */
const nextTier = (now: PlanKey): PlanKey => AGENCY_TIERS[Math.min(AGENCY_TIERS.indexOf(now) + 1, AGENCY_TIERS.length - 1)];

// La pestanya Grups de l'agència: els que porta, amb el que tenen programat. Tocant-ne un, s'hi entra.
export default function AgencyGroups({ groups, canCreate, owner, billing, cap }: {
  groups: MyGroup[]; canCreate: boolean; owner: boolean; billing: BillingInfo; cap: { count: number; cap: number | null; reached: boolean };
}) {
  // «?crea=1»: crear-ne un, a sobre; l'«enrere» el tanca. Es mira en obrir-lo si pot: en crear l'últim que permet
  // el pla ja no podria, però encara ha de convidar la gent.
  const wants = useSearchParams().get("crea") === "1", may = useRef(false);
  may.current = wants && (may.current || (canCreate && !cap.reached));
  const create = canCreate && (cap.reached
    ? <PlanLock billing={billing} required={nextTier(billing.effective)} compact canUpgrade={owner} title={`El pla ${PLANS[billing.effective].label} permet ${cap.cap} ${cap.cap === 1 ? "grup" : "grups"}`} />
    : <button type="button" className="ag-new" onClick={() => window.history.pushState(null, "", paths.newGroupHere)} data-help="agencia-grup-crea"><Icon name="plus" size={18} />Crea un grup</button>);
  return (
    <div className="glow ag" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="glow-blooms" aria-hidden="true"></div>
      <header className="ag-head"><h1>Grups</h1>{groups.length > 0 && <small>{owner && cap.cap !== null ? `${cap.count} de ${cap.cap}` : groups.length}</small>}{groups.length > 0 && create}</header>
      {groups.length > 0 ? (
        <div className="ag-grid">
          {groups.map((g) => <button key={g.id} type="button" className="ag-group" onClick={() => goGroup(g.id, paths.home())}><span><GroupFace group={g} /><b>{g.name}</b></span><Coming of={g.coming || {}} /></button>)}
        </div>
      ) : (
        <div className="ag-none"><span className="gr-ic"><Icon name="grid" size={26} /></span><p>{canCreate ? "Encara no hi ha cap grup" : "Encara no portes cap grup"}</p>{create}</div>
      )}
      {may.current && <CreateGroup agency />}
    </div>
  );
}
