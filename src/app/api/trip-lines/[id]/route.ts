import { requireConcertAccess } from "@/lib/band-access";
import { concertSpot, getBandTrips, tripLines } from "@/lib/trips-data";

export const dynamic = "force-dynamic";

// Traçats per al mapa dels viatges d'un esdeveniment: només els que pot veure
// qui ho demana. És una ruta i no una server action perquè les actions van en
// fila, i s'hauria d'esperar que acabessin els mini-mapes del pòster.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireConcertAccess(id).catch(() => null);
  if (!access) return Response.json({ error: "Sense accés" }, { status: 403 });
  const d = await getBandTrips(access.bandId, access);
  const lines = await tripLines(d.trips.filter((t) => t.fromConcertId === id || t.toConcertId === id), d.concerts);
  // Sense cap traçat, el mapa mostra on és l'esdeveniment.
  const spot = lines.length ? null : await concertSpot(id);
  return Response.json({ lines, spot }, { headers: { "Cache-Control": "private, no-store" } });
}
