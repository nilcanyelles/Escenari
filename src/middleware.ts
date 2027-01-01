import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { BAND_COOKIE } from "@/lib/band-cookie";
import { PUBLIC, moved } from "@/lib/paths";

const isPublic = createRouteMatcher(PUBLIC);

export default clerkMiddleware(async (auth, request) => {
  const { pathname, search, searchParams } = request.nextUrl;
  // Una adreça d'abans: porta a la d'ara. De moment, temporals (307): una de definitiva el navegador la recorda.
  const now = moved(pathname, search);
  if (now) return NextResponse.redirect(new URL(now, request.url), 307);
  if (!isPublic(request)) await auth.protect();
  // Un enllaç a una pantalla d'un grup (?grup=…), acabat d'obrir: es fa com si aquest fos el grup triat, i
  // ja surt la seva. Qui el deixa triat de debò és la pantalla (OpenGroup): si no és dels seus, no canvia res.
  const group = searchParams.get("grup");
  if (group && /^[\w-]{1,64}$/.test(group) && request.headers.get("sec-fetch-mode") === "navigate" && !request.headers.has("rsc")) {
    request.cookies.set(BAND_COOKIE, group);
    return NextResponse.next({ request: { headers: request.headers } });
  }
});

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|manifest.webmanifest|app-icon/|arrencada/|logo-mark.png|logo-escenari.png|instruments/|landing/|pdf.worker.min.mjs).*)",
  ],
};
