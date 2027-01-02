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
type Who = { id: string; admin: boolean; canAdd: boolean };
export const getDrive = async (bandId: string, who: Who): Promise<DriveData> => (await getDrives([bandId], who))[bandId];

/** El de diversos grups, tot de cop (els de l'agència). La fila sense grup de cada suma és la de tota l'app. */
export async function getDrives(bandIds: string[], who: Who): Promise<Record<string, DriveData>> {
  const [own, drive] = await Promise.all([
    db().query(
      `select band, grouping(band) = 1 as total,
              coalesce(sum(size) filter (where mime like 'audio%'), 0) as audios,
              coalesce(sum(size) filter (where mime not like 'audio%' and song_id is not null), 0) as scores,
              coalesce(sum(size) filter (where mime not like 'audio%' and song_id is null), 0) as other,
              coalesce(sum(size), 0) as "all"
       from (select coalesce(f.band_id, s.band_id) as band, f.size::bigint as size, f.mime, f.song_id from files f left join songs s on s.id = f.song_id) x
       group by grouping sets ((band), ()) having grouping(band) = 1 or band = any($1)`, [bandIds]),
    Promise.all([
      db().query("select id, band_id, name, created_by from drive_folders where band_id = any($1) order by lower(name), created_at", [bandIds]),
      db().query(
        `select id, band_id, folder_id, kind, name, size, seconds, thumb_path is not null as thumb, uploaded_by, uploaded_name
         from drive_files where band_id = any($1) and ready order by created_at desc, id`, [bandIds]),
      db().query(
        `select band_id as band, grouping(band_id) = 1 as total,
                coalesce(sum(size + thumb_size) filter (where kind='foto'), 0) as photos,
                coalesce(sum(size + thumb_size) filter (where kind='video'), 0) as videos,
                coalesce(sum(size + thumb_size) filter (where kind='document'), 0) as press,
                coalesce(sum(size + thumb_size), 0) as "all"
         from drive_files group by grouping sets ((band_id), ()) having grouping(band_id) = 1 or band_id = any($1)`, [bandIds]),
    ]).catch((e) => { if (noTable(e)) return null; throw e; }),
  ]);
  type Row = Record<string, string | undefined>;
  const all = (rows: Row[]) => +(rows.find((x) => x.total)?.all || 0), of = (rows: Row[], id: string) => { const r = rows.find((x) => !x.total && x.band === id) || {}; return (k: string) => +(r[k] || 0); };
  const used = all(own.rows) + (drive ? all(drive[2].rows) : 0);
  return Object.fromEntries(bandIds.map((bandId): [string, DriveData] => {
    const n = of(own.rows, bandId), usage = { audios: n("audios"), scores: n("scores"), other: n("other"), all: used, limit: SPACE_LIMIT };
    if (!drive) return [bandId, { files: [], folders: [], usage, ready: false, canAdd: who.canAdd }];
    const d = of(drive[2].rows, bandId);
    return [bandId, {
      ready: true, canAdd: who.canAdd,
      usage: { ...usage, photos: d("photos"), videos: d("videos"), press: d("press") },
      folders: drive[0].rows.filter((f) => f.band_id === bandId).map((f) => ({ id: f.id, name: f.name, mine: who.admin || f.created_by === who.id })),
      files: drive[1].rows.filter((f) => f.band_id === bandId).map((f): DriveFile => ({
        id: f.id, kind: f.kind, name: f.name, size: +f.size, seconds: f.seconds || undefined, folderId: f.folder_id, by: f.uploaded_name,
        url: `/api/drive/${f.id}`, thumb: f.thumb ? `/api/drive/${f.id}?mini` : undefined, mine: who.admin || f.uploaded_by === who.id,
      })),
    }];
  }));
}
