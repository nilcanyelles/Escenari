import RoutesView from "@/components/RoutesView";
import { requireArtist } from "@/lib/current-user";
import { requireBandAccess } from "@/lib/band-access";
import { getArtistBands } from "@/lib/artist-data";
import { getBandTrips } from "@/lib/trips-data";
import { scopeHere } from "@/lib/my-groups-data";
import { today } from "@/lib/format";

export const dynamic = "force-dynamic";

// Rutes i gires dels grups del músic: només els viatges publicats que fa,
// tret que tingui el permís "Editar esdeveniments" (vegeu getBandTrips).
export default async function ArtistRutesPage() {
  const profile = await requireArtist();
  const { bandId } = await scopeHere(profile, "artist", "/rutes");
  const bands = (await getArtistBands(profile.clerkUserId)).filter((b) => !bandId || b.id === bandId);
  const data = await Promise.all(bands.map(async (b) => getBandTrips(b.id, await requireBandAccess(b.id))));
  return <RoutesView bands={data} today={today()} base="/artista" navApp={profile.navApp} />;
}
