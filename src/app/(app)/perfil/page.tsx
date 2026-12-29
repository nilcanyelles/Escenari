import OwnProfile from "@/components/OwnProfile";
import { getSelectedBandId } from "@/lib/band-scope";
import { requireManager } from "@/lib/current-user";
import { ownCard } from "@/lib/own-card";

export const dynamic = "force-dynamic";

// El teu perfil, quan portes una agència: la mateixa fitxa que a /artista/perfil.
export default async function ManagerProfilePage() {
  return <OwnProfile card={await ownCard(await requireManager(), await getSelectedBandId())} />;
}
