import { notFound } from "next/navigation";
import BackLink from "@/components/BackLink";
import { getBands, getConcerts } from "@/lib/data";
import { requireManager } from "@/lib/current-user";
import { formatDateFull, formatConcertTime, capitalize } from "@/lib/format";
import DiaTopActions from "@/components/DiaTopActions";
import DiaTrips from "@/components/DiaTrips";
import DiaBody from "@/components/DiaBody";
import { getLinkedMembers } from "@/lib/group-data";
import { getFormations } from "@/lib/formation-data";
import { getTeamPhotosAndIg } from "@/lib/person-profile";
import { mapsHrefFor } from "@/lib/nav-app";
import { normalizeRouteSheet, withLiveConcertStart, type RouteSheet } from "@/lib/route-sheet";

export const dynamic = "force-dynamic";

// Vista "dia de bolo": tot el que cal a la furgoneta, en una sola pantalla de
// mòbil — horaris, adreça amb mapa, telèfons per trucar, caixet i formació.
// El cos (bombolles de mapa, horaris, contactes, qui ve, allotjament) viu a
// DiaBody, compartit amb la pàgina pública de confirmació (/conf/[token]),
// que el mostra igual en compartir per WhatsApp.
export default async function DiaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ de?: string }> }) {
  const [{ id }, { de }] = await Promise.all([params, searchParams]);
  const profile = await requireManager();
  const [bands, concerts] = await Promise.all([getBands(profile.workspaceId), getConcerts(profile.workspaceId)]);
  const c = concerts.find((x) => x.id === id);
  if (!c) notFound();
  const band = bands.find((b) => b.id === c.bandId);
  const [linkedMembers, formations, teamPhotos] = await Promise.all([
    band ? getLinkedMembers(band.id) : Promise.resolve([]),
    band ? getFormations(band.id) : Promise.resolve([]),
    band ? getTeamPhotosAndIg(profile.workspaceId, [band.id]) : Promise.resolve({ photosByName: {}, igByName: {} }),
  ]);
  const linkedNames = linkedMembers.map((m) => m.memberName);
  const mapsQuery = [c.venue, c.address, c.city].filter(Boolean).join(", ");
  // Mateix càlcul que la pàgina pública de confirmació (ConfPoster), perquè
  // la convocatòria i el full de ruta mostrin la mateixa hora de trobada i
  // de concert — sempre els mateixos, sigui quina sigui la vista.
  const rs = normalizeRouteSheet(c.routeSheet as RouteSheet | null, c);
  const phases = withLiveConcertStart(rs.schedule, c.exactTime).filter((p) => p.phase && p.start);
  const concertPhase = phases.find((p) => p.phase.trim().toLowerCase() === "concert");
  const callPhase = phases.find((p) => p !== concertPhase);

  return (
    <div className="dia">
      <div className="dia-top">
        {/* Torna allà d'on s'ha vingut: l'inici del grup (amb el bolo desplegat) o la fitxa. */}
        {de === "inici" ? <BackLink href={`/grup?bolo=${id}`}>Grup</BackLink> : <BackLink href={`/concerts/${id}`}>Concert</BackLink>}
        <div className="dia-top-right">
          <span className="t-dim" style={{ fontSize: 12 }}>{c.bandName}</span>
          <DiaTopActions concert={c} band={band || null} />
        </div>
      </div>

      <div className="cd-poster">
        <div className="cd-poster-glow" aria-hidden="true"></div>
        <div className="cd-poster-kicker">{c.bandName}</div>
        <div className="cd-poster-subtitle">{c.festaEntitat || (c.kind && c.kind !== "bolo" ? (c.kind === "reunio" ? "reunió" : c.kind) : "concert")}</div>
        {c.city && <div className="cd-poster-title">{c.city.split(",")[0]}</div>}
        {c.venue && (
          <a className="cd-poster-place" href={mapsHrefFor(profile.navApp, mapsQuery)} target="_blank" rel="noreferrer">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
            {c.venue}
          </a>
        )}
        <div className="cd-poster-date">{capitalize(formatDateFull(c.date))}{c.exactTime ? ` — ${c.exactTime}` : c.time ? ` — ${formatConcertTime(c.time)}` : ""}</div>
        {(callPhase || concertPhase) && (
          <div className="bento-next-sched">
            {callPhase && <div className={"bento-next-sched-row" + (callPhase.highlight ? " hl" : "")}><span>{callPhase.phase}</span><b>{callPhase.start}</b></div>}
            {concertPhase && <div className={"bento-next-sched-row" + (concertPhase.highlight ? " hl" : "")}><span>{concertPhase.phase}</span><b>{concertPhase.start}</b></div>}
          </div>
        )}
      </div>

      <DiaTrips concertId={c.id} navApp={profile.navApp} />

      <DiaBody concert={c} band={band || null} linkedNames={linkedNames} navApp={profile.navApp} formations={formations} photosByName={teamPhotos.photosByName} />
    </div>
  );
}
