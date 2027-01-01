import { redirect } from "next/navigation";
import { requireArtist } from "@/lib/current-user";
import CreateAgencyForm from "./CreateAgencyForm";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.newAgency) };

// Qui ja té compte i vol portar grups d'altri: la mateixa agència que es pot
// crear en donar-se d'alta. Un compte només en té una.
export default async function CreaAgenciaPage() {
  const profile = await requireArtist();
  if (profile.workspaceId) redirect(paths.agency());
  return <CreateAgencyForm />;
}
