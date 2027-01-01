"use server";

import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { requireBandAccess as requirePerm } from "@/lib/band-access";
import { getProfile } from "@/lib/current-user";
import { tracksPerSongCap } from "@/lib/billing";
import { NO_SPACE, SPACE_LIMIT } from "@/lib/blob-space";
import { deleteBlobs, deleteFileBlob, firstBytes, spaceProblem, uploadFileBlob, uploadPass, uploadedBlob } from "@/lib/blob-storage";
import { audioProblem, isSound, mp3Bytes, ONLY_MP3 } from "@/lib/audio-file";
import { ALL_BYTES } from "@/lib/drive-data";
import { blobsOfSong, dropUnused } from "@/lib/file-cleanup";

const MAX_FILE_BYTES = 100 * 1024 * 1024; // 100 MB per fitxer
const MAX_TRACKS_PER_SONG = 10;
const MAX_TRACKS_PER_BAND = 150;

// Comprova els límits de pistes d'àudio (no compta partitures/imatges/etc.,
// només fitxers d'àudio lligats a una cançó) abans de deixar pujar-ne una
// de nova. Retorna un missatge d'error si s'ha arribat al límit.
export async function checkTrackLimits(bandId: string | null, songId: string | null): Promise<string | null> {
  if (songId) {
    const [{ rows }, owner] = await Promise.all([
      db().query("select count(*)::int as n from files where song_id=$1 and mime like 'audio%'", [songId]),
      bandId ? Promise.resolve(null) : db().query("select owner_clerk_user_id from songs where id=$1", [songId]).then((r) => r.rows[0]?.owner_clerk_user_id || null),
    ]);
    // El màxim per cançó depèn del pla (2 al gratuït, 10 als de pagament).
    const perSong = Math.min(MAX_TRACKS_PER_SONG, await tracksPerSongCap(bandId, owner));
    if (rows[0].n >= perSong) {
      return perSong < MAX_TRACKS_PER_SONG
        ? `El pla gratuït permet ${perSong} pistes d'àudio per cançó. Passa al pla Grup per pujar-ne fins a ${MAX_TRACKS_PER_SONG}.`
        : `Aquesta cançó ja té el màxim de ${MAX_TRACKS_PER_SONG} pistes d'àudio. Elimina'n alguna abans d'afegir-ne una de nova.`;
    }
  }
  if (!bandId) return null; // les cançons pròpies només tenen el límit per cançó
  const { rows } = await db().query(
    "select count(*)::int as n from files where band_id=$1 and song_id is not null and mime like 'audio%'", [bandId]
  );
  if (rows[0].n >= MAX_TRACKS_PER_BAND) {
    return `El grup ja té el màxim de ${MAX_TRACKS_PER_BAND} pistes d'àudio en total. Elimina'n algunes abans de continuar.`;
  }
  return null;
}

// Repertori i fitxers: el gestor del workspace o un membre del grup amb el
// permís "Cançons" actiu (per defecte el tenen).
async function requireBandAccess(bandId: string): Promise<{ workspaceId: string; who: string }> {
  const access = await requirePerm(bandId, "songs");
  return { workspaceId: access.workspaceId, who: access.profile.name };
}

// Igual, però també per a les cançons pròpies d'un músic (sense grup): allà
// només hi pot tocar el seu propietari.
async function requireSongAccess(bandId: string | null, songId?: string | null): Promise<{ workspaceId: string | null; who: string; ownerId: string }> {
  if (bandId) {
    const access = await requirePerm(bandId, "songs");
    return { workspaceId: access.workspaceId, who: access.profile.name, ownerId: access.profile.clerkUserId };
  }
  const profile = await getProfile();
  if (!profile) throw new Error("Sessió no vàlida");
  if (songId) {
    const row = (await db().query("select band_id, owner_clerk_user_id from songs where id=$1", [songId])).rows[0];
    if (!row || row.band_id || row.owner_clerk_user_id !== profile.clerkUserId) throw new Error("Sense accés a aquesta cançó");
  }
  return { workspaceId: null, who: profile.name, ownerId: profile.clerkUserId };
}

function revalidateSongs(bandId: string | null) {
  revalidatePath("/grup");
  if (bandId) revalidatePath("/material/" + bandId);
  revalidatePath("/artista/biblioteca");
}

export type SaveSongInput = {
  id: string | null;
  bandId: string | null; // null = cançó pròpia del músic
  title: string;
  artist: string;
  tempo: number;
  songKey: string;
  duration: string;
  notes: string;
  lyrics: string;
  coverUrl?: string;
  instruments?: string[];
  tags?: string[];
  // Fitxers de la cançó (per id) que canvien de nom d'instrument, com quan
  // «Clarinet» passa a dir-se «Clarinet 1».
  fileInstruments?: Record<string, string>;
};

export async function saveSongAction(input: SaveSongInput): Promise<{ id: string }> {
  const bandId = input.bandId || null;
  const { workspaceId, ownerId } = await requireSongAccess(bandId, input.id);
  const pool = db();
  const values = [
    (input.title || "Sense títol").trim(), input.artist || "", input.tempo || 0, input.songKey || "",
    input.duration || "", input.notes || "", input.lyrics || "", input.coverUrl || "",
    JSON.stringify(input.instruments || []), JSON.stringify((input.tags || []).map((t) => t.trim()).filter(Boolean)),
  ];
  if (input.id) {
    await pool.query(
      `update songs set title=$1, artist=$2, tempo=$3, song_key=$4, duration=$5, notes=$6, lyrics=$7, cover_url=$8, instruments=$9, tags=$10
       where id=$11 and ($12::text is null or band_id=$12::text)`,
      [...values, input.id, bandId]
    );
    const renamed = Object.entries(input.fileInstruments || {}).filter(([, name]) => typeof name === "string" && name.trim());
    if (renamed.length) {
      await pool.query(
        `update files f set instrument=v.name from unnest($1::text[], $2::text[]) as v(id, name), songs s
         where f.id=v.id and f.song_id=s.id and s.id=$3 and ($4::text is null or s.band_id=$4::text)`,
        [renamed.map(([id]) => id), renamed.map(([, name]) => name.trim()), input.id, bandId]
      );
    }
    revalidateSongs(bandId);
    return { id: input.id };
  }
  const id = "sg" + Date.now() + Math.floor(Math.random() * 1000);
  // Les cançons noves de grup van al final del repertori (les de biblioteca
  // personal no tenen ordre manual: sempre a 0, ordenades per títol).
  const nextOrder = bandId
    ? (await pool.query("select coalesce(max(sort_order),-1)+1 as next from songs where band_id=$1", [bandId])).rows[0].next
    : 0;
  await pool.query(
    `insert into songs (id, workspace_id, band_id, owner_clerk_user_id, title, artist, tempo, song_key, duration, notes, lyrics, cover_url, instruments, tags, sort_order)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [id, workspaceId, bandId, bandId ? null : ownerId, ...values, nextOrder]
  );
  revalidateSongs(bandId);
  return { id };
}

// Reordenar el repertori (arrossegar i deixar anar): l'ordre nou és la
// llista completa d'ids del grup, ja en l'ordre desitjat.
export async function reorderSongsAction(bandId: string, orderedIds: string[]): Promise<void> {
  await requireBandAccess(bandId);
  const pool = db();
  await Promise.all(orderedIds.map((id, i) =>
    pool.query("update songs set sort_order=$1 where id=$2 and band_id=$3", [i, id, bandId])
  ));
  revalidateSongs(bandId);
}

// ---------- Autocompletat amb APIs obertes ----------
// iTunes Search (caràtula, artista, durada) + Deezer (BPM) + LRCLIB (lletra).
// Totes gratuïtes i sense clau. Per als acords no hi ha cap API oberta legal
// (Acords Catalans / Ultimate Guitar no en tenen): la lletra arriba neta i
// els acords s'hi afegeixen a mà amb [claudàtors].
export type SongLookupResult = {
  found: boolean;
  artist?: string;
  title?: string;
  duration?: string;
  coverUrl?: string;
  bpm?: number;
  lyrics?: string;
};

export async function lookupSongAction(bandId: string | null, title: string, artist: string): Promise<SongLookupResult> {
  await requireSongAccess(bandId || null);
  const q = `${title} ${artist}`.trim();
  if (!q) return { found: false };
  const out: SongLookupResult = { found: false };

  // iTunes: metadades + caràtula gran.
  try {
    const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=1&country=ES`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const t = data.results?.[0];
      if (t) {
        out.found = true;
        out.artist = t.artistName;
        out.title = t.trackName;
        out.coverUrl = (t.artworkUrl100 || "").replace("100x100", "600x600");
        if (t.trackTimeMillis) {
          const secs = Math.round(t.trackTimeMillis / 1000);
          out.duration = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
        }
      }
    }
  } catch { /* segueix amb la resta */ }

  // Deezer: BPM (i caràtula de reserva).
  try {
    const res = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=1`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const t = data.data?.[0];
      if (t) {
        out.found = true;
        out.artist = out.artist || t.artist?.name;
        out.title = out.title || t.title;
        out.coverUrl = out.coverUrl || t.album?.cover_big || "";
        if (t.id) {
          const det = await fetch(`https://api.deezer.com/track/${t.id}`, { cache: "no-store" });
          if (det.ok) {
            const td = await det.json();
            if (td.bpm && td.bpm > 0) out.bpm = Math.round(td.bpm);
          }
        }
      }
    }
  } catch { /* segueix */ }

  // LRCLIB: lletra completa (sense acords).
  try {
    const params = new URLSearchParams({ track_name: out.title || title });
    if (out.artist || artist) params.set("artist_name", out.artist || artist);
    const res = await fetch(`https://lrclib.net/api/search?${params}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const hit = Array.isArray(data) ? data.find((d: { plainLyrics?: string }) => d.plainLyrics) : null;
      if (hit?.plainLyrics) {
        out.found = true;
        out.lyrics = hit.plainLyrics;
      }
    }
  } catch { /* res */ }

  return out;
}

export async function deleteSongAction(bandId: string | null, songId: string) {
  const b = bandId || null;
  await requireSongAccess(b, songId);
  const blobs = await blobsOfSong(songId);
  await db().query("delete from songs where id=$1 and ($2::text is null or band_id=$2::text)", [songId, b]);
  await dropUnused(blobs);
  revalidateSongs(b);
}

// Importació ràpida: una cançó per línia — "Títol; Artista; Durada; To; Tempo".
export async function importSongsAction(bandId: string, raw: string): Promise<{ imported: number }> {
  const { workspaceId } = await requireBandAccess(bandId);
  const pool = db();
  let imported = 0;
  for (const line of (raw || "").split("\n")) {
    const parts = line.split(/[;,\t]/).map((p) => p.trim());
    const title = parts[0];
    if (!title) continue;
    const id = "sg" + Date.now() + Math.floor(Math.random() * 100000) + imported;
    await pool.query(
      `insert into songs (id, workspace_id, band_id, title, artist, duration, song_key, tempo)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, workspaceId, bandId, title, parts[1] || "", parts[2] || "", parts[3] || "", parseInt(parts[4], 10) || 0]
    );
    imported++;
  }
  revalidateSongs(bandId);
  return { imported };
}

// ---- Àudios i partitures: directe del navegador al magatzem ----
// Com a «Documents»: es reserva el lloc, el fitxer hi va sense passar pel nostre servidor (Vercel
// només hi deixa passar 4,5 MB) i s'acaba. Mentre es puja, la fitxa és «pendent»: no té grup ni
// cançó, o sigui que no surt enlloc, però la mida ja compta per al límit.
type Sent = { ok: true } | { ok: false; error: string };
const bad = (error: string) => ({ ok: false as const, error });
const PENDING = "pendent:", pathOf = (id: string) => "files/" + id;

/** Qui hi puja, si pot, i si la cançó és de debò d'aquest grup. */
async function songAccess(bandId: string | null, songId: string): Promise<Awaited<ReturnType<typeof requireSongAccess>> | string> {
  if (!songId) return "Falta la cançó";
  try {
    const a = await requireSongAccess(bandId, songId);
    if (bandId && !(await db().query("select 1 from songs where id=$1 and band_id=$2", [songId, bandId])).rows[0]) return "Aquesta cançó ja no hi és";
    return a;
  } catch (e) { return e instanceof Error ? e.message : "No autoritzat"; }
}

// Les que es van quedar a mitges: el permís per pujar ja no val, o sigui que no n'hi pot arribar cap més.
async function sweepPending() {
  const { rows } = await db().query("delete from files where mime like $1 and created_at < now() - interval '2 hours' returning id", [PENDING + "%"]);
  await deleteBlobs(rows.map((r) => pathOf(r.id)));
}
// Sense pes; l'escombra de dalt la treu quan el permís caduca, per si el fitxer arribava just ara.
async function dropPending(id: string) {
  await db().query("update files set size=0 where id=$1 and mime like $2", [id, PENDING + "%"]);
  await deleteBlobs([pathOf(id)]);
}

export async function startSongFileAction(input: { bandId: string | null; songId: string; name: string; type: string; size: number; instrument: string }): Promise<{ ok: true; id: string; path: string; mime: string; pass: string } | { ok: false; error: string }> {
  const bandId = input.bandId || null, a = await songAccess(bandId, input.songId);
  if (typeof a === "string") return bad(a);
  const name = String(input.name || "fitxer").slice(-200), type = String(input.type || ""), size = Number(input.size), sound = isSound({ name, type });
  if (!Number.isInteger(size) || size <= 0) return bad("El fitxer és buit");
  if (size > MAX_FILE_BYTES) return bad("Màxim 100 MB per fitxer");
  const mime = sound ? "audio/mpeg" : /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : "application/octet-stream";
  const problem = audioProblem({ name, type }) || (sound && (await checkTrackLimits(bandId, input.songId)));
  if (problem) return bad(problem);
  await sweepPending();
  const full = await spaceProblem(size); // el que hi ha de debò al magatzem
  if (full) return bad(full);
  const id = "fl" + randomUUID().replace(/-/g, "");
  // I el que s'està pujant ara, aquí i a «Documents»: d'un en un, perquè dues persones alhora no passin del límit.
  const client = await db().connect();
  let fits = false;
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(820082)");
    fits = Number((await client.query(`select ${ALL_BYTES} as n`)).rows[0].n) + size <= SPACE_LIMIT;
    if (fits) await client.query(
      "insert into files (id, workspace_id, band_id, song_id, name, mime, size, data, uploaded_by, instrument) values ($1,null,null,null,$2,$3,$4,null,$5,$6)",
      [id, name, PENDING + mime, size, a.ownerId, String(input.instrument || "")]);
    await client.query("commit");
  } catch (e) { await client.query("rollback").catch(() => {}); throw e; } finally { client.release(); }
  if (!fits) return bad(NO_SPACE);
  return { ok: true, id, path: pathOf(id), mime, pass: await uploadPass(pathOf(id), mime, size) };
}

/** El fitxer ja és al magatzem: se'n mira la mida i, si és un àudio, que sigui un MP3 de debò. */
export async function finishSongFileAction(input: { bandId: string | null; songId: string; id: string }): Promise<Sent> {
  const bandId = input.bandId || null, id = String(input.id), a = await songAccess(bandId, input.songId);
  if (typeof a === "string") return bad(a);
  const row = (await db().query("select mime, size from files where id=$1 and uploaded_by=$2 and mime like $3 and size > 0", [id, a.ownerId, PENDING + "%"])).rows[0];
  if (!row) return bad("No s'ha pogut pujar el fitxer");
  const mime = String(row.mime).slice(PENDING.length), sound = mime === "audio/mpeg", blob = await uploadedBlob(pathOf(id));
  if (!blob) return bad("No s'ha acabat de pujar. Torna-ho a provar.");
  const problem = blob.size > row.size ? "El fitxer no és el que s'havia triat"
    : sound ? (!mp3Bytes(await firstBytes(pathOf(id), 4)) ? ONLY_MP3 : await checkTrackLimits(bandId, input.songId)) : "";
  if (problem) { await dropPending(id); return bad(problem); }
  const { rowCount } = await db().query(
    "update files set workspace_id=$2, band_id=$3, song_id=$4, mime=$5, size=$6, uploaded_by=$7, blob_url=$8, created_at=now() where id=$1 and mime like $9 and size > 0",
    [id, a.workspaceId, bandId, input.songId, mime, blob.size, a.who, blob.url, PENDING + "%"]);
  if (!rowCount) return bad("No s'ha pogut pujar el fitxer");
  revalidateSongs(bandId);
  return { ok: true };
}

/** S'ha tallat: allibera el lloc reservat. */
export async function cancelSongFileAction(id: string): Promise<void> {
  const profile = await getProfile();
  if (!profile) return;
  if ((await db().query("select 1 from files where id=$1 and uploaded_by=$2 and mime like $3", [String(id), profile.clerkUserId, PENDING + "%"])).rows[0]) await dropPending(String(id));
}

// La portada d'una cançó: puja la foto i en torna l'adreça. Queda posada quan es desa la cançó.
export async function uploadSongCoverAction(formData: FormData): Promise<{ ok: boolean; url?: string; error?: string }> {
  const bandId = String(formData.get("bandId") || "") || null;
  const songId = String(formData.get("songId") || "");
  const file = formData.get("file") as File | null;
  if (!songId || !file) return { ok: false, error: "Falta el fitxer" };
  if (!file.type.startsWith("image/")) return { ok: false, error: "Ha de ser una imatge" };
  if (file.size > 8 * 1024 * 1024) return { ok: false, error: "Màxim 8 MB" };
  const { workspaceId, ownerId } = await requireSongAccess(bandId, songId);
  const full = await spaceProblem(file.size);
  if (full) return { ok: false, error: full };
  const id = "fl" + Date.now() + Math.floor(Math.random() * 1000);
  const blobUrl = await uploadFileBlob("files/" + id, Buffer.from(await file.arrayBuffer()), file.type);
  // Sense song_id: si en tingués, sortiria entre les partitures.
  await db().query(
    `insert into files (id, workspace_id, band_id, song_id, name, mime, size, data, uploaded_by, instrument, blob_url)
     values ($1,$2,$3,null,$4,$5,$6,null,$7,'',$8)`,
    [id, workspaceId, bandId, file.name || "portada", file.type, file.size, ownerId, blobUrl]
  );
  return { ok: true, url: `/api/file/${id}` };
}

export async function deleteFileAction(bandId: string | null, fileId: string) {
  const b = bandId || null;
  let row: { blob_url?: string } | undefined;
  if (b) {
    await requireBandAccess(b);
    row = (await db().query("select blob_url from files where id=$1 and band_id=$2", [fileId, b])).rows[0];
    await db().query("delete from files where id=$1 and band_id=$2", [fileId, b]);
  } else {
    // Fitxer d'una cançó pròpia: només el seu propietari.
    const { ownerId } = await requireSongAccess(null);
    row = (await db().query(
      "select f.blob_url from files f join songs s on s.id = f.song_id where f.id=$1 and s.band_id is null and s.owner_clerk_user_id=$2",
      [fileId, ownerId]
    )).rows[0];
    if (!row) throw new Error("Sense accés a aquest fitxer");
    await db().query("delete from files where id=$1", [fileId]);
  }
  if (row?.blob_url) await deleteFileBlob(row.blob_url).catch(() => { /* orfe al blob, no bloquegem l'esborrat */ });
  revalidateSongs(b);
}

export type BandAudioUsage = {
  totalTracks: number;
  maxTracks: number;
  maxPerSong: number;
  songs: { songId: string; title: string; totalSize: number; tracks: { id: string; name: string; size: number }[] }[];
};

// Resum de totes les pistes d'àudio del grup, per al panell de "gestiona
// l'espai" que apareix quan es toca algun dels límits.
export async function getBandAudioUsageAction(bandId: string): Promise<BandAudioUsage> {
  await requireBandAccess(bandId);
  const { rows } = await db().query(
    `select s.id as song_id, s.title, f.id as file_id, f.name, f.size
     from files f join songs s on s.id = f.song_id
     where f.band_id=$1 and f.mime like 'audio%'
     order by lower(s.title), f.created_at`,
    [bandId]
  );
  const bySong = new Map<string, BandAudioUsage["songs"][number]>();
  let totalTracks = 0;
  rows.forEach((r) => {
    let entry = bySong.get(r.song_id);
    if (!entry) { entry = { songId: r.song_id, title: r.title, totalSize: 0, tracks: [] }; bySong.set(r.song_id, entry); }
    entry.tracks.push({ id: r.file_id, name: r.name, size: r.size });
    entry.totalSize += r.size || 0;
    totalTracks++;
  });
  return {
    totalTracks,
    maxTracks: MAX_TRACKS_PER_BAND,
    maxPerSong: MAX_TRACKS_PER_SONG,
    songs: Array.from(bySong.values()).sort((a, b) => b.tracks.length - a.tracks.length),
  };
}

// Buida totes les pistes d'àudio d'una cançó d'un cop (però no les
// partitures/documents que hi hagi).
export async function deleteSongAudioTracksAction(bandId: string, songId: string): Promise<{ deleted: number }> {
  await requireBandAccess(bandId);
  const { rows } = await db().query(
    "select id, blob_url from files where band_id=$1 and song_id=$2 and mime like 'audio%'", [bandId, songId]
  );
  if (rows.length === 0) return { deleted: 0 };
  await db().query(
    "delete from files where band_id=$1 and song_id=$2 and mime like 'audio%'", [bandId, songId]
  );
  await Promise.all(rows.map((r) => r.blob_url ? deleteFileBlob(r.blob_url).catch(() => {}) : Promise.resolve()));
  revalidateSongs(bandId);
  return { deleted: rows.length };
}
