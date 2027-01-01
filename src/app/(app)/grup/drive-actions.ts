"use server";

import { randomUUID } from "node:crypto";
import { requireBandAccess, type BandAccess } from "@/lib/band-access";
import { NO_SPACE, SPACE_LIMIT } from "@/lib/blob-space";
import { deleteBlobs, spaceProblem, uploadFileBlob, uploadPass, uploadedSize } from "@/lib/blob-storage";
import { db } from "@/lib/db";
import { ALL_BYTES } from "@/lib/drive-data";
import { plainName, renamed, typeOf, uploadProblem } from "@/lib/drive";
import { appChanged } from "@/lib/fresh";

// «Documents», el drive del grup. Ho veu tothom del grup; pujar-hi i fer carpetes, qui té el permís;
// canviar o eliminar una cosa, qui l'ha pujada i els admins (el gestor també).
// Una pujada són tres passos: reservar el lloc, pujar directe del navegador al magatzem i acabar.

type Answer<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const no = (error: string) => ({ ok: false as const, error });
const isAdmin = (a: BandAccess) => a.isManager || a.perms.admin;
const GONE = "Aquest fitxer ja no hi és";

async function access(bandId: string, perm?: "drive"): Promise<BandAccess | string> {
  try { return await requireBandAccess(bandId, perm); } catch (e) { return e instanceof Error ? e.message : "No autoritzat"; }
}
const ownFolder = async (bandId: string, id: string | null | undefined): Promise<string | null> =>
  id ? (await db().query("select id from drive_folders where id=$1 and band_id=$2", [id, bandId])).rows[0]?.id ?? null : null;

// Les pujades que es van quedar a mitges (pàgina tancada, sense connexió): s'esborren quan el permís ja no val.
async function sweep() {
  const { rows } = await db().query("delete from drive_files where not ready and created_at < now() - interval '2 hours' returning path");
  await deleteBlobs(rows.map((r) => r.path));
}

/** Primer pas: es mira el permís, el tipus, la mida i l'espai, i es reserva el lloc. */
export async function startUploadAction(input: { bandId: string; name: string; size: number; folderId: string | null; seconds?: number }): Promise<Answer<{ id: string; path: string; mime: string; pass: string }>> {
  const a = await access(input.bandId, "drive");
  if (typeof a === "string") return no(a);
  const name = String(input.name || "").trim().slice(-200), size = Number(input.size), problem = uploadProblem(name, size);
  if (problem) return no(problem);
  await sweep();
  const full = await spaceProblem(size); // el que hi ha de debò al magatzem
  if (full) return no(full);
  const { kind, mime } = typeOf(name)!, id = "dv" + randomUUID().replace(/-/g, ""), path = `drive/${id}/${plainName(name)}`;
  const folder = await ownFolder(input.bandId, input.folderId), seconds = Number(input.seconds);
  // I el que s'està pujant ara: d'un en un, perquè dues persones alhora no passin del límit.
  const client = await db().connect();
  let fits = false;
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(820082)");
    fits = Number((await client.query(`select ${ALL_BYTES} as n`)).rows[0].n) + size <= SPACE_LIMIT;
    if (fits) await client.query(
      `insert into drive_files (id, band_id, folder_id, kind, name, mime, size, seconds, path, uploaded_by, uploaded_name)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [id, input.bandId, folder, kind, name, mime, size, kind === "video" && seconds > 0 && seconds < 86400 ? seconds : null, path, a.profile.clerkUserId, a.memberName || a.profile.name]);
    await client.query("commit");
  } catch (e) { await client.query("rollback").catch(() => {}); throw e; } finally { client.release(); }
  if (!fits) return no(NO_SPACE);
  return { ok: true, id, path, mime, pass: await uploadPass(path, mime, size) };
}

/** Últim pas: el fitxer ja és al magatzem. Se'n mira la mida de debò, es desa la miniatura i ja es veu. */
export async function finishUploadAction(form: FormData): Promise<Answer> {
  const bandId = String(form.get("bandId") || ""), id = String(form.get("id") || ""), a = await access(bandId, "drive");
  if (typeof a === "string") return no(a);
  const row = (await db().query("select path, size from drive_files where id=$1 and band_id=$2 and uploaded_by=$3 and not ready and size > 0", [id, bandId, a.profile.clerkUserId])).rows[0];
  if (!row) return no(GONE);
  const size = await uploadedSize(row.path);
  if (size === null) return no("No s'ha acabat de pujar. Torna-ho a provar.");
  if (size > Number(row.size)) { await forget(id, row.path); return no("El fitxer no és el que s'havia triat"); }
  const thumb = await saveThumb(id, form.get("thumb"));
  const { rowCount } = await db().query("update drive_files set ready=true, size=$2, thumb_path=$3, thumb_size=$4 where id=$1 and not ready and size > 0", [id, size, thumb?.path ?? null, thumb?.size ?? 0]);
  if (!rowCount) { await deleteBlobs([row.path, ...(thumb ? [thumb.path] : [])]); return no(GONE); } // cancel·lada mentrestant
  return { ok: true };
}

// La miniatura la fa el navegador. Si no arriba o no és un JPEG petit, el fitxer surt sense.
async function saveThumb(id: string, thumb: FormDataEntryValue | null): Promise<{ path: string; size: number } | null> {
  if (!thumb || typeof thumb === "string" || !thumb.size || thumb.size > 300_000) return null;
  const data = Buffer.from(await thumb.arrayBuffer());
  if (data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) return null;
  const path = `drive/${id}/mini.jpg`;
  try { await uploadFileBlob(path, data, "image/jpeg"); } catch { return null; }
  return { path, size: data.length };
}

// Deixa la fitxa sense pes i fora de la vista; l'escombra de sota l'acaba de treure quan el permís
// ja ha caducat, per si el fitxer arribava just ara.
async function forget(id: string, path: string) {
  await db().query("update drive_files set size=0 where id=$1 and not ready", [id]);
  await deleteBlobs([path]);
}

export async function cancelUploadAction(bandId: string, id: string): Promise<Answer> {
  const a = await access(bandId);
  if (typeof a === "string") return no(a);
  const row = (await db().query("select path from drive_files where id=$1 and band_id=$2 and uploaded_by=$3 and not ready", [id, bandId, a.profile.clerkUserId])).rows[0];
  if (row) await forget(id, row.path);
  return { ok: true };
}

// ---- Fitxers i carpetes ----

/** El nom i la carpeta d'un fitxer. */
export async function editDriveFileAction(bandId: string, id: string, next: { name: string; folderId: string | null }): Promise<Answer> {
  const a = await access(bandId);
  if (typeof a === "string") return no(a);
  const row = (await db().query("select name, uploaded_by from drive_files where id=$1 and band_id=$2 and ready", [id, bandId])).rows[0];
  if (!row) return no(GONE);
  if (!isAdmin(a) && row.uploaded_by !== a.profile.clerkUserId) return no("Només ho pot canviar qui l'ha pujat o un admin");
  await db().query("update drive_files set name=$3, folder_id=$4 where id=$1 and band_id=$2", [id, bandId, renamed(row.name, String(next.name || "")), await ownFolder(bandId, next.folderId)]);
  appChanged();
  return { ok: true };
}

export async function deleteDriveFileAction(bandId: string, id: string): Promise<Answer> {
  const a = await access(bandId);
  if (typeof a === "string") return no(a);
  const { rows } = await db().query(
    "delete from drive_files where id=$1 and band_id=$2 and ready and ($3 or uploaded_by=$4) returning path, thumb_path", [id, bandId, isAdmin(a), a.profile.clerkUserId]);
  if (!rows[0]) return no("Només ho pot eliminar qui l'ha pujat o un admin");
  await deleteBlobs([rows[0].path, rows[0].thumb_path].filter(Boolean));
  appChanged();
  return { ok: true };
}

export async function saveDriveFolderAction(bandId: string, id: string | null, rawName: string): Promise<Answer<{ id: string }>> {
  const a = await access(bandId, id ? undefined : "drive");
  if (typeof a === "string") return no(a);
  const name = String(rawName || "").trim().replace(/\s+/g, " ").slice(0, 60);
  if (!name) return no("Posa-li un nom");
  if ((await db().query("select 1 from drive_folders where band_id=$1 and lower(name)=lower($2) and id is distinct from $3", [bandId, name, id])).rows[0]) return no("Ja hi ha una carpeta amb aquest nom");
  if (id) {
    const { rowCount } = await db().query("update drive_folders set name=$3 where id=$1 and band_id=$2 and ($4 or created_by=$5)", [id, bandId, name, isAdmin(a), a.profile.clerkUserId]);
    if (!rowCount) return no("Només la pot canviar qui l'ha fet o un admin");
    appChanged();
    return { ok: true, id };
  }
  const fresh = "df" + randomUUID().replace(/-/g, "");
  await db().query("insert into drive_folders (id, band_id, name, created_by) values ($1,$2,$3,$4)", [fresh, bandId, name, a.profile.clerkUserId]);
  return { ok: true, id: fresh };
}

/** Elimina la carpeta. El que hi ha a dins no s'esborra mai: queda solt a Documents. */
export async function deleteDriveFolderAction(bandId: string, id: string): Promise<Answer> {
  const a = await access(bandId);
  if (typeof a === "string") return no(a);
  const { rowCount } = await db().query("delete from drive_folders where id=$1 and band_id=$2 and ($3 or created_by=$4)", [id, bandId, isAdmin(a), a.profile.clerkUserId]);
  return rowCount ? { ok: true } : no("Només la pot eliminar qui l'ha fet o un admin");
}
