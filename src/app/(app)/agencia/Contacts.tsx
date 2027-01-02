import AgencyContactsView from "@/components/agency/AgencyContacts";
import { syncAllBandPeopleToContacts } from "@/app/(app)/contactes/actions";
import { getAgency } from "@/lib/agency";
import { contactsIn } from "@/lib/band-contacts";
import { getContactInteractions } from "@/lib/contacts-data";
import { requireManager } from "@/lib/current-user";
import { getBands, getConcerts, getContacts } from "@/lib/data";
import { getHiddenBandsByName, getTeamPhotosAndIg } from "@/lib/person-profile";

// Els contactes de l'agència: la gent dels grups hi entra sola. «of», els de cada grup, per al filtre.
export default async function AgencyContacts() {
  const { workspaceId } = await requireManager();
  await syncAllBandPeopleToContacts(workspaceId);
  const [agency, contacts, bands, concerts, interactions, hiddenBandsByName] = await Promise.all([
    getAgency(workspaceId), getContacts(workspaceId), getBands(workspaceId), getConcerts(workspaceId, { monthsBack: 12 }), getContactInteractions(workspaceId), getHiddenBandsByName(workspaceId),
  ]);
  const { photosByName } = await getTeamPhotosAndIg(workspaceId, bands.map((b) => b.id));
  const of = Object.fromEntries(bands.map((b) => [b.id, contactsIn(b, concerts.filter((c) => c.bandId === b.id), contacts).map((c) => c.id)]));
  return <AgencyContactsView agency={agency.name} contacts={contacts} bands={bands} of={of} photosByName={photosByName} interactions={interactions} hiddenBandsByName={hiddenBandsByName} />;
}
