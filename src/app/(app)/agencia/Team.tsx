import AgencyTeamView from "@/components/agency/AgencyTeam";
import { getAgency, getAgencyInvitations, getAgencyMembers } from "@/lib/agency";
import { getWorkspaceBilling } from "@/lib/billing";
import { requireManager } from "@/lib/current-user";
import { ofAgency } from "@/lib/my-groups";
import { getMyGroups } from "@/lib/my-groups-data";

// Qui porta l'agència, amb els seus grups. Qui només en veu alguns no sap quins altres hi ha: se li diu que n'hi ha més, prou.
export default async function AgencyTeam() {
  const profile = await requireManager(), { workspaceId } = profile;
  const [mine, agency, members, invitations, billing] = await Promise.all([
    getMyGroups(profile), getAgency(workspaceId), getAgencyMembers(workspaceId), getAgencyInvitations(workspaceId, profile.agencyOwner), getWorkspaceBilling(workspaceId),
  ]);
  const groups = ofAgency(mine).map(({ id, name, logo, color1 }) => ({ id, name, logo, color1 })), seen = new Set(groups.map((g) => g.id));
  const only = <P extends { assignedBandIds: string[] }>(p: P) => { const ids = p.assignedBandIds.filter((id) => seen.has(id)); return { ...p, assignedBandIds: ids, others: !profile.agencyOwner && ids.length < p.assignedBandIds.length }; };
  return <AgencyTeamView agency={agency.name} me={profile.clerkUserId} owner={profile.agencyOwner} groups={groups} members={members.map(only)} invitations={invitations.map(only)} billing={billing} />;
}
