import ContactesView from "@/components/ContactesView";
import { getContacts, getBands } from "@/lib/data";
import { getContactInteractions } from "@/lib/contacts-data";
import { getHiddenBandsByName, getTeamPhotosAndIg } from "@/lib/person-profile";
import { requireArtist } from "@/lib/current-user";
import { getArtistBandsFull } from "@/lib/artist-data";
import { contactsWorkspace, permsByBand } from "@/lib/band-access";
import { bandFor } from "@/lib/money-for";
import { memberPerms } from "@/lib/perms";

export const dynamic = "force-dynamic";

// Contactes de l'agència per a músics amb el permís "Contactes" — mateixa
// vista que /contactes (gestor), incrustada. Els contactes no són per grup
// (són de tot el workspace), així que n'hi ha prou que el permís estigui
// donat en algun dels grups del músic dins d'aquest workspace. Editar-los,
// però, només ho fa el gestor.
export default async function ArtistContactesPage() {
  const profile = await requireArtist();
  const bands = await getArtistBandsFull(profile.clerkUserId);
  if (bands.length === 0) {
    return <div className="panel t-dim" style={{ fontSize: 13 }}>Encara no formes part de cap grup.</div>;
  }
  const mine = await permsByBand(profile.clerkUserId);
  const manages = profile.role === "manager";
  const workspaceId = contactsWorkspace(profile, mine);
  if (!workspaceId) {
    return <div className="panel t-dim" style={{ fontSize: 13 }}>No tens el permís &quot;Contactes&quot; a cap dels teus grups — demana-ho al gestor.</div>;
  }
  const [contacts, allBands, interactions, hiddenBandsByName] = await Promise.all([
    getContacts(workspaceId),
    getBands(workspaceId),
    getContactInteractions(workspaceId),
    getHiddenBandsByName(workspaceId),
  ]);

  const { photosByName } = await getTeamPhotosAndIg(workspaceId, allBands.map((b) => b.id));
  return <ContactesView canEdit={manages} contacts={contacts} allBands={manages ? allBands : allBands.map((b) => bandFor(b, mine[b.id]?.perms || memberPerms(null)))} photosByName={photosByName} interactions={interactions} hiddenBandsByName={hiddenBandsByName} embedded />;
}
