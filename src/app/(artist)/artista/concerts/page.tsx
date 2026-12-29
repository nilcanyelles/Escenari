import ConcertsView from "@/components/ConcertsView";
import { requireArtist } from "@/lib/current-user";
import { memberEvents } from "@/lib/events-list";
import { scopeHere } from "@/lib/my-groups-data";
import { today } from "@/lib/format";

export const dynamic = "force-dynamic";

// Llistat de concerts del músic: mateixa taula que el gestor, amb el que
// cadascú pot veure i fer a cada grup. Per defecte només els últims 12
// mesos + tots els futurs (vegeu getConcerts a data.ts) — "?full=1" en
// carrega tot l'historial.
export default async function ArtistConcertsPage({ searchParams }: { searchParams: Promise<{ full?: string }> }) {
  const { full } = await searchParams;
  const profile = await requireArtist();
  const { bandId } = await scopeHere(profile, "artist", "/concerts");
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
      fullHistoryLoaded={!!full}
      showMineToggle={seeAll}
    />
  );
}
