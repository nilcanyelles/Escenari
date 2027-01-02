import AgencyHomeView from "@/components/agency/AgencyHome";
import { getAgency } from "@/lib/agency";
import { requireManager } from "@/lib/current-user";
import { getBands, getConcerts, getInvoices } from "@/lib/data";
import { db } from "@/lib/db";
import { myNamesIn } from "@/lib/events-list";
import { getFormationsByWorkspace } from "@/lib/formation-data";
import { addDays, today } from "@/lib/format";
import { monthBilling } from "@/lib/month-billing";
import { ofAgency } from "@/lib/my-groups";
import { getMyGroups } from "@/lib/my-groups-data";
import { getLiveTrips } from "@/lib/now-playing-data";

// L'Inici de l'agència: com el d'un grup, amb els esdeveniments de tots els que pot veure qui mira.
export default async function AgencyHome() {
  const profile = await requireManager(), { workspaceId } = profile, day = today();
  const [groups, agency, bands, concerts, invoices, formations, names, team] = await Promise.all([
    getMyGroups(profile), getAgency(workspaceId), getBands(workspaceId), getConcerts(workspaceId, { monthsBack: 1 }), getInvoices(workspaceId),
    getFormationsByWorkspace(workspaceId), myNamesIn(profile),
    db().query("select count(*)::int as n from profiles where workspace_id=$1 and role='manager'", [workspaceId]).then((r) => r.rows[0].n as number),
  ]);
  const trips = Object.assign({}, ...(await Promise.all(bands.map((b) => getLiveTrips(b.id, concerts, names[b.id] || "")))));
  const since = addDays(day, -8); // el calendari comença dilluns, i el que hi ha en curs pot venir de fa dies
  return (
    <AgencyHomeView
      agency={agency} groups={ofAgency(groups)} canCreate={profile.canCreateGroups} team={team} day={day}
      bands={bands} concerts={concerts.filter((c) => c.date >= since)} trips={trips} names={names}
      formations={formations.filter((f) => bands.some((b) => b.id === f.bandId))} navApp={profile.navApp}
      billed={monthBilling(concerts, invoices, day.slice(0, 7))}
    />
  );
}
