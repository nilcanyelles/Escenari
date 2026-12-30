import { requireBandAccess } from "./band-access";
import { tripsOf } from "./cars";
import { today } from "./format";
import { nearEvents, type LiveTrips } from "./now-playing";
import { getBandTrips } from "./trips-data";
import type { Concert } from "./types";

// Els esdeveniments d'aquests dies (de qualsevol mena), amb els seus viatges, per saber si n'hi ha cap en curs a l'Inici
// del grup. Amb les mateixes regles que la pantalla de l'esdeveniment: qui no edita
// només rep els seus, i publicats. {} si no n'hi ha cap a prop (el més habitual).
export async function getLiveTrips(bandId: string, concerts: Concert[], me: string): Promise<Record<string, LiveTrips>> {
  const near = nearEvents(concerts, bandId, today());
  if (!near.length) return {};
  const all = await getBandTrips(bandId, { ...(await requireBandAccess(bandId)), memberName: me });
  return Object.fromEntries(near.map((c) => { const { trips, concerts: gigs } = tripsOf(all, c.id); return [c.id, { trips, concerts: gigs }]; }));
}
