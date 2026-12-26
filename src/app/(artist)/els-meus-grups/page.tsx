import Link from "next/link";
import BandLogo from "@/components/BandLogo";
import { requireArtist } from "@/lib/current-user";
import { getArtistBands, getPendingInvitations } from "@/lib/artist-data";
import { permsByBand } from "@/lib/band-access";
import { bandPhotoDataUri } from "@/lib/tags";
import InvitationCard from "./InvitationCard";
import JoinByCode from "./JoinByCode";
import CreateGroupLauncher from "./CreateGroupLauncher";
import ViewSwitchToast from "@/components/ViewSwitchToast";

export const dynamic = "force-dynamic";

export default async function ArtistGroupsPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  const profile = await requireArtist();
  const [bands, invitations, access] = await Promise.all([
    getArtistBands(profile.clerkUserId),
    getPendingInvitations(profile.email),
    permsByBand(profile.clerkUserId),
  ]);

  return (
    <div>
      <ViewSwitchToast />
      {/* Un músic sense grup propi (ni agència) en pot crear un, i el gestiona. */}
      {profile.role === "artist" && !profile.workspaceId && (
        <CreateGroupLauncher selfName={profile.name} selfInstruments={profile.instruments} />
      )}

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

      <div className="artist-section-title">Els meus grups</div>
      {bands.length === 0 ? (
        <div className="artist-empty">
          Encara no formes part de cap grup. Accepta una invitació o introdueix el codi que t&apos;hagi passat el gestor.
        </div>
      ) : (
        <div className="artist-band-grid">
          {bands.map((band) => {
            const c1 = band.color1 || "#8b7bff";
            const c2 = band.color2 || "#e86bd0";
            const can = access[band.id]?.perms;
            const material = [can?.riders && "Riders", can?.setlists && "Setlists"].filter(Boolean).join(" i ").replace("i S", "i s");
            return (
              <div className="artist-band-card" key={band.id}>
                <div className="artist-band-banner" style={{ background: `linear-gradient(120deg, ${c1}, ${c2})` }}></div>
                <div className="artist-band-body">
                  <BandLogo className="artist-band-logo" src={band.logo || bandPhotoDataUri({ id: band.id, name: band.name })} alt="" />
                  <div className="artist-band-name">{band.name}</div>
                  <div className="artist-band-meta">
                    {band.city ? `${band.city} · ` : ""}
                    {band.memberCount} {band.memberCount === 1 ? "membre" : "membres"}
                  </div>
                  {material && <Link className="artist-band-material-link" href={`/material/${band.id}`}>{material}</Link>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="artist-section-title">Uneix-te amb un codi</div>
      <JoinByCode defaultInstruments={profile.instruments} initialCode={code} />
    </div>
  );
}
