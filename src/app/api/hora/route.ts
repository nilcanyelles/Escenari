export const dynamic = "force-dynamic";

// L'hora del servidor, per posar a l'hora el rellotge de la pantalla (lib/real-time.ts).
export function GET() {
  return new Response(String(Date.now()), { headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
}
