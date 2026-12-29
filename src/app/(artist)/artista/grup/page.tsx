import { redirect } from "next/navigation";
import { Suspense } from "react";
import GroupHomeView from "@/components/GroupHomeView";
import { requireArtist } from "@/lib/current-user";
import { getArtistBandsFull, getArtistConcertsFull } from "@/lib/artist-data";
import { getContacts } from "@/lib/data";
import { getContactInteractions } from "@/lib/contacts-data";
import { getLinkedMembers, getBackupRequests } from "@/lib/group-data";
import { getRiders, getSetlists } from "@/lib/material-data";
import { getFormations } from "@/lib/formation-data";
import { getSongs } from "@/lib/songs";
import { getSelectedBandId } from "@/lib/band-scope";
import { getTeamPhotosAndIg, getHiddenBandsByName } from "@/lib/person-profile";
import { permsIn } from "@/lib/perms";
import OpenGroup from "@/components/shell/OpenGroup";
import { toGroupArea } from "@/lib/my-groups-data";
import { today } from "@/lib/format";
import { db } from "@/lib/db";
import { getLiveTrips } from "@/lib/now-playing-data";
import { getSocialPrevMonth } from "@/lib/social-sync";

export const dynamic = "force-dynamic";

// Pàgina del grup per al músic: mateixes pestanyes que el gestor, amb els
// permisos que aquest li hagi donat (equip sense altes ni codis d'unió).
export default async function ArtistGrupPage({ searchParams }: { searchParams: Promise<{ grup?: string }> }) {
  const asked = (await searchParams).grup; // un enllaç a un grup concret
  const profile = await requireArtist();
  const [bands, concerts, selectedRaw] = await Promise.all([
    getArtistBandsFull(profile.clerkUserId),
    getArtistConcertsFull(profile.clerkUserId),
    asked || getSelectedBandId(),
  ]);
  await toGroupArea(profile, selectedRaw, bands, "artist", "/grup");
  const bandId = bands.length === 1 ? bands[0].id : bands.some((b) => b.id === selectedRaw) ? selectedRaw : "";
  if (!bandId) redirect("/artista/concerts");

  const band = bands.find((b) => b.id === bandId)!;
  const workspaceId = (await db().query("select workspace_id from bands where id=$1", [bandId])).rows[0]?.workspace_id;

  const link = (await db().query(
    "select member_name from band_members where band_id=$1 and clerk_user_id=$2",
    [bandId, profile.clerkUserId]
  )).rows[0];
  const myName = link?.member_name || profile.name;
  // Músic o crew: els permisos es guarden a totes dues llistes. Del que no
  // pot veure no se n'envia res, no només s'amaga la pestanya.
  const caps = permsIn(band, myName);
  const agency = profile.role === "manager" && profile.workspaceId === workspaceId;

  const concertCountByPerson: Record<string, number> = {};
  concerts.forEach((c) => {
    if (c.status === "cancel·lat") return;
    Object.entries(c.attendance || {}).forEach(([name, val]) => {
      if (val === "yes") concertCountByPerson[name] = (concertCountByPerson[name] || 0) + 1;
    });
  });

  const [linkedMembers, backupRequests, riders, setlists, songs, socialPrev, formations, contacts, contactInteractions] = await Promise.all([
    getLinkedMembers(bandId),
    caps.admin ? getBackupRequests(workspaceId, { bandId }) : [],
    caps.riders ? getRiders(bandId) : [],
    caps.setlists ? getSetlists(bandId) : [],
    caps.songs || caps.setlists ? getSongs(bandId) : [], // per fer una setlist cal triar cançons
    getSocialPrevMonth(bandId, today()),
    getFormations(bandId),
    caps.contacts && workspaceId ? getContacts(workspaceId) : [],
    caps.contacts && workspaceId ? getContactInteractions(workspaceId) : [],
  ]);

  const [{ photosByName, igByName }, hiddenBandsByName, liveTrips] = await Promise.all([
    getTeamPhotosAndIg(workspaceId, [bandId]),
    getHiddenBandsByName(workspaceId),
    getLiveTrips(bandId, concerts, link?.member_name || ""),
  ]);

  return (
    <Suspense fallback={null}>
      <OpenGroup id={band.id} />
      <GroupHomeView
        key={band.id}
        band={band}
        allBands={bands}
        concerts={concerts.filter((c) => c.bandId === bandId)}
        linkedMembers={linkedMembers}
        backupRequests={backupRequests}
        concertCountByPerson={concertCountByPerson}
        riders={riders}
        setlists={setlists}
        songs={songs}
        formations={formations}
        contacts={contacts}
        contactInteractions={contactInteractions}
        hiddenBandsByName={hiddenBandsByName}
        photosByName={photosByName}
        igByName={igByName}
        viewer="artist"
        caps={caps}
        editsContacts={agency}
        myName={myName}
        socialPrev={socialPrev}
        liveTrips={liveTrips}
        navApp={profile.navApp}
        day={today()}
      />
    </Suspense>
  );
}
