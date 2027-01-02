import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { BAND_COOKIE } from "@/lib/band-cookie";
import { ALL, PUBLIC, eventAt, inside, moved, onlyAgency } from "@/lib/paths";
import { TAB_HEADER } from "@/lib/tab-header";

const isPublic = createRouteMatcher(PUBLIC);

export default clerkMiddleware(async (auth, request) => {
  const { pathname, search, searchParams } = request.nextUrl;
  // Una adreça d'abans: porta a la d'ara. De moment, temporals (307): una de definitiva el navegador la recorda.
  const now = moved(pathname, search);
  if (now) return NextResponse.redirect(new URL(now, request.url), 307);
  if (!isPublic(request)) await auth.protect();
  // Un enllaç a una pantalla d'un grup (?grup=…), acabat d'obrir: es fa com si aquest fos el grup triat, i
  // ja surt la seva. Qui el deixa triat de debò és la pantalla (OpenGroup): si no és dels seus, no canvia res.
  // A les de l'agència, igual: «Tots els grups».
  const opening = request.headers.get("sec-fetch-mode") === "navigate" && !request.headers.has("rsc");
  const group = opening && (onlyAgency(pathname) ? ALL : searchParams.get("grup")), tab = (opening && eventAt(pathname)?.at) || "";
  if (group && /^[\w-]{1,64}$/.test(group)) request.cookies.set(BAND_COOKIE, group);
  if (tab) request.headers.set(TAB_HEADER, tab);
  const own = group || tab ? { request: { headers: request.headers } } : undefined;
  // El nom i la pestanya de dins de l'adreça no fan una altra pantalla: el servidor la fa sense (lib/paths.ts, «inside»).
  const at = request.nextUrl.clone();
  at.pathname = inside(pathname);
  if (at.pathname !== pathname) return NextResponse.rewrite(at, own);
  if (own) return NextResponse.next(own);
});

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|manifest.webmanifest|app-icon/|arrencada/|logo-mark.png|logo-escenari.png|instruments/|landing/|pdf.worker.min.mjs).*)",
  ],
};
