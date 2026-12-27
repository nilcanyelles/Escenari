import { notFound } from "next/navigation";
import BackLink from "@/components/BackLink";
import { requireArtist } from "@/lib/current-user";
import { requireConcertAccess } from "@/lib/band-access";
import { getBands, getConcerts } from "@/lib/data";
import { bandFor, concertFor } from "@/lib/money-for";
import { PosterDate } from "@/components/DayPartIcon";
import DiaTopActions from "@/components/DiaTopActions";
import DiaTrips from "@/components/DiaTrips";
import DiaBody from "@/components/DiaBody";
import { getLinkedMembers } from "@/lib/group-data";
import { getFormations } from "@/lib/formation-data";
import { getTeamPhotosAndIg } from "@/lib/person-profile";

export const dynamic = "force-dynamic";

// Bessona de la vista "dia de bolo" del gestor, per a qualsevol músic del
// grup convocat a aquest concert — mateix cos (DiaBody), sempre de només
// lectura: per editar l'assistència cal anar a la pestanya Convocatòria de
// la fitxa completa del concert, no des d'aquesta drecera.
export default async function ArtistDiaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await requireArtist();
  const { workspaceId, perms, memberName } = await requireConcertAccess(id);
  const [bands, concerts] = await Promise.all([getBands(workspaceId), getConcerts(workspaceId)]);
  const found = concerts.find((x) => x.id === id);
  if (!found) notFound();
  // Tot el que ve d'aquí s'envia al navegador: cap diner que no pugui veure.
  const c = concertFor(found, perms, memberName);
  const full = bands.find((b) => b.id === c.bandId);
  const band = full && bandFor(full, perms);
  const [linkedMembers, formations, teamPhotos] = await Promise.all([
    band ? getLinkedMembers(band.id) : Promise.resolve([]),
    band ? getFormations(band.id) : Promise.resolve([]),
    band ? getTeamPhotosAndIg(workspaceId, [band.id]) : Promise.resolve({ photosByName: {}, igByName: {} }),
  ]);
  const linkedNames = linkedMembers.map((m) => m.memberName);
  const navApp = profile.navApp;
  // Mateix càlcul que la pàgina pública de confirmació (ConfPoster), perquè
  // la convocatòria i el full de ruta mostrin la mateixa hora de trobada i
  // de concert — sempre els mateixos, sigui quina sigui la vista.

  return (
    <div className="dia">
      <div className="dia-top">
        {/* Torna allà d'on s'ha vingut: l'inici del grup (amb el bolo desplegat) o la fitxa. */}
        <BackLink href={`/artista/concerts/${id}`}>Concert</BackLink>
        <div className="dia-top-right">
          <span className="t-dim" style={{ fontSize: 12 }}>{c.bandName}</span>
          <DiaTopActions concert={c} band={band || null} base="/artista" />
        </div>
      </div>

      <div className="cd-poster">
        <div className="cd-poster-glow" aria-hidden="true"></div>
        <div className="cd-poster-kicker">{c.bandName}</div>
        <div className="cd-poster-subtitle">{c.festaEntitat || (c.kind && c.kind !== "bolo" ? (c.kind === "reunio" ? "reunió" : c.kind) : "concert")}</div>
        {c.city && <div className="cd-poster-title">{c.city.split(",")[0]}</div>}
        <PosterDate date={c.date} time={c.time} exactTime={c.exactTime} />
      </div>

      <DiaTrips concertId={c.id} navApp={navApp} />

      <DiaBody concert={c} band={band || null} linkedNames={linkedNames} navApp={navApp} formations={formations} photosByName={teamPhotos.photosByName} />
    </div>
  );
}
