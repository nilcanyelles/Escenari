import AgencySettingsView from "@/components/agency/AgencySettings";
import { getAgency } from "@/lib/agency";
import { getWorkspaceBilling, groupCap } from "@/lib/billing";
import { requireManager } from "@/lib/current-user";

export default async function AgencySettings() {
  const { workspaceId, agencyOwner } = await requireManager();
  const [agency, billing, groups] = await Promise.all([getAgency(workspaceId), getWorkspaceBilling(workspaceId), groupCap(workspaceId)]);
  return <AgencySettingsView agency={agency} owner={agencyOwner} plan={billing.caps.label} groups={groups} />;
}
