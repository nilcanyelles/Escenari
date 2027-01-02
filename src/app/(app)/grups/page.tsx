import { redirect } from "next/navigation";
import OpenGroup from "@/components/shell/OpenGroup";
import AgencyGroups from "@/components/agency/AgencyGroups";
import { getWorkspaceBilling, groupCap } from "@/lib/billing";
import { requireAccount } from "@/lib/current-user";
import { ofAgency } from "@/lib/my-groups";
import { hasAgency, scopeHere } from "@/lib/my-groups-data";
import { paths } from "@/lib/paths";
import { splitInstruments } from "@/lib/tags";
import { titleOf } from "@/lib/titles";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.groups) };

// Els grups de l'agència que pot veure qui mira, i crear-ne.
export default async function GroupsPage() {
  const profile = await requireAccount();
  if (!hasAgency(profile)) redirect(paths.home());
  const { groups, bandId } = await scopeHere(profile);
  if (bandId) return <OpenGroup id="" />;
  const [billing, cap] = await Promise.all([getWorkspaceBilling(profile.workspaceId!), groupCap(profile.workspaceId!)]);
  return <><OpenGroup id="" shown /><AgencyGroups groups={ofAgency(groups)} jobs={splitInstruments(profile.agencyRole || "Mànager")} canCreate={profile.canCreateGroups} owner={profile.agencyOwner} billing={billing} cap={cap} /></>;
}
