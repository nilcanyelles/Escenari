import { NextResponse, type NextRequest } from "next/server";
import { currentSearchWho, searchAll, type Found } from "@/lib/search";

export const dynamic = "force-dynamic";

// La cerca general de la capçalera (Ctrl+K). Només consulta la base de dades
// quan algú escriu (el navegador espera 250 ms i cancel·la les cerques
// velles), d'un sol cop i de només lectura, i només torna el que qui busca
// pot veure (lib/search). Les pantalles les troba el navegador sol.

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(req: NextRequest): Promise<Response> {
  const who = await currentSearchWho();
  if (!who) return NextResponse.json({ error: "Sense sessió." }, { status: 401, headers: NO_STORE });
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ results: [] as Found[] }, { headers: NO_STORE });
  try {
    const results: Found[] = await searchAll(q, who);
    return NextResponse.json({ results }, { headers: NO_STORE });
  } catch (err) {
    console.error("cerca:", err);
    return NextResponse.json({ error: "No s'ha pogut cercar." }, { status: 500, headers: NO_STORE });
  }
}
