import ContactesView from "@/components/ContactesView";
import { getContacts, getBands } from "@/lib/data";
import { getContactInteractions } from "@/lib/contacts-data";
import { getHiddenBandsByName, getTeamPhotosAndIg } from "@/lib/person-profile";
import { requireManager } from "@/lib/current-user";
import { syncAllBandPeopleToContacts } from "@/app/(app)/contactes/actions";

export const dynamic = "force-dynamic";

export default async function ContactesPage() {
  const { workspaceId } = await requireManager();
  await syncAllBandPeopleToContacts(workspaceId);
  const [contacts, bands, interactions, hiddenBandsByName] = await Promise.all([
    getContacts(workspaceId),
    getBands(workspaceId),
    getContactInteractions(workspaceId),
    getHiddenBandsByName(workspaceId),
  ]);
  const { photosByName } = await getTeamPhotosAndIg(workspaceId, bands.map((b) => b.id));
  return <ContactesView contacts={contacts} allBands={bands} photosByName={photosByName} interactions={interactions} hiddenBandsByName={hiddenBandsByName} />;
}
