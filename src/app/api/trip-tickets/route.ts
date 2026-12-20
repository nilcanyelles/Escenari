import { NextResponse } from "next/server";
import { requireBandAccess, type BandAccess } from "@/lib/band-access";
import { saveTicket } from "@/lib/trip-tickets";

export const dynamic = "force-dynamic";

// Puja un bitllet en PDF per a un transport d'un viatge. Un fitxer per
// petició: si en falla un, els altres es pengen igualment.
export async function POST(req: Request) {
  const form = await req.formData();
  const bandId = String(form.get("bandId") || "");
  const file = form.get("file");
  if (!bandId || !(file instanceof File)) return NextResponse.json({ error: "falta el fitxer" }, { status: 400 });
  let access: BandAccess;
  try { access = await requireBandAccess(bandId, "events"); }
  catch { return NextResponse.json({ error: "no tens permís per editar viatges" }, { status: 403 }); }
  try {
    const r = await saveTicket(bandId, access.workspaceId, access.profile.name, file);
    return NextResponse.json(r, { status: r.error ? 400 : 200 });
  } catch (err) {
    console.error("trip-tickets:", err);
    return NextResponse.json({ error: "no s'ha pogut desar" }, { status: 500 });
  }
}
