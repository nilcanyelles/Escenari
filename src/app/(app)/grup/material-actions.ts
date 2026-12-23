"use server";

import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/current-user";
import { requireBandAccess as requireBandPerm, requireConcertAccess } from "@/lib/band-access";
import { uploadFileBlob } from "@/lib/blob-storage";
import type { RiderContent, Song } from "@/lib/material-types";

// Autorització dual: el gestor del workspace del grup, o un artista del grup
// amb permís d'edició (band_editors) per a aquest tipus de material.
async function requireMaterialAccess(bandId: string, kind: "riders" | "setlists"): Promise<{ workspaceId: string; ownerId: string }> {
  const profile = await getProfile();
  if (!profile) throw new Error("Sessió no vàlida");
  const band = (await db().query("select workspace_id from bands where id=$1", [bandId])).rows[0];
  if (!band) throw new Error("Grup no trobat");
  if (profile.role === "manager" && profile.workspaceId === band.workspace_id) {
    return { workspaceId: band.workspace_id, ownerId: profile.clerkUserId };
  }
  const col = kind === "riders" ? "can_riders" : "can_setlists";
  const editor = (await db().query(
    `select 1 from band_editors where band_id=$1 and clerk_user_id=$2 and ${col}`,
    [bandId, profile.clerkUserId]
  )).rows[0];
  if (editor) return { workspaceId: band.workspace_id, ownerId: profile.clerkUserId };
  // O bé el permís per membre que el gestor posa a la targeta d'equip.
  try {
    await requireBandPerm(bandId, kind === "riders" ? "riders" : "setlists");
    return { workspaceId: band.workspace_id, ownerId: profile.clerkUserId };
  } catch {
    throw new Error("Sense permís d'edició");
  }
}

// Setlists personals (biblioteca del músic, sense grup): el propietari és
// l'únic amb accés — igual que requireSongAccess a songs-actions.ts.
async function requirePersonalSetlistAccess(setlistId?: string | null): Promise<{ ownerId: string }> {
  const profile = await getProfile();
  if (!profile) throw new Error("Sessió no vàlida");
  if (setlistId) {
    const row = (await db().query("select band_id, owner_clerk_user_id from setlists where id=$1", [setlistId])).rows[0];
    if (!row || row.band_id || row.owner_clerk_user_id !== profile.clerkUserId) throw new Error("Sense accés a aquesta setlist");
  }
  return { ownerId: profile.clerkUserId };
}

function revalidateMaterial(bandId: string | null) {
  revalidatePath("/grup");
  if (bandId) revalidatePath("/material/" + bandId);
  revalidatePath("/concerts");
  revalidatePath("/artista/biblioteca");
}

function newToken(prefix: string): string {
  return prefix + randomBytes(12).toString("base64url");
}

// ---------- Riders ----------

export async function saveRiderAction(input: { id: string | null; bandId: string; name: string; content: RiderContent }): Promise<{ id: string; publicToken: string }> {
  const { workspaceId } = await requireMaterialAccess(input.bandId, "riders");
  const pool = db();
  if (input.id) {
    const r = await pool.query(
      "update riders set name=$1, content=$2 where id=$3 and band_id=$4 returning public_token",
      [(input.name || "Rider").trim(), JSON.stringify(input.content), input.id, input.bandId]
    );
    revalidateMaterial(input.bandId);
    return { id: input.id, publicToken: r.rows[0]?.public_token || "" };
  }
  const id = "rd" + Date.now();
  const token = newToken("r");
  await pool.query(
    "insert into riders (id, workspace_id, band_id, name, content, public_token) values ($1,$2,$3,$4,$5,$6)",
    [id, workspaceId, input.bandId, (input.name || "Rider").trim(), JSON.stringify(input.content), token]
  );
  revalidateMaterial(input.bandId);
  return { id, publicToken: token };
}

export async function deleteRiderAction(bandId: string, riderId: string) {
  await requireMaterialAccess(bandId, "riders");
  await db().query("delete from riders where id=$1 and band_id=$2", [riderId, bandId]);
  revalidateMaterial(bandId);
}

// ---------- Setlists ----------

export async function saveSetlistAction(input: { id: string | null; bandId: string | null; name: string; songs: Song[] }): Promise<{ id: string }> {
  const pool = db();
  if (!input.bandId) {
    const { ownerId } = await requirePersonalSetlistAccess(input.id);
    if (input.id) {
      await pool.query(
        "update setlists set name=$1, songs=$2 where id=$3 and band_id is null and owner_clerk_user_id=$4",
        [(input.name || "Setlist").trim(), JSON.stringify(input.songs || []), input.id, ownerId]
      );
      revalidateMaterial(null);
      return { id: input.id };
    }
    const id = "sl" + Date.now();
    await pool.query(
      "insert into setlists (id, owner_clerk_user_id, name, songs, public_token) values ($1,$2,$3,$4,$5)",
      [id, ownerId, (input.name || "Setlist").trim(), JSON.stringify(input.songs || []), newToken("s")]
    );
    revalidateMaterial(null);
    return { id };
  }
  const { workspaceId } = await requireMaterialAccess(input.bandId, "setlists");
  if (input.id) {
    await pool.query(
      "update setlists set name=$1, songs=$2 where id=$3 and band_id=$4",
      [(input.name || "Setlist").trim(), JSON.stringify(input.songs || []), input.id, input.bandId]
    );
    revalidateMaterial(input.bandId);
    return { id: input.id };
  }
  const id = "sl" + Date.now();
  await pool.query(
    "insert into setlists (id, workspace_id, band_id, name, songs, public_token) values ($1,$2,$3,$4,$5,$6)",
    [id, workspaceId, input.bandId, (input.name || "Setlist").trim(), JSON.stringify(input.songs || []), newToken("s")]
  );
  revalidateMaterial(input.bandId);
  return { id };
}

// Foto de portada d'una setlist (mateix circuit que el logo/portada d'un
// grup: taula "files" + Vercel Blob, servida per /api/file/[id]).
export async function uploadSetlistCoverAction(formData: FormData): Promise<{ ok: boolean; url?: string; error?: string }> {
  const bandIdRaw = String(formData.get("bandId") || "");
  const bandId = bandIdRaw || null;
  const setlistId = String(formData.get("setlistId") || "");
  const file = formData.get("file") as File | null;
  if (!setlistId || !file) return { ok: false, error: "Falta el fitxer" };
  if (!file.type.startsWith("image/")) return { ok: false, error: "Ha de ser una imatge" };
  if (file.size > 8 * 1024 * 1024) return { ok: false, error: "Màxim 8 MB" };
  const buf = Buffer.from(await file.arrayBuffer());
  const id = "fl" + Date.now() + Math.floor(Math.random() * 1000);
  const blobUrl = await uploadFileBlob("files/" + id, buf, file.type);
  if (!bandId) {
    const { ownerId } = await requirePersonalSetlistAccess(setlistId);
    await db().query(
      "insert into files (id, band_id, song_id, name, mime, size, data, uploaded_by, blob_url) values ($1,null,null,$2,$3,$4,null,$5,$6)",
      [id, file.name || "cover", file.type, file.size, ownerId, blobUrl]
    );
    const url = `/api/file/${id}`;
    await db().query("update setlists set cover_url=$1 where id=$2 and band_id is null and owner_clerk_user_id=$3", [url, setlistId, ownerId]);
    revalidateMaterial(null);
    return { ok: true, url };
  }
  const { workspaceId } = await requireMaterialAccess(bandId, "setlists");
  await db().query(
    "insert into files (id, workspace_id, band_id, song_id, name, mime, size, data, uploaded_by, blob_url) values ($1,$2,$3,null,$4,$5,$6,null,'',$7)",
    [id, workspaceId, bandId, file.name || "cover", file.type, file.size, blobUrl]
  );
  const url = `/api/file/${id}`;
  await db().query("update setlists set cover_url=$1 where id=$2 and band_id=$3", [url, setlistId, bandId]);
  revalidateMaterial(bandId);
  return { ok: true, url };
}

export async function deleteSetlistAction(bandId: string | null, setlistId: string) {
  if (!bandId) {
    const { ownerId } = await requirePersonalSetlistAccess(setlistId);
    await db().query("delete from setlists where id=$1 and band_id is null and owner_clerk_user_id=$2", [setlistId, ownerId]);
    revalidateMaterial(null);
    return;
  }
  await requireMaterialAccess(bandId, "setlists");
  await db().query("delete from setlists where id=$1 and band_id=$2", [setlistId, bandId]);
  revalidateMaterial(bandId);
}

// ---------- Assignació a esdeveniments ----------
// Qualsevol esdeveniment (bolo, assaig, reunió…) pot portar un rider i una
// setlist; ho pot fer el gestor o un membre amb permís sobre aquell material
// — des de la fitxa de l'esdeveniment o des de la setlist mateixa.

export async function setConcertMaterialAction(concertId: string, field: "rider" | "setlist", materialId: string | null) {
  const concert = (await db().query("select band_id from concerts where id=$1", [concertId])).rows[0];
  if (!concert) throw new Error("Esdeveniment no trobat");
  const { workspaceId } = await requireMaterialAccess(concert.band_id, field === "rider" ? "riders" : "setlists");
  const col = field === "rider" ? "rider_id" : "setlist_id";
  await db().query(
    `update concerts set ${col}=$1 where id=$2 and workspace_id=$3`,
    [materialId || null, concertId, workspaceId]
  );
  revalidatePath(`/concerts/${concertId}`);
  revalidatePath(`/artista/concerts/${concertId}`);
  revalidatePath("/grup");
  revalidatePath("/artista/grup");
}

// Els riders d'un esdeveniment (se'n pot triar més d'un), en l'ordre triat.
// Només s'hi desen riders del mateix grup.
export async function setConcertRidersAction(concertId: string, riderIds: string[]) {
  const concert = (await db().query("select band_id from concerts where id=$1", [concertId])).rows[0];
  if (!concert) throw new Error("Esdeveniment no trobat");
  const { workspaceId } = await requireMaterialAccess(concert.band_id, "riders");
  const asked = [...new Set(riderIds.map(String))];
  const own = new Set((await db().query("select id from riders where band_id=$1 and id = any($2)", [concert.band_id, asked])).rows.map((r) => r.id));
  const ids = asked.filter((id) => own.has(id));
  await db().query(
    "update concerts set rider_ids=$1::jsonb, rider_id=$2 where id=$3 and workspace_id=$4",
    [JSON.stringify(ids), ids[0] || null, concertId, workspaceId]
  );
  revalidatePath(`/concerts/${concertId}`);
  revalidatePath(`/artista/concerts/${concertId}`);
  revalidatePath("/grup");
  revalidatePath("/artista/grup");
}

// ---------- Aprovació de riders per concert (només gestor) ----------

export async function sendRiderApprovalAction(input: { concertId: string; riderId: string; recipientName: string; recipientEmail: string }): Promise<{ id: string }> {
  const { workspaceId } = await requireConcertAccess(input.concertId, "admin");
  const id = newToken("ap");
  await db().query(
    `insert into rider_approvals (id, workspace_id, concert_id, rider_id, recipient_name, recipient_email)
     values ($1,$2,$3,$4,$5,$6)`,
    [id, workspaceId, input.concertId, input.riderId, (input.recipientName || "").trim(), (input.recipientEmail || "").trim()]
  );
  revalidatePath(`/concerts/${input.concertId}`);
  return { id };
}

// El gestor (o l'admin del grup) accepta la contraproposta: el contingut
// del contrarider passa a ser el contingut del rider i l'aprovació queda
// tancada com a aprovada.
export async function acceptCounterRiderAction(approvalId: string) {
  const pre = (await db().query("select concert_id from rider_approvals where id=$1", [approvalId])).rows[0];
  if (!pre) throw new Error("Contraproposta no trobada");
  const { workspaceId } = await requireConcertAccess(pre.concert_id, "admin");
  const ap = (await db().query(
    "select * from rider_approvals where id=$1 and workspace_id=$2", [approvalId, workspaceId]
  )).rows[0];
  if (!ap || !ap.counter_content) throw new Error("Contraproposta no trobada");
  await db().query("update riders set content=$1 where id=$2", [JSON.stringify(ap.counter_content), ap.rider_id]);
  await db().query("update rider_approvals set status='aprovat', approved_at=now() where id=$1", [approvalId]);
  revalidatePath(`/concerts/${ap.concert_id}`);
  revalidatePath("/grup");
}

export async function deleteRiderApprovalAction(approvalId: string) {
  const pre = (await db().query("select concert_id from rider_approvals where id=$1", [approvalId])).rows[0];
  if (!pre) return;
  const { workspaceId } = await requireConcertAccess(pre.concert_id, "admin");
  const ap = (await db().query("select concert_id from rider_approvals where id=$1 and workspace_id=$2", [approvalId, workspaceId])).rows[0];
  await db().query("delete from rider_approvals where id=$1 and workspace_id=$2", [approvalId, workspaceId]);
  if (ap) revalidatePath(`/concerts/${ap.concert_id}`);
}

// ---------- Permisos d'edició (només gestor) ----------

export async function setBandEditorAction(bandId: string, clerkUserId: string, flags: { canRiders: boolean; canSetlists: boolean }) {
  const profile = await getProfile();
  if (!profile || profile.role !== "manager" || !profile.workspaceId) throw new Error("Sessió de gestor no vàlida");
  const band = (await db().query("select workspace_id from bands where id=$1", [bandId])).rows[0];
  if (!band || band.workspace_id !== profile.workspaceId) throw new Error("Grup no trobat");
  if (!flags.canRiders && !flags.canSetlists) {
    await db().query("delete from band_editors where band_id=$1 and clerk_user_id=$2", [bandId, clerkUserId]);
  } else {
    await db().query(
      `insert into band_editors (band_id, clerk_user_id, can_riders, can_setlists) values ($1,$2,$3,$4)
       on conflict (band_id, clerk_user_id) do update set can_riders=$3, can_setlists=$4`,
      [bandId, clerkUserId, flags.canRiders, flags.canSetlists]
    );
  }
  revalidateMaterial(bandId);
}
