import { Suspense } from "react";
import AgencySettings from "@/app/(app)/agencia/Settings";
import PageSlot from "../PageSlot";
import { requireAccount } from "@/lib/current-user";
import { hasAgency, scopeHere } from "@/lib/my-groups-data";

// La configuració de l'agència. La d'un grup és a ../layout.tsx.
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireAccount();
  if (!hasAgency(profile) || (await scopeHere(profile)).bandId) return children;
  return <><Suspense fallback={null}><AgencySettings /></Suspense><PageSlot>{children}</PageSlot></>;
}
