import CreateAgency from "@/components/steps/CreateAgency";
import Once from "@/components/steps/Once";
import { requireArtist } from "@/lib/current-user";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.newAgency) };

// Qui ja té compte i vol portar grups d'altri: la mateixa agència que es pot crear en donar-se d'alta. Un compte
// només en té una. En crear-la es torna a demanar la pàgina: qui ja hi és, s'hi queda fins que l'obri (Once).
export default async function CreaAgenciaPage() {
  const profile = await requireArtist();
  return <Once at={profile.workspaceId ? paths.agency() : ""}><CreateAgency me={profile.name} /></Once>;
}
