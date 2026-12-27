import ContactesView from "@/components/ContactesView";
import { getContacts, getBands, getConcerts } from "@/lib/data";
import { getContactInteractions } from "@/lib/contacts-data";
import { getHiddenBandsByName } from "@/lib/person-profile";
import { requireArtist } from "@/lib/current-user";
import { getArtistBandsFull } from "@/lib/artist-data";
import { permsByBand } from "@/lib/band-access";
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
  // Els de l'agència del grup on té el permís (mai els d'una altra on també
  // toqui); el gestor amb vista de músic, els seus.
  const mine = await permsByBand(profile.clerkUserId);
  const allowed = Object.values(mine).find((b) => b.perms.contacts);
  const manages = profile.role === "manager";
  const workspaceId = manages ? profile.workspaceId : allowed?.workspaceId;
  if (!workspaceId) {
    return <div className="panel t-dim" style={{ fontSize: 13 }}>No tens el permís &quot;Contactes&quot; a cap dels teus grups — demana-ho al gestor.</div>;
  }
  const [contacts, allBands, concerts, interactions, hiddenBandsByName] = await Promise.all([
    getContacts(workspaceId),
    getBands(workspaceId),
    getConcerts(workspaceId),
    getContactInteractions(workspaceId),
    getHiddenBandsByName(workspaceId),
  ]);
  const concertCountByPerson: Record<string, number> = {};
  concerts.forEach((c) => {
    if (c.status === "cancel·lat") return;
    Object.entries(c.attendance || {}).forEach(([name, val]) => {
      if (val === "yes") concertCountByPerson[name] = (concertCountByPerson[name] || 0) + 1;
    });
  });

  return <ContactesView canEdit={manages} contacts={contacts} allBands={manages ? allBands : allBands.map((b) => bandFor(b, mine[b.id]?.perms || memberPerms(null)))} concertCountByPerson={concertCountByPerson} interactions={interactions} hiddenBandsByName={hiddenBandsByName} embedded />;
}
