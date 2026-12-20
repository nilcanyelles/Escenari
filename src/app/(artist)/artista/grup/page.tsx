import { redirect } from "next/navigation";
import { Suspense } from "react";
import GroupHomeView from "@/components/GroupHomeView";
import { requireArtist } from "@/lib/current-user";
import { getArtistBandsFull, getArtistConcertsFull } from "@/lib/artist-data";
import { getContacts } from "@/lib/data";
import { getContactInteractions } from "@/lib/contacts-data";
import { getLinkedMembers, getBackupRequests } from "@/lib/group-data";
import { getRiders, getSetlists, getBandEditors } from "@/lib/material-data";
import { getFormations } from "@/lib/formation-data";
import { getSongs, getBandFiles } from "@/lib/songs";
import { getSelectedBandId } from "@/lib/band-scope";
import { getTeamPhotosAndIg, getHiddenBandsByName } from "@/lib/person-profile";
import { memberPerms } from "@/lib/perms";
import { normalize } from "@/lib/text";
import { today } from "@/lib/format";
import { db } from "@/lib/db";
import { getSocialPrevMonth } from "@/lib/social-sync";
import { requireBandAccess } from "@/lib/band-access";
import { getUpcomingTrips } from "@/lib/trips-data";

export const dynamic = "force-dynamic";

// Pàgina del grup per al músic: mateixes pestanyes que el gestor, amb els
// permisos que aquest li hagi donat (equip sense altes ni codis d'unió).
export default async function ArtistGrupPage() {
  const profile = await requireArtist();
  const [bands, concerts, selectedRaw] = await Promise.all([
    getArtistBandsFull(profile.clerkUserId),
    getArtistConcertsFull(profile.clerkUserId),
    getSelectedBandId(),
  ]);
  const bandId = bands.length === 1 ? bands[0].id : bands.some((b) => b.id === selectedRaw) ? selectedRaw : "";
  if (!bandId) redirect("/artista/agenda");

  const band = bands.find((b) => b.id === bandId)!;
  const workspaceId = (await db().query("select workspace_id from bands where id=$1", [bandId])).rows[0]?.workspace_id;

  const link = (await db().query(
    "select member_name from band_members where band_id=$1 and clerk_user_id=$2",
    [bandId, profile.clerkUserId]
  )).rows[0];
  const myName = link?.member_name || profile.name;
  const me = (band.members || []).find((m) => normalize(m.name) === normalize(myName)) || null;
  const caps = memberPerms(me);
  // Amb el permís "Contactes", o si qui mira és també de l'agència (ha
  // triat la vista de músic amb el mateix compte), veu els contactes.
  const canContacts = caps.contacts || profile.role === "manager";

  const concertCountByPerson: Record<string, number> = {};
  concerts.forEach((c) => {
    if (c.status === "cancel·lat") return;
    Object.entries(c.attendance || {}).forEach(([name, val]) => {
      if (val === "yes") concertCountByPerson[name] = (concertCountByPerson[name] || 0) + 1;
    });
  });

  const [linkedMembers, backupRequests, riders, setlists, editors, songs, files, socialPrev, formations, contacts, contactInteractions, trips] = await Promise.all([
    getLinkedMembers(bandId),
    getBackupRequests(workspaceId, { bandId }),
    getRiders(bandId),
    getSetlists(bandId),
    getBandEditors(bandId),
    getSongs(bandId),
    getBandFiles(bandId),
    getSocialPrevMonth(bandId, today()),
    getFormations(bandId),
    canContacts && workspaceId ? getContacts(workspaceId) : Promise.resolve([]),
    canContacts && workspaceId ? getContactInteractions(workspaceId) : Promise.resolve([]),
    // Sense els viatges, la resta de la pàgina ha de sortir igualment.
    requireBandAccess(bandId).then((a) => getUpcomingTrips(bandId, a, today())).catch((err) => { console.error("getUpcomingTrips:", err); return null; }),
  ]);

  const [{ photosByName, igByName }, hiddenBandsByName] = await Promise.all([
    getTeamPhotosAndIg(workspaceId, [bandId]),
    getHiddenBandsByName(workspaceId),
  ]);

  return (
    <Suspense fallback={null}>
      <GroupHomeView
        band={band}
        allBands={bands}
        concerts={concerts.filter((c) => c.bandId === bandId)}
        linkedMembers={linkedMembers}
        backupRequests={backupRequests}
        concertCountByPerson={concertCountByPerson}
        riders={riders}
        setlists={setlists}
        editors={editors}
        songs={songs}
        files={files}
        formations={formations}
        contacts={contacts}
        contactInteractions={contactInteractions}
        hiddenBandsByName={hiddenBandsByName}
        photosByName={photosByName}
        igByName={igByName}
        viewer="artist"
        caps={caps}
        myName={myName}
        socialPrev={socialPrev}
        trips={trips}
        today={today()}
      />
    </Suspense>
  );
}
