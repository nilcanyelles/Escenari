import MyGroupCard from "./MyGroupCard";
import { requireArtist } from "@/lib/current-user";
import { getArtistBands, getPendingInvitations } from "@/lib/artist-data";
import { bandPhotoDataUri } from "@/lib/tags";
import InvitationCard from "./InvitationCard";
import JoinByCode from "./JoinByCode";
import StartCards from "./StartCards";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.joinGroup()) };

export default async function ArtistGroupsPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  const profile = await requireArtist();
  const [bands, invitations] = await Promise.all([
    getArtistBands(profile.clerkUserId),
    getPendingInvitations(profile.email),
  ]);

  // Sense cap grup, aquesta és la pantalla de benvinguda.
  const none = bands.length === 0;
  const start = (
    <StartCards
      join={<JoinByCode defaultInstruments={profile.instruments} initialCode={code} />}
      create={!profile.workspaceId ? "own" : profile.canCreateGroups ? "agency" : null} agency={!profile.workspaceId}
      selfName={profile.name} selfInstruments={profile.instruments}
    />
  );

  return (
    <div>
      {none && <h1 className="routes-title st-title">Per on vols començar?</h1>}

      {invitations.length > 0 && (
        <>
          <div className="artist-section-title">Invitacions pendents</div>
          <div className="artist-gig-list" style={{ marginBottom: 8 }}>
            {invitations.map((inv) => (
              <InvitationCard
                key={inv.id}
                id={inv.id}
                bandName={inv.bandName}
                managerName={inv.managerName}
                logo={inv.bandLogo || bandPhotoDataUri({ id: inv.bandId, name: inv.bandName })}
              />
            ))}
          </div>
        </>
      )}

      {none ? start : (
        <>
          <div className="artist-section-title">Els meus grups</div>
          <div className="artist-band-grid">
            {bands.map((band) => (
              <MyGroupCard key={band.id} id={band.id} name={band.name} logo={band.logo || bandPhotoDataUri({ id: band.id, name: band.name })}
                sub={`${band.city ? `${band.city} · ` : ""}${band.memberCount} ${band.memberCount === 1 ? "membre" : "membres"}`} color1={band.color1 || "#8b7bff"} color2={band.color2 || "#e86bd0"} />
            ))}
          </div>
          <div className="artist-section-title">Un altre grup</div>
          {start}
        </>
      )}
    </div>
  );
}
