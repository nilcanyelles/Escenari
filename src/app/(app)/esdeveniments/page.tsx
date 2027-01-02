import { cookies } from "next/headers";
import ConcertsView from "@/components/ConcertsView";
import { getBands, getConcerts, getContacts } from "@/lib/data";
import { seenView, VIEW_COOKIE, type EventsView } from "@/lib/events-calendar";
import { MANAGES, memberEvents, myNamesIn } from "@/lib/events-list";
import { getFormationsByWorkspace } from "@/lib/formation-data";
import { scopeHere } from "@/lib/my-groups-data";
import { today } from "@/lib/format";
import { requireAccount, requireManager, type Profile } from "@/lib/current-user";
import { scopeConcerts } from "@/lib/band-scope";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.events) };

type From = { profile: Profile; bandId: string; full: boolean; view: EventsView };

// Per defecte només es carreguen els concerts dels últims 12 mesos (més
// tots els futurs, siguin quan siguin) — evita transmetre anys d'historial
// cada cop que s'obre la pestanya. "?full=1" (botó "Carrega tot
// l'historial" a ConcertsView) en demana la llista sencera.
export default async function EventsPage({ searchParams }: { searchParams: Promise<{ full?: string }> }) {
  const { full } = await searchParams, profile = await requireAccount(), { bandId, area } = await scopeHere(profile);
  const from = { profile, bandId, full: !!full, view: seenView(`${VIEW_COOKIE}=${(await cookies()).get(VIEW_COOKIE)?.value}`) };
  return area === "manager" ? <ManagerEvents {...from} /> : <MemberEvents {...from} />;
}

// Els de l'agència: a «Tots els grups», els de tots els seus. Els dels grups de fora on es toca es veuen entrant-hi.
async function ManagerEvents({ profile, bandId, full, view }: From) {
  const { workspaceId } = await requireManager();
  const [bands, concerts, contacts, formations, myNames] = await Promise.all([
    getBands(workspaceId), getConcerts(workspaceId, full ? undefined : { monthsBack: 12 }), getContacts(workspaceId),
    getFormationsByWorkspace(workspaceId), myNamesIn(profile),
  ]);
  return (
    <ConcertsView
      area="manager"
      bands={bands}
      concerts={scopeConcerts(concerts, bandId)}
      rights={Object.fromEntries(bands.map((b) => [b.id, MANAGES]))}
      contacts={contacts}
      formations={formations}
      myNames={myNames}
      selectedBandId={bandId}
      today={today()}
      view={view}
      fullHistoryLoaded={full}
    />
  );
}

// Els del músic: la mateixa taula, amb el que pot veure i fer a cada grup.
async function MemberEvents({ profile, bandId, full, view }: From) {
  const { bands, concerts, rights, myNames, formations, seeAll } = await memberEvents(profile, { monthsBack: full ? undefined : 12, only: bandId ? [bandId] : undefined });
  return (
    <ConcertsView
      area="artist"
      bands={bands}
      concerts={concerts}
      rights={rights}
      selectedBandId={bandId}
      myNames={myNames}
      formations={formations}
      today={today()}
      view={view}
      fullHistoryLoaded={full}
      showMineToggle={seeAll}
    />
  );
}
