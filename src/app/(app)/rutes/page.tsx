import RoutesView from "@/components/RoutesView";
import { requireManager } from "@/lib/current-user";
import { requireBandAccess } from "@/lib/band-access";
import { getBandTrips } from "@/lib/trips-data";
import { mapLimit } from "@/lib/geocode";
import { scopeHere } from "@/lib/my-groups-data";
import { today } from "@/lib/format";

export const dynamic = "force-dynamic";

// Rutes i gires del grup triat, o de tots els seus: els de l'agència i els de
// fora on toca (d'aquests, el que hi pot veure com a membre: vegeu getBandTrips).
// Viu fora de /concerts perquè allà qualsevol subruta s'obre com a fitxa emergent.
export default async function RutesPage() {
  const profile = await requireManager();
  const { groups, bandId } = await scopeHere(profile, "manager", "/rutes");
  const data = await mapLimit(bandId ? groups.filter((g) => g.id === bandId) : groups, 5, async (g) => {
    const access = await requireBandAccess(g.id).catch(() => null);
    return access ? getBandTrips(g.id, access) : null;
  });
  return <RoutesView bands={data.filter((d) => d !== null)} today={today()} outside={groups.filter((g) => g.area === "artist").map((g) => g.id)} navApp={profile.navApp} />;
}
