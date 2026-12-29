import RoutesView from "@/components/RoutesView";
import { requireArtist } from "@/lib/current-user";
import { requireBandAccess } from "@/lib/band-access";
import { getArtistBands } from "@/lib/artist-data";
import { getSelectedBandId } from "@/lib/band-scope";
import { getBandTrips } from "@/lib/trips-data";
import { toGroupArea } from "@/lib/my-groups-data";
import { today } from "@/lib/format";

export const dynamic = "force-dynamic";

// Rutes i gires dels grups del músic: només els viatges publicats que fa,
// tret que tingui el permís "Editar esdeveniments" (vegeu getBandTrips).
export default async function ArtistRutesPage() {
  const profile = await requireArtist();
  const [bands, selectedRaw] = await Promise.all([getArtistBands(profile.clerkUserId), getSelectedBandId()]);
  await toGroupArea(profile, selectedRaw, bands, "artist", "/rutes");
  const scoped = bands.some((b) => b.id === selectedRaw) ? bands.filter((b) => b.id === selectedRaw) : bands;
  const data = await Promise.all(scoped.map(async (b) => getBandTrips(b.id, await requireBandAccess(b.id))));
  return <RoutesView bands={data} today={today()} base="/artista" navApp={profile.navApp} />;
}
