import ConcertsView from "@/components/ConcertsView";
import { getBands, getConcerts, getContacts } from "@/lib/data";
import { MANAGES, memberEvents, myNamesIn } from "@/lib/events-list";
import { getFormationsByWorkspace } from "@/lib/formation-data";
import { scopeHere } from "@/lib/my-groups-data";
import type { MyGroup } from "@/lib/my-groups";
import { today } from "@/lib/format";
import { requireAccount, requireManager, type Profile } from "@/lib/current-user";
import { scopeConcerts } from "@/lib/band-scope";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.events) };

type From = { profile: Profile; groups: MyGroup[]; bandId: string; full: boolean };

// Per defecte només es carreguen els concerts dels últims 12 mesos (més
// tots els futurs, siguin quan siguin) — evita transmetre anys d'historial
// cada cop que s'obre la pestanya. "?full=1" (botó "Carrega tot
// l'historial" a ConcertsView) en demana la llista sencera.
export default async function EventsPage({ searchParams }: { searchParams: Promise<{ full?: string }> }) {
  const { full } = await searchParams, profile = await requireAccount(), { groups, bandId, area } = await scopeHere(profile);
  const from = { profile, groups, bandId, full: !!full };
  return area === "manager" ? <ManagerEvents {...from} /> : <MemberEvents {...from} />;
}

// Els de l'agència. A «Tots els grups», també els dels grups de fora on es toca,
// amb el que s'hi pot veure i fer com a membre.
async function ManagerEvents({ profile, groups, bandId, full }: From) {
  const { workspaceId } = await requireManager(), monthsBack = full ? undefined : 12;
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
      fullHistoryLoaded={full}
    />
  );
}

// Els del músic: la mateixa taula, amb el que pot veure i fer a cada grup.
async function MemberEvents({ profile, bandId, full }: From) {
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
      fullHistoryLoaded={full}
      showMineToggle={seeAll}
    />
  );
}
