import { notFound } from "next/navigation";
import OpenGroup from "@/components/shell/OpenGroup";
import AgencyPlan from "@/components/agency/AgencyPlan";
import { getAgency } from "@/lib/agency";
import { getWorkspaceBilling, groupCap } from "@/lib/billing";
import { requireAccount } from "@/lib/current-user";
import { hasAgency, scopeHere } from "@/lib/my-groups-data";
import { paths } from "@/lib/paths";
import { syncCheckoutSession } from "@/lib/stripe";
import { titleOf } from "@/lib/titles";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.plan) };

// El pla i la subscripció de l'agència. Stripe hi torna després de pagar (?billing=ok&session_id=…): s'aplica el que
// s'ha comprat sense esperar el seu avís, hi hagi el grup que hi hagi triat.
export default async function PlanPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const profile = await requireAccount(), asked = await searchParams, one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";
  if (!hasAgency(profile)) notFound();
  const workspaceId = profile.workspaceId!, notice = one(asked.billing), session = one(asked.session_id);
  if (notice === "ok" && session) {
    try { await syncCheckoutSession(workspaceId, session); } catch { /* ho acabarà d'aplicar l'avís de Stripe */ }
  }
  const [{ bandId }, agency, billing, groups] = await Promise.all([scopeHere(profile), getAgency(workspaceId), getWorkspaceBilling(workspaceId), groupCap(workspaceId)]);
  if (bandId) return <OpenGroup id="" />;
  return <><OpenGroup id="" shown /><AgencyPlan name={agency.name} billing={billing} groups={groups} owner={profile.agencyOwner} notice={notice} /></>;
}
