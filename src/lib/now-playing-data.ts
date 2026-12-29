import { requireBandAccess } from "./band-access";
import { tripsOf } from "./cars";
import { addDays, today } from "./format";
import type { LiveTrips } from "./now-playing";
import { getBandTrips } from "./trips-data";
import type { Concert } from "./types";

// Els viatges dels bolos d'aquests dies, per saber si n'hi ha cap en curs a l'Inici
// del grup. Amb les mateixes regles que la pantalla de l'esdeveniment: qui no edita
// només rep els seus, i publicats. {} si no n'hi ha cap a prop (el més habitual).
export async function getLiveTrips(bandId: string, concerts: Concert[], me: string): Promise<Record<string, LiveTrips>> {
  // Un viatge pot sortir dies abans, i el rellotge de qui mira pot anar per un altre dia que el servidor.
  const from = addDays(today(), -3), to = addDays(today(), 7);
  const near = concerts.filter((c) => c.bandId === bandId && (c.kind || "bolo") === "bolo" && c.status !== "cancel·lat" && c.date >= from && c.date <= to);
  if (!near.length) return {};
  const all = await getBandTrips(bandId, { ...(await requireBandAccess(bandId)), memberName: me });
  return Object.fromEntries(near.map((c) => { const { trips, concerts: gigs } = tripsOf(all, c.id); return [c.id, { trips, concerts: gigs }]; }));
}
