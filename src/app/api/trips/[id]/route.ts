import { requireConcertAccess } from "@/lib/band-access";
import { getBandTrips } from "@/lib/trips-data";

export const dynamic = "force-dynamic";

// Tot el que cal per editar els viatges d'un esdeveniment des de l'inici del
// grup, que només en porta un resum. Ruta i no server action: no fa cua.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireConcertAccess(id, "events").catch(() => null);
  if (!access) return Response.json({ error: "Sense accés" }, { status: 403 });
  return Response.json(await getBandTrips(access.bandId, access), { headers: { "Cache-Control": "private, no-store" } });
}
