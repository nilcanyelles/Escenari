import { redirect } from "next/navigation";
import { requireArtist } from "@/lib/current-user";
import CreateAgencyForm from "./CreateAgencyForm";

export const dynamic = "force-dynamic";

// Qui ja té compte i vol portar grups d'altri: la mateixa agència que es pot
// crear en donar-se d'alta. Un compte només en té una.
export default async function CreaAgenciaPage() {
  const profile = await requireArtist();
  if (profile.workspaceId) redirect("/agencia");
  return <CreateAgencyForm />;
}
