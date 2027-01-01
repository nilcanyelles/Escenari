import { deleteBlobs } from "./blob-storage";
import { db } from "./db";
import { noTable } from "./drive-data";

// En eliminar una cançó, un rider o un grup marxen les fitxes dels seus fitxers, però el que ocupa
// lloc és al magatzem i també se n'ha d'anar. Primer s'apunta què hi ha, després s'elimina la cosa i,
// al final, s'esborra del magatzem només el que ja no fa servir cap fitxa.

/** Els fitxers d'una cançó. */
export const blobsOfSong = async (songId: string): Promise<string[]> =>
  (await db().query("select blob_url from files where song_id=$1 and blob_url is not null", [songId])).rows.map((r) => r.blob_url);

/** Tots els d'un grup: cançons, riders, portades, bitllets… i els de «Documents». */
export async function blobsOfBand(bandId: string): Promise<{ files: string[]; drive: string[] }> {
  const [files, drive] = await Promise.all([
    db().query("select f.blob_url from files f left join songs s on s.id=f.song_id where (f.band_id=$1 or s.band_id=$1) and f.blob_url is not null", [bandId]),
    db().query("select path, thumb_path from drive_files where band_id=$1", [bandId]).catch((e) => { if (noTable(e)) return { rows: [] }; throw e; }),
  ]);
  return { files: files.rows.map((r) => r.blob_url), drive: drive.rows.flatMap((r) => [r.path, r.thumb_path]).filter(Boolean) };
}

/** Esborra del magatzem els que ja no surten a cap fitxa. */
export async function dropUnused(urls: string[]): Promise<void> {
  if (!urls.length) return;
  const used = new Set((await db().query("select blob_url from files where blob_url = any($1::text[])", [urls])).rows.map((r) => r.blob_url));
  await deleteBlobs(urls.filter((u) => !used.has(u)));
}

/** Els PDF i els annexos d'un rider que s'acaba d'eliminar, si cap altre rider ni bolo no els fa servir. */
export async function dropRiderFiles(bandId: string, content: unknown): Promise<void> {
  const ids = [...new Set([...JSON.stringify(content ?? {}).matchAll(/\/api\/file\/([\w-]+)/g)].map((m) => m[1]))];
  if (!ids.length) return;
  const { rows } = await db().query(
    `delete from files f where f.id = any($2::text[]) and f.band_id=$1 and f.song_id is null
       and not exists (select 1 from riders r where r.content::text like '%/api/file/' || f.id || '"%')
       and not exists (select 1 from concerts c where c.band_id=$1 and to_jsonb(c)::text like '%' || f.id || '%')
       and not exists (select 1 from bands b where b.logo like '%' || f.id or b.cover_url like '%' || f.id)
     returning f.blob_url`, [bandId, ids]);
  await dropUnused(rows.map((r) => r.blob_url).filter(Boolean));
}
