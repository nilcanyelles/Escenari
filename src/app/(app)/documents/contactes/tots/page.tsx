import { redirect } from "next/navigation";
import ContactesView from "@/components/ContactesView";
import { getContacts, getBands } from "@/lib/data";
import { getContactInteractions } from "@/lib/contacts-data";
import { getHiddenBandsByName, getTeamPhotosAndIg } from "@/lib/person-profile";
import { requireAccount, requireArtist, requireManager } from "@/lib/current-user";
import { getArtistBandsFull } from "@/lib/artist-data";
import { contactsWorkspace, permsByBand } from "@/lib/band-access";
import { hasAgency, scopeHere } from "@/lib/my-groups-data";
import { bandFor } from "@/lib/money-for";
import { memberPerms } from "@/lib/perms";
import { paths, withParams } from "@/lib/paths";
import { titleOf } from "@/lib/titles";
import { syncAllBandPeopleToContacts } from "@/app/(app)/contactes/actions";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.contacts()) };

// Tots els contactes, no només els del grup obert (aquests són dins de Documents). Amb l'agència oberta són els de la
// seva pestanya Documents.
export default async function AllContactsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const profile = await requireAccount(), { bandId, area } = await scopeHere(profile);
  if (!bandId && hasAgency(profile)) redirect(withParams(paths.home("contactes"), await searchParams));
  return area === "manager" ? <ManagerContacts /> : <MemberContacts />;
}

const everything = (workspaceId: string) => Promise.all([getContacts(workspaceId), getBands(workspaceId), getContactInteractions(workspaceId), getHiddenBandsByName(workspaceId)]);

async function ManagerContacts() {
  const { workspaceId } = await requireManager();
  await syncAllBandPeopleToContacts(workspaceId);
  const [contacts, bands, interactions, hiddenBandsByName] = await everything(workspaceId);
  const { photosByName } = await getTeamPhotosAndIg(workspaceId, bands.map((b) => b.id));
  return <ContactesView contacts={contacts} allBands={bands} photosByName={photosByName} interactions={interactions} hiddenBandsByName={hiddenBandsByName} />;
}

// Els de l'agència, per als músics amb el permís "Contactes". No són per grup (són
// de tot el workspace), així que n'hi ha prou que el permís estigui donat en algun
// dels seus grups. Editar-los, però, només ho fa el gestor.
async function MemberContacts() {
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
  const [contacts, allBands, interactions, hiddenBandsByName] = await everything(workspaceId);
  const { photosByName } = await getTeamPhotosAndIg(workspaceId, allBands.map((b) => b.id));
  return <ContactesView canEdit={manages} contacts={contacts} allBands={manages ? allBands : allBands.map((b) => bandFor(b, mine[b.id]?.perms || memberPerms(null)))} photosByName={photosByName} interactions={interactions} hiddenBandsByName={hiddenBandsByName} embedded />;
}
