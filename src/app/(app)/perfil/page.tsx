import OwnProfile from "@/components/OwnProfile";
import { getSelectedBandId } from "@/lib/band-scope";
import { requireAccount } from "@/lib/current-user";
import { ownCard } from "@/lib/own-card";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.profile) };

// El teu perfil, amb tots els teus grups o sense cap.
export default async function ProfilePage() {
  return <OwnProfile card={await ownCard(await requireAccount(), await getSelectedBandId())} />;
}
