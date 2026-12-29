import RoutesView from "@/components/RoutesView";
import { getBands } from "@/lib/data";
import { requireManager } from "@/lib/current-user";
import { requireBandAccess } from "@/lib/band-access";
import { getSelectedBandId, resolveBandScope } from "@/lib/band-scope";
import { getBandTrips } from "@/lib/trips-data";
import { mapLimit } from "@/lib/geocode";
import { toGroupArea } from "@/lib/my-groups-data";
import { today } from "@/lib/format";

export const dynamic = "force-dynamic";

// Rutes i gires del grup seleccionat a la barra lateral, o de tots. Viu fora
// de /concerts perquè allà qualsevol subruta s'obre com a fitxa emergent.
export default async function RutesPage() {
  const profile = await requireManager();
  const [bands, selectedRaw] = await Promise.all([getBands(profile.workspaceId), getSelectedBandId()]);
  await toGroupArea(profile, selectedRaw, bands, "manager", "/rutes");
  const bandId = resolveBandScope(bands, selectedRaw);
  const scoped = bandId ? bands.filter((b) => b.id === bandId) : bands;
  // Un gestor amb visibilitat restringida no té accés a tots els grups.
  const data = await mapLimit(scoped, 5, async (b) => {
    const access = await requireBandAccess(b.id).catch(() => null);
    return access ? getBandTrips(b.id, access) : null;
  });
  return <RoutesView bands={data.filter((d) => d !== null)} today={today()} navApp={profile.navApp} />;
}
