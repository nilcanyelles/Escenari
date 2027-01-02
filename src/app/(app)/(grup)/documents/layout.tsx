import { Suspense } from "react";
import AgencyDocs from "@/app/(app)/agencia/Docs";
import PageSlot from "../PageSlot";
import { requireAccount } from "@/lib/current-user";
import { hasAgency, scopeHere } from "@/lib/my-groups-data";

// Els documents de l'agència: una sola pantalla per als riders, els vehicles i les carpetes, com a dins d'un grup (on la
// pantalla és a ../layout.tsx). Els contactes, que tarden més, els porta la seva pàgina.
export default async function DocumentsLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireAccount();
  if (!hasAgency(profile) || (await scopeHere(profile)).bandId) return children;
  return <><Suspense fallback={null}><AgencyDocs /></Suspense><PageSlot>{children}</PageSlot></>;
}
