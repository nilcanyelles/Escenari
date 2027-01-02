"use client";

import { useRouter } from "next/navigation";
import ContactesView from "@/components/ContactesView";
import { GroupBar } from "@/components/GroupHome";
import type { ContactInteraction } from "@/lib/contacts-data";
import { paths, withParams } from "@/lib/paths";
import type { Band, Contact } from "@/lib/types";
import GroupChips, { useGroupFilter } from "./GroupChips";

// Els contactes de l'agència, com un apartat més de Documents. Amb un grup triat, la seva gent i la dels seus fulls de ruta («of»).
export default function AgencyContacts({ agency, contacts, bands, of, photosByName, interactions, hiddenBandsByName }: {
  agency: string; contacts: Contact[]; bands: Band[]; of: Record<string, string[]>; photosByName: Record<string, string>; interactions: ContactInteraction[]; hiddenBandsByName: Record<string, string[]>;
}) {
  const router = useRouter(), [filter, pick] = useGroupFilter(bands), ids = filter ? new Set(of[filter]) : null;
  return (
    <div className="glow ag ag-docs" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="glow-blooms" aria-hidden="true"></div>
      <GroupBar name={agency} tab="contactes" back="recursos" onBack={() => router.push(withParams(paths.home("recursos"), filter ? { filtre: filter } : {}))} />
      <GroupChips groups={bands} value={filter} onPick={pick} />
      <ContactesView contacts={ids ? contacts.filter((c) => ids.has(c.id)) : contacts} allBands={bands} photosByName={photosByName} interactions={interactions} hiddenBandsByName={hiddenBandsByName} embedded />
    </div>
  );
}
