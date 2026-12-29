import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { getProfile } from "@/lib/current-user";
import { getSelectedBandId } from "@/lib/band-scope";
import { entryGroup, hrefIn } from "@/lib/my-groups";
import { allArea, getMyGroups } from "@/lib/my-groups-data";
import { BAND_COOKIE, BAND_YEAR, LAST_BAND_COOKIE } from "@/lib/band-cookie";

export const dynamic = "force-dynamic";

// L'entrada de l'app, per a tothom: obre l'Inici de l'últim grup que es va fer
// servir i, si ja no hi és, el del primer. No és una pàgina perquè ha de deixar
// triat el grup, i una pàgina no pot desar cookies.
export async function GET(req: NextRequest) {
  const profile = await getProfile();
  if (!profile) redirect("/onboarding");
  if (!profile.username) redirect("/escull-usuari");
  const store = await cookies(), all = allArea(profile);
  const group = entryGroup(await getMyGroups(profile), await getSelectedBandId(), store.get(LAST_BAND_COOKIE)?.value || "");
  if (!group) redirect((all === "manager" ? "/agencia" : "/els-meus-grups") + req.nextUrl.search);
  store.set(BAND_COOKIE, group.id, { path: "/", maxAge: BAND_YEAR, sameSite: "lax" });
  redirect(hrefIn(group, all, "inici") + req.nextUrl.search);
}
