import ConcertsView from "@/components/ConcertsView";
import { getBands, getConcerts, getContacts } from "@/lib/data";
import { MANAGES, memberEvents, myNamesIn } from "@/lib/events-list";
import { getFormationsByWorkspace } from "@/lib/formation-data";
import { scopeHere } from "@/lib/my-groups-data";
import { today } from "@/lib/format";
import { requireManager } from "@/lib/current-user";
import { scopeConcerts } from "@/lib/band-scope";

export const dynamic = "force-dynamic";

// Per defecte només es carreguen els concerts dels últims 12 mesos (més
// tots els futurs, siguin quan siguin) — evita transmetre anys d'historial
// cada cop que s'obre la pestanya. "?full=1" (botó "Carrega tot
// l'historial" a ConcertsView) en demana la llista sencera.
// A «Tots els grups», també els dels grups de fora de l'agència on es toca,
// amb el que s'hi pot veure i fer com a membre.
export default async function ConcertsPage({ searchParams }: { searchParams: Promise<{ full?: string }> }) {
  const { full } = await searchParams, monthsBack = full ? undefined : 12;
  const profile = await requireManager(), { workspaceId } = profile;
  const { groups, bandId } = await scopeHere(profile, "manager", "/concerts");
  const only = bandId ? [] : groups.filter((g) => g.area === "artist").map((g) => g.id);
  const [bands, concerts, contacts, formations, outside, myNames] = await Promise.all([
    getBands(workspaceId), getConcerts(workspaceId, monthsBack ? { monthsBack } : undefined), getContacts(workspaceId),
    getFormationsByWorkspace(workspaceId), only.length ? memberEvents(profile, { monthsBack, only }) : null, myNamesIn(profile),
  ]);
  return (
    <ConcertsView
      area="manager"
      bands={outside ? [...bands, ...outside.bands] : bands}
      concerts={outside ? [...concerts, ...outside.concerts] : scopeConcerts(concerts, bandId)}
      rights={{ ...Object.fromEntries(bands.map((b) => [b.id, MANAGES])), ...outside?.rights }}
      contacts={contacts}
      formations={outside ? [...formations, ...outside.formations] : formations}
      myNames={myNames}
      selectedBandId={bandId}
      today={today()}
      fullHistoryLoaded={!!full}
    />
  );
}
