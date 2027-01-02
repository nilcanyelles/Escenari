import AgencyDocsView from "@/components/agency/AgencyDocs";
import { getAgency } from "@/lib/agency";
import { requireManager } from "@/lib/current-user";
import { getBands } from "@/lib/data";
import { db } from "@/lib/db";
import { getDrives } from "@/lib/drive-data";
import { myNamesIn } from "@/lib/events-list";
import { getRidersOf } from "@/lib/material-data";

// Els documents de tots els grups de l'agència que pot veure qui mira.
export default async function AgencyDocs() {
  const profile = await requireManager(), { workspaceId } = profile, bands = await getBands(workspaceId), ids = bands.map((b) => b.id);
  const [agency, riders, drives, names, contacts] = await Promise.all([
    getAgency(workspaceId), getRidersOf(ids), getDrives(ids, { id: profile.clerkUserId, admin: true, canAdd: true }), myNamesIn(profile),
    db().query("select count(*)::int as n from contacts where workspace_id=$1", [workspaceId]).then((r) => r.rows[0].n as number),
  ]);
  return <AgencyDocsView agency={agency.name} bands={bands} riders={riders} drives={drives} names={names} me={profile.name} contacts={contacts} canCreate={profile.canCreateGroups} />;
}
