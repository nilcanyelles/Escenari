import { db } from "./db";
import { SPACE_LIMIT } from "./blob-space";
import type { DriveData } from "./drive";

// El que hi ha a «Documents». Encara no s'hi pot pujar res: només se'n sap l'espai ocupat, que surt
// de les fitxes de la base de dades (comptar el magatzem a cada visita gastaria operacions de Vercel).
export async function getDrive(bandId: string): Promise<DriveData> {
  const { rows } = await db().query(
    `select coalesce(sum(f.size::bigint) filter (where mine and f.mime like 'audio%'), 0) as audios,
            coalesce(sum(f.size::bigint) filter (where mine and f.mime not like 'audio%' and f.song_id is not null), 0) as scores,
            coalesce(sum(f.size::bigint) filter (where mine and f.mime not like 'audio%' and f.song_id is null), 0) as other,
            coalesce(sum(f.size::bigint), 0) as "all"
     from files f left join songs s on s.id = f.song_id
     cross join lateral (select coalesce(f.band_id, s.band_id) = $1 as mine) m`,
    [bandId]
  );
  const r = rows[0];
  return { files: [], folders: [], usage: { audios: +r.audios, scores: +r.scores, other: +r.other, all: +r.all, limit: SPACE_LIMIT } };
}
