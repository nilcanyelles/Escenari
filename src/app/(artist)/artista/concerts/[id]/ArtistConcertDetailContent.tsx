import { notFound, redirect } from "next/navigation";
import ConcertDetailView from "@/components/ConcertDetailView";
import { requireArtist } from "@/lib/current-user";
import { getArtistBandsFull, getArtistConcertsFull } from "@/lib/artist-data";
import { getConcertById, getConcertsOnDate, getClientHistory, getCompanyInfo, getClientDetails } from "@/lib/data";
import { contactsForForm } from "@/lib/contacts-data";
import { getRiders, getRiderApprovals } from "@/lib/material-data";
import { getFormations } from "@/lib/formation-data";
import { getLinkedMembers, getBackupRequests } from "@/lib/group-data";
import { getShareLinks } from "@/lib/share-data";
import { getTransactions } from "@/lib/finance";
import { bandFor, concertFor } from "@/lib/money-for";
import { getTeamPhotosAndIg } from "@/lib/person-profile";
import { permsIn } from "@/lib/perms";
import { today } from "@/lib/format";
import { emailConfigured } from "@/lib/email";
import { getWorkspaceBilling, activeLinksForConcert } from "@/lib/billing";
import { ensureShareLinkForConcert } from "@/app/(app)/concerts/share-actions";
import { getUnavailabilityTitlesOnDate } from "@/lib/unavailability";
import { db } from "@/lib/db";
import { dayPending } from "@/lib/route-sheet";

// El formulari d'un esdeveniment a l'àrea de músic. Qui és admin del grup hi pot
// fer exactament el mateix que el gestor. Qui té «Editar esdeveniments» sense ser-ho
// l'obre sense els diners: ni el caixet, ni el balanç, ni el contracte, ni el que
// només fan els admins no surten d'aquí. Els altres tenen la pantalla (EventPage).
export default async function ArtistConcertDetailContent({ id }: { id: string }) {
  const profile = await requireArtist();
  const [bands, [seen]] = await Promise.all([getArtistBandsFull(profile.clerkUserId), getArtistConcertsFull(profile.clerkUserId, { id })]);
  const band = bands.find((b) => b.id === seen?.bandId);
  const mine = band && (await db().query(
    "select b.workspace_id, m.member_name from bands b join band_members m on m.band_id = b.id where b.id=$1 and m.clerk_user_id=$2",
    [band.id, profile.clerkUserId]
  )).rows[0];
  const perms = permsIn(band, mine?.member_name || ""), { admin } = perms;
  if (!mine || !band || !perms.events) redirect(`/artista/concerts/${id}`);
  const workspaceId: string = mine.workspace_id, noMoney = { ...perms, finances: false };

  if (admin) await ensureShareLinkForConcert(id, workspaceId);
  const [concert, companyInfo, clientDetails, contacts, billing, activeLinks,
    linkedMembers, shareLinks, backupRequests, riders, formations, riderApprovals, transactions, teamPhotos] = await Promise.all([
    admin ? getConcertById(workspaceId, id) : concertFor(seen, noMoney, ""), admin ? getCompanyInfo(workspaceId) : undefined,
    admin ? getClientDetails(workspaceId) : {}, perms.contacts ? contactsForForm(workspaceId, band.id, admin) : [], admin ? getWorkspaceBilling(workspaceId) : undefined, admin ? activeLinksForConcert(workspaceId, id) : undefined,
    getLinkedMembers(band.id), admin ? getShareLinks(workspaceId, id) : [], admin ? getBackupRequests(workspaceId, { concertId: id }) : [],
    perms.riders ? getRiders(band.id) : [], getFormations(band.id), admin ? getRiderApprovals(workspaceId, id) : [], admin ? getTransactions(workspaceId) : [],
    getTeamPhotosAndIg(workspaceId, [band.id]),
  ]);
  if (!concert) notFound();
  const concertExpenses = transactions.filter((t) => t.concertId === id && t.kind === "despesa");
  const { photosByName } = teamPhotos;

  const unavailTitles = admin ? await getUnavailabilityTitlesOnDate(linkedMembers.map((lm) => lm.clerkUserId), concert.date) : {};
  const unavailByMember: Record<string, string> = {};
  linkedMembers.forEach((lm) => { if (unavailTitles[lm.clerkUserId]) unavailByMember[lm.memberName] = unavailTitles[lm.clerkUserId]; });

  const clashes: string[] = [];
  if (perms.seeAllEvents && concert.status !== "cancel·lat" && !dayPending(concert)) {
    const sameDay = await getConcertsOnDate(workspaceId, concert.date, id);
    sameDay.forEach((o) => {
      if (o.bandId !== concert.bandId || o.time !== concert.time) return;
      clashes.push(`${concert.bandName} ja té un altre esdeveniment el mateix dia i hora: ${o.city || o.venue || o.id} (${o.status}).`);
    });
  }

  const clientHistoryConcerts = !admin ? [] : await getClientHistory(workspaceId, concert.contact?.company || "", id, { bandId: concert.bandId });
  const clientHistory = clientHistoryConcerts.map((c) => ({
    date: c.date, city: c.city || c.venue || "—", amount: c.amount, status: c.status, paid: c.paid,
  }));

  return (
    <ConcertDetailView
      concert={concert}
      band={admin ? band : bandFor(band, noMoney)}
      bands={admin ? [band] : []}
      perms={perms}
      companyInfo={companyInfo}
      clientDetails={clientDetails}
      contacts={contacts}
      linkedMembers={admin ? linkedMembers : linkedMembers.map((m) => ({ ...m, email: "", clerkUserId: "" }))}
      unavailByMember={unavailByMember}
      shareLinks={shareLinks}
      backupRequests={backupRequests}
      riders={riders}
      formations={formations}
      riderApprovals={riderApprovals}
      clashes={clashes}
      clientHistory={clientHistory}
      concertExpenses={concertExpenses}
      emailReady={emailConfigured()}
      photosByName={photosByName}
      today={today()}
      managerName={profile.name}
      billing={billing}
      activeLinks={activeLinks}
      canUpgrade={false}
      base="/artista"
    />
  );
}
