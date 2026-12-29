import ContactesView from "@/components/ContactesView";
import { getContacts, getBands } from "@/lib/data";
import { getContactInteractions } from "@/lib/contacts-data";
import { getGigsDone, getHiddenBandsByName } from "@/lib/person-profile";
import { requireManager } from "@/lib/current-user";
import { syncAllBandPeopleToContacts } from "@/app/(app)/contactes/actions";

export const dynamic = "force-dynamic";

export default async function ContactesPage() {
  const { workspaceId } = await requireManager();
  await syncAllBandPeopleToContacts(workspaceId);
  const [contacts, bands, concertCountByPerson, interactions, hiddenBandsByName] = await Promise.all([
    getContacts(workspaceId),
    getBands(workspaceId),
    getGigsDone(workspaceId),
    getContactInteractions(workspaceId),
    getHiddenBandsByName(workspaceId),
  ]);
  return <ContactesView contacts={contacts} allBands={bands} concertCountByPerson={concertCountByPerson} interactions={interactions} hiddenBandsByName={hiddenBandsByName} />;
}
