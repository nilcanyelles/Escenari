import { NextResponse } from "next/server";
import { requireBandAccess } from "@/lib/band-access";
import { getFileBlob, shortLink } from "@/lib/blob-storage";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

// Un fitxer de «Documents»: només per a la gent del grup i el seu gestor, encara que algú altre en
// tingui l'adreça. L'original no passa pel nostre servidor: s'envia a una adreça del magatzem que
// caduca en uns minuts. «?mini», la miniatura; «?baixa», per descarregar-lo.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, ask = new URL(req.url).searchParams;
  const row = (await db().query("select band_id, kind, path, thumb_path from drive_files where id=$1 and ready", [id])).rows[0];
  // La mateixa resposta si no hi és que si no es pot veure: no es diu res a qui no és del grup.
  const gone = () => new NextResponse("No trobat", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!row) return gone();
  try { await requireBandAccess(row.band_id); } catch { return gone(); }

  if (ask.has("mini")) {
    const mini = row.thumb_path ? await getFileBlob(row.thumb_path) : null;
    if (!mini?.stream) return gone();
    // No canvia mai: cada aparell se la baixa un sol cop.
    return new NextResponse(mini.stream, { headers: { "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=604800, immutable" } });
  }
  const minutes = row.kind === "video" ? 30 : 5; // un vídeo es va demanant a trossos mentre es mira
  return NextResponse.redirect(await shortLink(row.path, minutes, ask.has("baixa")), { status: 302, headers: { "Cache-Control": `private, max-age=${ask.has("baixa") ? 0 : (minutes - 1) * 60}` } });
}
