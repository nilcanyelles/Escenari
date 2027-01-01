"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getProfile } from "@/lib/current-user";
import { getSelectedBandId } from "@/lib/band-scope";
import { ownCard } from "@/lib/own-card";
import type { PersonCardData } from "@/lib/person-card";
import { spaceProblem, uploadFileBlob } from "@/lib/blob-storage";
import { isNavApp, NAV_APP_COOKIE } from "@/lib/nav-app";
import { inTransaction, renameProfile } from "@/lib/rename-person";

// El que és del compte i no de cap grup: l'app de navegació i, mentre no s'és a cap grup, tot
// el perfil. En entrar en un grup, passa a la fitxa que hi té (vegeu linkPersonProfile).

const again = () => { revalidatePath("/perfil"); revalidatePath("/artista/perfil"); };
/** El teu perfil, per obrir-lo a sobre de la pantalla on ets. */
export async function openOwnCardAction(): Promise<PersonCardData> {
  const me = await getProfile();
  if (!me) throw new Error("Sessió no vàlida");
  return ownCard(me, await getSelectedBandId());
}
const inSomeGroup = async (id: string) => (await db().query("select 1 from band_members where clerk_user_id=$1 limit 1", [id])).rows.length > 0;

export async function setNavAppAction(app: string): Promise<{ ok: boolean; error?: string }> {
  const me = await getProfile();
  if (!me) return { ok: false, error: "Sessió no vàlida" };
  if (!isNavApp(app)) return { ok: false, error: "App no vàlida" };
  await db().query("update profiles set nav_app=$1 where clerk_user_id=$2", [app, me.clerkUserId]);
  // El navegador la llegeix directament on s'obren les ubicacions.
  (await cookies()).set(NAV_APP_COOKIE, app, { path: "/", maxAge: 31536000, sameSite: "lax" });
  again();
  return { ok: true };
}

export async function saveSoloProfileAction(input: { name: string; bio: string; igHandle: string; phone: string; instruments: string[] }): Promise<{ ok: boolean; error?: string }> {
  const me = await getProfile();
  if (!me) return { ok: false, error: "Sessió no vàlida" };
  if (await inSomeGroup(me.clerkUserId)) return { ok: false, error: "Ja ets en un grup: torna a obrir el perfil per editar-lo." };
  const name = (input.name || "").trim() || me.name;
  const res = await inTransaction(() => db().connect(), async (q) => {
    // Qui porta una agència sense grups hi té fitxa: hi va el mateix, i així no es perd en crear-ne un.
    const cards = (await q("select id, workspace_id from person_profiles where clerk_user_id=$1", [me.clerkUserId])).rows;
    for (const c of cards) await renameProfile(q, c.id, c.workspace_id, name);
    const args = [me.clerkUserId, input.bio, input.igHandle.trim().replace(/^@/, ""), input.phone.trim(), JSON.stringify(input.instruments.map((i) => i.trim()).filter(Boolean))];
    // Les funcions de crew que ja hi tingués es queden (vegeu splitKnown).
    await q("update person_profiles set bio=$2, ig_handle=$3, phone=$4, instruments=$5::jsonb || (select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements_text(instruments) x where x like 'crew:%') where clerk_user_id=$1", args);
    await q("update profiles set bio=$2, ig_handle=$3, phone=$4, instruments=$5, name=$6 where clerk_user_id=$1", [...args, name]);
  });
  if (res.ok) again();
  return res;
}

export async function uploadSoloPhotoAction(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  const me = await getProfile(), file = formData.get("file") as File | null;
  if (!me) return { ok: false, error: "Sessió no vàlida" };
  if (!file) return { ok: false, error: "Falta el fitxer" };
  if (await inSomeGroup(me.clerkUserId)) return { ok: false, error: "Ja ets en un grup: torna a obrir el perfil per editar-lo." };
  if (file.size > 8 * 1024 * 1024) return { ok: false, error: "Màxim 8 MB" };
  if (!file.type.startsWith("image/")) return { ok: false, error: "Ha de ser una imatge" };
  const full = await spaceProblem(file.size);
  if (full) return { ok: false, error: full };
  const id = "fl" + Date.now() + Math.floor(Math.random() * 1000);
  const blobUrl = await uploadFileBlob("files/" + id, Buffer.from(await file.arrayBuffer()), file.type);
  // Encara no és de cap agència: el fitxer tampoc.
  await db().query(
    "insert into files (id, workspace_id, band_id, song_id, name, mime, size, data, uploaded_by, blob_url) values ($1,null,null,null,$2,$3,$4,null,$5,$6)",
    [id, file.name || "foto", file.type, file.size, me.name, blobUrl]);
  await db().query("update profiles set photo_file_id=$1 where clerk_user_id=$2", [id, me.clerkUserId]);
  await db().query("update person_profiles set photo_file_id=$1 where clerk_user_id=$2", [id, me.clerkUserId]);
  again();
  return { ok: true };
}
