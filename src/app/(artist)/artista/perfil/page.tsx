import OwnProfile from "@/components/OwnProfile";
import { getSelectedBandId } from "@/lib/band-scope";
import { requireArtist } from "@/lib/current-user";
import { ownCard } from "@/lib/own-card";

export const dynamic = "force-dynamic";

// El teu perfil, amb tots els teus grups o sense cap.
export default async function ArtistProfilePage() {
  return <OwnProfile card={await ownCard(await requireArtist(), await getSelectedBandId())} />;
}
