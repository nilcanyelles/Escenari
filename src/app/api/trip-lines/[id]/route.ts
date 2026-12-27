import { requireConcertAccess } from "@/lib/band-access";
import { concertPlaces, getBandTrips, tripLines } from "@/lib/trips-data";

export const dynamic = "force-dynamic";

// Traçats per al mapa dels viatges d'un esdeveniment: només els que pot veure
// qui ho demana. És una ruta i no una server action perquè les actions van en
// fila, i s'hauria d'esperar que acabessin els mini-mapes del pòster.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireConcertAccess(id).catch(() => null);
  if (!access) return Response.json({ error: "Sense accés" }, { status: 403 });
  const d = await getBandTrips(access.bandId, access);
  // També els llocs del full de ruta (descàrrega, pàrquing, allotjament, restaurants) i, si
  // no hi ha cap traçat, on és l'esdeveniment.
  const [lines, places] = await Promise.all([
    tripLines(d.trips.filter((t) => t.fromConcertId === id || t.toConcertId === id), d.concerts),
    concertPlaces(id).catch((err) => { console.error("concertPlaces:", err); return { spot: null, extras: [], points: {} }; }),
  ]);
  return Response.json({ lines, spot: places.spot, extras: places.extras, points: places.points }, { headers: { "Cache-Control": "private, no-store" } });
}
