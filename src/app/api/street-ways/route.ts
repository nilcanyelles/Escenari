import { getStreetWaysAction } from "@/app/(app)/concerts/actions";

export const dynamic = "force-dynamic";

// Carrers del mini-mapa de l'inici del grup. Overpass pot trigar mig minut i
// les server actions van en fila: com a ruta, no fa esperar res més (per
// exemple, desar un viatge).
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, lat = Number(q.get("lat") || NaN), lon = Number(q.get("lon") || NaN), radius = Number(q.get("r") || NaN);
  if (!(Math.abs(lat) <= 85 && Math.abs(lon) <= 180 && radius > 0 && radius <= 1500)) return Response.json({ error: "Punt no vàlid" }, { status: 400 });
  const r = await getStreetWaysAction(lat, lon, radius).catch(() => null);
  if (!r) return Response.json({ error: "Sense accés" }, { status: 403 });
  return Response.json(r, { headers: { "Cache-Control": "private, no-store" } });
}
