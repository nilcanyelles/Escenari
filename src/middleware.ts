import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// /f = formularis de concert, /m = riders i setlists (PDF), /a = aprovació de
// riders, /p = perfils de músic, /u = enllaç
// d'invitació per codi (WhatsApp). Els feeds iCal/públics i el cron van per
// token propi. /api/mcp (connector de ChatGPT / Claude) verifica el seu
// token OAuth ell mateix i respon 401 sense: una redirecció a l'inici de
// sessió trencaria els clients. /.well-known són les metadades OAuth públiques,
// i /ia la guia per connectar-s'hi. /api/hora només diu quina hora és. /sw.js i /sense-cobertura, el que surt sense
// connexió: no porten cap dada.
const isPublic = createRouteMatcher([
  "/", "/onboarding(.*)", "/sign-in(.*)", "/sign-up(.*)", "/f/(.*)", "/m/(.*)", "/a/(.*)", "/p/(.*)", "/j/(.*)", "/i/(.*)", "/u/(.*)", "/ct/(.*)", "/conf/(.*)", "/s/(.*)",
  "/api/ics/(.*)", "/api/public-events/(.*)", "/api/cron/(.*)", "/api/file/(.*)", "/api/rider-pdf/(.*)", "/api/stripe/(.*)",
  "/api/hora", "/api/mcp", "/api/mcp/(.*)", "/.well-known/(.*)", "/ia", "/sw.js", "/sense-cobertura",
]);

export default clerkMiddleware(async (auth, request) => {
  if (!isPublic(request)) await auth.protect();
});

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|manifest.webmanifest|app-icon/|arrencada/|logo-mark.png|logo-escenari.png|instruments/|landing/|pdf.worker.min.mjs).*)",
  ],
};
