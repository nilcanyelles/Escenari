import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { getProfile } from "@/lib/current-user";
import { entryGroup, hrefIn } from "@/lib/my-groups";
import { allArea, getMyGroups } from "@/lib/my-groups-data";
import { OPENED, splashHtml } from "@/lib/splash";
import { BAND_COOKIE, BAND_YEAR, LAST_BAND_COOKIE } from "@/lib/band-cookie";
import { paths } from "@/lib/paths";

export const dynamic = "force-dynamic";

// L'entrada de l'app, per a tothom: obre l'Inici de l'últim lloc on s'era (un grup o
// l'agència) i, si ja no hi és, el del primer grup. No és una pàgina perquè ha de deixar
// triat el grup, i una pàgina no pot desar cookies.
export async function GET(req: NextRequest) {
  // En obrir l'app (la icona o l'adreça escrita, mai des d'un enllaç), primer el logo; ella mateixa hi torna.
  const to = req.nextUrl.searchParams, h = req.headers;
  if (!req.nextUrl.search && h.get("sec-fetch-site") === "none" && h.get("sec-fetch-mode") === "navigate")
    return new Response(splashHtml(), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  to.delete(OPENED);
  const query = to.size ? "?" + to : "";
  const profile = await getProfile();
  if (!profile) redirect(paths.onboarding());
  if (!profile.username) redirect(paths.username);
  const store = await cookies();
  const where = entryGroup(await getMyGroups(profile), store.get(BAND_COOKIE)?.value, store.get(LAST_BAND_COOKIE)?.value || "", allArea(profile) === "manager");
  if (!where) redirect(paths.newGroup + query);
  store.set(BAND_COOKIE, where === "agencia" ? "" : where.id, { path: "/", maxAge: BAND_YEAR, sameSite: "lax" });
  redirect(hrefIn(where, "inici") + query);
}
