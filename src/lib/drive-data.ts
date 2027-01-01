import { db } from "./db";
import { SPACE_LIMIT } from "./blob-space";
import type { DriveData, DriveFile } from "./drive";

/** La taula encara no hi és (migració 0082): la pantalla surt igualment i afegir avisa «Ben aviat». */
export const noTable = (e: unknown) => (e as { code?: string })?.code === "42P01";

/** Bytes de tota l'app segons les fitxes, comptant el que s'està pujant ara. */
export const ALL_BYTES = `(select coalesce(sum(size::bigint), 0) from files) + (select coalesce(sum(size + thumb_size), 0) from drive_files)`;

// El que hi ha a «Documents» i l'espai ocupat, que surt de les fitxes de la base de dades (comptar
// el magatzem a cada visita gastaria operacions de Vercel). "who" és qui mira: pot tocar el que ha
// pujat i, si és admin, tot. Qui hi pot entrar ho decideix qui crida això.
export async function getDrive(bandId: string, who: { id: string; admin: boolean; canAdd: boolean }): Promise<DriveData> {
  const [own, drive] = await Promise.all([
    db().query(
      `select coalesce(sum(f.size::bigint) filter (where mine and f.mime like 'audio%'), 0) as audios,
              coalesce(sum(f.size::bigint) filter (where mine and f.mime not like 'audio%' and f.song_id is not null), 0) as scores,
              coalesce(sum(f.size::bigint) filter (where mine and f.mime not like 'audio%' and f.song_id is null), 0) as other,
              coalesce(sum(f.size::bigint), 0) as "all"
       from files f left join songs s on s.id = f.song_id
       cross join lateral (select coalesce(f.band_id, s.band_id) = $1 as mine) m`, [bandId]),
    Promise.all([
      db().query("select id, name, created_by from drive_folders where band_id=$1 order by lower(name), created_at", [bandId]),
      db().query(
        `select id, folder_id, kind, name, size, seconds, thumb_path is not null as thumb, uploaded_by, uploaded_name
         from drive_files where band_id=$1 and ready order by created_at desc, id`, [bandId]),
      db().query(
        `select coalesce(sum(size + thumb_size) filter (where band_id=$1 and kind='foto'), 0) as photos,
                coalesce(sum(size + thumb_size) filter (where band_id=$1 and kind='video'), 0) as videos,
                coalesce(sum(size + thumb_size) filter (where band_id=$1 and kind='document'), 0) as press,
                coalesce(sum(size + thumb_size), 0) as "all" from drive_files`, [bandId]),
    ]).catch((e) => { if (noTable(e)) return null; throw e; }),
  ]);
  const r = own.rows[0], usage = { audios: +r.audios, scores: +r.scores, other: +r.other, all: +r.all, limit: SPACE_LIMIT };
  if (!drive) return { files: [], folders: [], usage, ready: false, canAdd: who.canAdd };
  const [folders, files, sums] = drive.map((x) => x.rows), d = sums[0];
  return {
    ready: true, canAdd: who.canAdd,
    usage: { ...usage, photos: +d.photos, videos: +d.videos, press: +d.press, all: usage.all + +d.all },
    folders: folders.map((f) => ({ id: f.id, name: f.name, mine: who.admin || f.created_by === who.id })),
    files: files.map((f): DriveFile => ({
      id: f.id, kind: f.kind, name: f.name, size: +f.size, seconds: f.seconds || undefined, folderId: f.folder_id, by: f.uploaded_name,
      url: `/api/drive/${f.id}`, thumb: f.thumb ? `/api/drive/${f.id}?mini` : undefined, mine: who.admin || f.uploaded_by === who.id,
    })),
  };
}
