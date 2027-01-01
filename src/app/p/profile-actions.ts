"use server";

import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/current-user";
import { contactsWorkspace, permsByBand, requireBandAccess } from "@/lib/band-access";
import { bandsOf, getOrCreatePersonProfile, joinKnown, splitKnown } from "@/lib/person-profile";
import { personCard, type PersonCardData } from "@/lib/person-card";
import { inTransaction, renameInBand, renameProfile } from "@/lib/rename-person";
import { instrumentsFor } from "@/lib/tags";
import type { Person } from "@/lib/types";
import { normalize } from "@/lib/text";
import { spaceProblem, uploadFileBlob } from "@/lib/blob-storage";
import { slugifyUsername, isValidUsername } from "@/lib/username";

// Canvia el nom d'usuari (@...) del propi compte — des de "El teu perfil" o
// des de la pantalla d'actualització que es mostra a qui encara no en té
// (vegeu /escull-usuari). Sempre el del compte que fa la crida, mai el
// d'algú altre.
export async function updateUsernameAction(username: string): Promise<{ ok: boolean; error?: string }> {
  const me = await getProfile();
  if (!me) return { ok: false, error: "Sessió no vàlida" };
  const normalized = slugifyUsername(username);
  if (!isValidUsername(normalized)) return { ok: false, error: "Nom d'usuari no vàlid." };
  const pool = db();
  const taken = (await pool.query(
    "select 1 from profiles where lower(username)=lower($1) and clerk_user_id<>$2",
    [normalized, me.clerkUserId]
  )).rows[0];
  if (taken) return { ok: false, error: "Aquest nom d'usuari ja no està disponible." };
  await pool.query("update profiles set username=$1, updated_at=now() where clerk_user_id=$2", [normalized, me.clerkUserId]);
  revalidatePath("/artista/perfil");
  revalidatePath("/perfil");
  revalidatePath("/escull-usuari");
  return { ok: true };
}

// Qui pot editar un perfil: el músic vinculat (tot el seu) o el gestor del
// workspace (nom, instruments i foto quan el músic no té compte).
async function accessFor(token: string): Promise<{ row: Record<string, unknown>; isOwner: boolean; isManager: boolean }> {
  const me = await getProfile();
  const row = (await db().query("select * from person_profiles where id=$1", [token])).rows[0];
  if (!row) throw new Error("Perfil no trobat");
  const isOwner = !!me && !!row.clerk_user_id && me.clerkUserId === row.clerk_user_id;
  const isManager = !!me && me.role === "manager" && me.workspaceId === row.workspace_id;
  if (!isOwner && !isManager) throw new Error("Sense permís");
  return { row, isOwner, isManager };
}

// Obre (o crea) el perfil d'algú de l'equip d'un grup: músics, crew o suplents. Ho pot fer
// qualsevol del grup, i sempre és el perfil de l'agència d'aquell grup.
export async function openPersonProfileAction(bandId: string, personName: string): Promise<{ token: string }> {
  const { workspaceId } = await requireBandAccess(bandId);
  const pool = db(), is = (name: string) => normalize(name) === normalize(personName);
  const band = (await pool.query("select members, crew, backups from bands where id=$1", [bandId])).rows[0];
  const person = [...(band?.members || []), ...(band?.crew || []), ...(band?.backups || [])].find((p: { name: string }) => is(p.name));
  if (!person) throw new Error("Aquesta persona no és del grup");
  const link = (await pool.query("select clerk_user_id, member_name from band_members where band_id=$1", [bandId])).rows.find((r) => is(r.member_name));
  const linked = link && (await pool.query("select id from person_profiles where workspace_id=$1 and clerk_user_id=$2 order by created_at limit 1", [workspaceId, link.clerk_user_id])).rows[0];
  return { token: linked?.id || await getOrCreatePersonProfile(workspaceId, person.name) };
}

/** La fitxa d'algú, oberta des d'un grup: pel nom que hi té o, si ja se sap, pel seu codi. */
export async function openPersonCardAction(bandId: string, who: { name: string } | { token: string }): Promise<PersonCardData> {
  const { profile } = await requireBandAccess(bandId);
  const token = "token" in who ? who.token : (await openPersonProfileAction(bandId, who.name)).token;
  const card = await personCard(token, profile, bandId);
  if (!card) throw new Error("Aquest perfil ja no existeix");
  return card;
}

/** La fitxa d'algú dels Contactes: els del grup «bandId» o, sense, els de tota l'agència. Cal tenir-hi el permís. */
export async function openContactCardAction(who: { name: string } | { token: string }, bandId?: string): Promise<PersonCardData> {
  const profile = bandId ? (await requireBandAccess(bandId, "contacts")).profile : await getProfile();
  if (!profile) throw new Error("Sessió no vàlida");
  const pool = db();
  const workspaceId = bandId ? (await pool.query("select workspace_id from bands where id=$1", [bandId])).rows[0].workspace_id as string : contactsWorkspace(profile, await permsByBand(profile.clerkUserId));
  if (!workspaceId) throw new Error("No tens permís per veure els contactes");
  let token = "token" in who ? who.token : "";
  if ("name" in who) {
    const is = (name: string) => normalize(name) === normalize(who.name);
    const bands = (await pool.query("select id, members, crew from bands where workspace_id=$1 order by id", [workspaceId])).rows;
    const person = bands.flatMap((b): Person[] => [...(b.members || []), ...(b.crew || [])]).find((p) => is(p.name));
    if (!person) throw new Error("Aquesta persona ja no és a cap grup");
    const link = (await pool.query("select clerk_user_id, member_name from band_members where band_id = any($1) order by joined_at", [bands.map((b) => b.id)])).rows.find((r) => is(r.member_name));
    const linked = link && (await pool.query("select id from person_profiles where workspace_id=$1 and clerk_user_id=$2 order by created_at limit 1", [workspaceId, link.clerk_user_id])).rows[0];
    token = linked?.id || await getOrCreatePersonProfile(workspaceId, person.name);
  }
  const card = await personCard(token, profile, bandId);
  if (!card) throw new Error("Aquest perfil ja no existeix");
  // El telèfon i el correu que ja veu a la llista, si la fitxa no en porta.
  const known = (await pool.query("select c.phone, c.email from contacts c join person_profiles p on p.workspace_id = c.workspace_id and lower(p.person_name) = lower(c.name) where p.id=$1 and c.workspace_id=$2", [token, workspaceId])).rows[0];
  return { ...card, phone: card.phone || known?.phone || "", email: card.email || known?.email || "" };
}

/** Una fitxa oberta des del cercador, en tornar a carregar la pàgina: com a l'enllaç /p/…, cadascú hi rep el que li toca. */
export async function openCardAction(token: string): Promise<PersonCardData> {
  const card = await personCard(token, await getProfile());
  if (!card) throw new Error("Aquest perfil ja no existeix");
  return card;
}

/** La fitxa de qui s'ha apuntat a una cerca de suplent: la que té a Escenari o, si no en té cap, una de nova. */
export async function openApplicantCardAction(requestId: string, clerkUserId: string): Promise<PersonCardData> {
  const pool = db();
  const row = (await pool.query(
    "select r.band_id, p.name from backup_requests r join backup_applications a on a.request_id = r.id join profiles p on p.clerk_user_id = a.clerk_user_id where r.id=$1 and a.clerk_user_id=$2",
    [requestId, clerkUserId])).rows[0];
  if (!row) throw new Error("Aquesta persona ja no hi és apuntada");
  const { profile, workspaceId } = await requireBandAccess(row.band_id, "admin");
  const own = (await pool.query("select id from person_profiles where clerk_user_id=$1 order by (workspace_id=$2) desc, photo_file_id nulls last, created_at limit 1", [clerkUserId, workspaceId])).rows[0];
  const card = await personCard(own?.id || await getOrCreatePersonProfile(workspaceId, row.name), profile, row.band_id);
  if (!card) throw new Error("Aquest perfil ja no existeix");
  return card;
}

// Canvia els instruments que la persona toca EN AQUEST GRUP en concret
// (bands.members[].instruments), sense tocar la seva llista personal
// d'instruments (profiles.instruments, "tots els que toca") — vegeu el
// desplegable d'edició d'un grup a "Qui ve"/el perfil.
export async function updateBandInstrumentsAction(token: string, bandId: string, instruments: string[]): Promise<{ ok: boolean; error?: string }> {
  const { row, isOwner } = await accessFor(token);
  const pool = db();
  const band = (await pool.query("select workspace_id, members from bands where id=$1", [bandId])).rows[0];
  // Al teu perfil també hi ha els grups d'altres agències: allà, només on tens el compte vinculat.
  const link = row.clerk_user_id && (await pool.query("select member_name from band_members where band_id=$1 and clerk_user_id=$2", [bandId, row.clerk_user_id])).rows[0];
  if (!band || (band.workspace_id !== row.workspace_id && !(isOwner && link))) return { ok: false, error: "Grup no trobat" };
  const nameKey = normalize(link ? link.member_name : String(row.person_name));
  const clean = instruments.map((i) => i.trim()).filter(Boolean);
  let changed = false;
  const members = (band.members || []).map((m: { name: string; role: string; instruments?: string[] }) => {
    if (normalize(m.name) !== nameKey) return m;
    changed = true;
    return { ...m, instruments: clean, role: clean.join(", ") || m.role };
  });
  if (!changed) return { ok: false, error: "No ets músic d'aquest grup" };
  await pool.query("update bands set members=$1 where id=$2", [JSON.stringify(members), bandId]);
  revalidatePath("/p/" + token);
  revalidatePath("/artista/perfil");
  revalidatePath("/perfil");
  return { ok: true };
}

// Què fa algú de crew EN AQUEST GRUP: només qui el porta.
export async function updateBandCrewAction(token: string, bandId: string, role: string): Promise<{ ok: boolean; error?: string }> {
  const { row, isManager } = await accessFor(token);
  const access = await requireBandAccess(bandId);
  if (!isManager || !access.isManager || access.workspaceId !== row.workspace_id) return { ok: false, error: "Només ho pot canviar qui porta el grup" };
  const pool = db();
  const link = row.clerk_user_id && (await pool.query("select member_name from band_members where band_id=$1 and clerk_user_id=$2", [bandId, row.clerk_user_id])).rows[0];
  const is = (m: Person) => normalize(m.name) === normalize(link ? link.member_name : String(row.person_name));
  const crew: Person[] = (await pool.query("select crew from bands where id=$1", [bandId])).rows[0].crew || [];
  if (!crew.some(is)) return { ok: false, error: "No és de l'equip tècnic d'aquest grup" };
  await pool.query("update bands set crew=$1 where id=$2", [JSON.stringify(crew.map((m) => (is(m) ? { ...m, role: role.trim() } : m))), bandId]);
  revalidatePath("/p/" + token);
  return { ok: true };
}

// Bio, IG i visibilitat de grups i cançons: només el músic vinculat (o el
// gestor si no hi ha músic vinculat).
export async function updateProfileInfoAction(token: string, patch: { bio?: string; igHandle?: string; hiddenBands?: string[]; hiddenSongs?: string[] }) {
  const { row, isOwner, isManager } = await accessFor(token);
  if (!isOwner && !(isManager && !row.clerk_user_id)) throw new Error("Només el músic pot editar això");
  let hidden = patch.hiddenBands;
  if (hidden && isOwner) {
    // Els grups d'una altra agència s'amaguen a la fitxa que hi tens allà, que és la que veuen.
    const { rows } = await db().query(
      "select b.id, b.workspace_id, m.member_name from band_members m join bands b on b.id = m.band_id where m.clerk_user_id=$1 and b.workspace_id<>$2",
      [row.clerk_user_id, row.workspace_id]);
    for (const ws of new Set(rows.map((r) => r.workspace_id as string))) {
      const there = rows.filter((r) => r.workspace_id === ws), off = there.filter((r) => hidden!.includes(r.id)).map((r) => r.id as string);
      const find = async () => (await db().query("select id, hidden_bands from person_profiles where workspace_id=$1 and clerk_user_id=$2", [ws, row.clerk_user_id])).rows;
      let mine = await find();
      if (!mine.length && off.length) {
        await db().query("update person_profiles set clerk_user_id=$1 where id=$2 and clerk_user_id is null", [row.clerk_user_id, await getOrCreatePersonProfile(ws, there[0].member_name)]);
        mine = await find();
        if (!mine.length) throw new Error("No s'ha pogut amagar el grup");
      }
      for (const r of mine) {
        const keep = ((r.hidden_bands || []) as string[]).filter((id) => !there.some((x) => x.id === id));
        await db().query("update person_profiles set hidden_bands=$1 where id=$2", [JSON.stringify([...keep, ...off]), r.id]);
      }
    }
    hidden = hidden.filter((id) => !rows.some((r) => r.id === id));
  }
  await db().query(
    `update person_profiles set
       bio = coalesce($1, bio),
       ig_handle = coalesce($2, ig_handle),
       hidden_bands = coalesce($3, hidden_bands),
       hidden_songs = coalesce($4, hidden_songs)
     where id=$5`,
    [patch.bio ?? null, patch.igHandle?.replace(/^@/, "") ?? null,
      hidden ? JSON.stringify(hidden) : null,
      patch.hiddenSongs ? JSON.stringify(patch.hiddenSongs) : null, token]
  );
  revalidatePath(`/p/${token}`);
}

// Foto de perfil (pujada pel músic o pel gestor).
export async function uploadProfilePhotoAction(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  const token = String(formData.get("token") || "");
  const file = formData.get("file") as File | null;
  if (!token || !file) return { ok: false, error: "Falta el fitxer" };
  const { row } = await accessFor(token);
  if (file.size > 8 * 1024 * 1024) return { ok: false, error: "Màxim 8 MB" };
  if (!file.type.startsWith("image/")) return { ok: false, error: "Ha de ser una imatge" };
  const full = await spaceProblem(file.size);
  if (full) return { ok: false, error: full };
  const buf = Buffer.from(await file.arrayBuffer());
  const id = "fl" + Date.now() + Math.floor(Math.random() * 1000);
  const blobUrl = await uploadFileBlob("files/" + id, buf, file.type);
  await db().query(
    "insert into files (id, workspace_id, band_id, song_id, name, mime, size, data, uploaded_by, blob_url) values ($1,$2,null,null,$3,$4,$5,null,$6,$7)",
    [id, row.workspace_id, file.name || "foto", file.type, file.size, String(row.person_name), blobUrl]
  );
  await db().query("update person_profiles set photo_file_id=$1 where id=$2", [id, token]);
  revalidatePath(`/p/${token}`);
  return { ok: true };
}

// Nom, instruments i contacte: el mateix músic o, si no té compte, el gestor.
//
// El nom es canvia als grups on la persona hi és pel compte (de totes les agències) o,
// sense compte, als d'aquesta agència on surt amb el mateix nom; i amb el nom hi va tot
// el que en penja (vegeu rename-person). El contacte, només als grups d'aquesta agència.
// Els instruments només es toquen si s'han canviat: «instrumentsWas» és el que hi havia
// en obrir l'edició, i als grups hi arriba la diferència, no la llista sencera.
export async function updatePersonAction(token: string, input: { name: string; instruments: string[]; instrumentsWas: string[]; crew?: string[]; phone?: string; email?: string }): Promise<{ ok: boolean; error?: string }> {
  const { row, isOwner } = await accessFor(token);
  if (row.clerk_user_id && !isOwner) return { ok: false, error: "Aquest músic gestiona el seu propi perfil" };
  const workspaceId = row.workspace_id as string, account = row.clerk_user_id as string | null;
  const newName = (input.name || "").trim() || String(row.person_name);

  const key = (i: string) => i.trim().toLowerCase(), now = input.instruments.map((i) => i.trim()).filter(Boolean);
  const gone = input.instrumentsWas.filter((i) => !now.some((x) => key(x) === key(i))).map(key), added = now.filter((i) => !input.instrumentsWas.some((x) => key(x) === key(i)));

  const res = await inTransaction(() => db().connect(), async (q) => {
    // Qui porta l'agència surt sol a l'equip dels seus grups, sense vincle: també hi és pel compte.
    const manages = !!account && (await q("select 1 from profiles where clerk_user_id=$1 and role='manager' and workspace_id=$2", [account, workspaceId])).rows.length > 0;
    const bands = (await q("select * from bands where workspace_id=$1 or id in (select band_id from band_members where clerk_user_id=$2) order by id for update", [workspaceId, account])).rows;
    const links = (await q("select band_id, clerk_user_id, member_name from band_members where band_id = any($1)", [bands.map((b) => b.id)])).rows;
    const mine = bandsOf({ name: String(row.person_name), clerkUserId: account }, bands, links)
      .filter(({ band }) => !account || manages || links.some((l) => l.band_id === band.id && l.clerk_user_id === account));
    const here = mine.filter(({ band }) => band.workspace_id === workspaceId), playsIn = here.filter(({ band, name }) => (band.members || []).some((m: Person) => normalize(m.name) === normalize(name)));

    for (const { band, name } of here) {
      const is = (m: Person) => normalize(m.name) === normalize(name);
      const contact = (m: Person): Person => ({ ...m, ...(input.phone !== undefined ? { phone: input.phone } : {}), ...(input.email !== undefined ? { email: input.email } : {}) });
      const members = (band.members || []).map((m: Person) => {
        if (!is(m)) return m;
        if (!gone.length && !added.length) return contact(m);
        const had = instrumentsFor(m), kept = had.filter((i) => !gone.includes(key(i)));
        // El que s'afegeix va al grup si només n'hi ha un, o si s'hi ha quedat sense res.
        const next = playsIn.length === 1 ? [...kept, ...added.filter((i) => !kept.some((x) => key(x) === key(i)))] : kept.length ? kept : added.length ? added : had;
        return contact({ ...m, instruments: next, role: next.join(", ") || m.role });
      });
      await q("update bands set members=$1, crew=$2 where id=$3", [JSON.stringify(members), JSON.stringify((band.crew || []).map((m: Person) => (is(m) ? contact(m) : m))), band.id]);
    }
    // Sense compte, també els grups d'aquesta agència on només és suplent de confiança.
    const spare = account ? [] : bands.filter((b) => b.workspace_id === workspaceId && !here.some((x) => x.band.id === b.id) && (b.backups || []).some((m: Person) => normalize(m.name) === normalize(String(row.person_name))));
    for (const b of spare) {
      const backups = b.backups.map((m: Person) => {
        if (normalize(m.name) !== normalize(String(row.person_name))) return m;
        const kept = (m.instruments || []).filter((i) => !gone.includes(key(i)));
        return { ...m, instruments: [...kept, ...added.filter((i) => !kept.some((x) => key(x) === key(i)))], ...(input.phone !== undefined ? { phone: input.phone } : {}), ...(input.email !== undefined ? { email: input.email } : {}) };
      });
      await q("update bands set backups=$1 where id=$2", [JSON.stringify(backups), b.id]);
      await renameInBand(q, b.id, String(row.person_name), newName);
    }
    const known = splitKnown(row.instruments as string[]), crew = input.crew?.map((x) => x.trim()).filter(Boolean) ?? known.crew;
    if (gone.length || added.length || crew.join("\n") !== known.crew.join("\n"))
      await q("update person_profiles set instruments=$1 where id=$2", [JSON.stringify(joinKnown(gone.length || added.length ? now : known.instruments, crew)), token]);

    for (const { band, name } of mine) await renameInBand(q, band.id, name, newName);
    const profiles = account ? (await q("select id, workspace_id from person_profiles where clerk_user_id=$1", [account])).rows : [{ id: token, workspace_id: workspaceId }];
    for (const p of profiles) await renameProfile(q, p.id, p.workspace_id, newName);
    // El nom del compte: el fan servir la barra lateral i el perfil sense grup.
    if (account) await q("update profiles set name=$1 where clerk_user_id=$2", [newName, account]);
    // A Contactes, el telèfon i el correu nous, si no n'hi havia o hi havia els d'abans.
    const before = here.flatMap(({ band, name }) => [...(band.members || []), ...(band.crew || [])].filter((m: Person) => normalize(m.name) === normalize(name)));
    for (const k of ["phone", "email"] as const) {
      if (input[k] !== undefined) await q(`update contacts set ${k}=$1 where workspace_id=$2 and lower(name)=lower($3) and (${k}='' or ${k} = any($4))`, [input[k], workspaceId, newName, before.map((m) => m[k] || "")]);
    }
  });
  if (!res.ok) return res;

  revalidatePath(`/p/${token}`);
  revalidatePath("/grup");
  revalidatePath("/artista");
  return { ok: true };
}
