import { Suspense } from "react";
import ManagerGroup from "./ManagerGroup";
import MemberGroup from "./MemberGroup";
import PageSlot from "./PageSlot";
import { requireAccount } from "@/lib/current-user";
import { scopeHere } from "@/lib/my-groups-data";

export const dynamic = "force-dynamic";

// El grup obert. És aquí, i no a cada pàgina, perquè Inici, Cançons, Equip, Documents i Configuració són
// una sola pantalla amb adreces diferents: en passar de l'una a l'altra no es torna a fer ni perd res.
export default async function GroupLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireAccount(), { bandId, area } = await scopeHere(profile);
  if (!bandId) return children; // «Tots els grups»: cada pàgina sap on porta
  return (
    <>
      <Suspense fallback={null}>{area === "manager" ? <ManagerGroup bandId={bandId} /> : <MemberGroup bandId={bandId} />}</Suspense>
      <PageSlot>{children}</PageSlot>
    </>
  );
}
