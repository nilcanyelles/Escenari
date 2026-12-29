import { permsIn } from "./perms";
import { normalize } from "./text";
import type { Person } from "./types";

// Un grup no es pot quedar mai sense ningú que l'administri. L'administren els
// gestors de la seva agència que el veuen i, del grup, els admins que tenen compte
// (un admin sense compte no hi podria entrar).

type Query = { query: (sql: string, params: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> };
export type AdminBand = { id: string; workspace_id: string; members: Person[] | null; crew: Person[] | null };

/** Si aquesta persona és l'única que administra el grup. */
export async function isLastAdmin(q: Query, band: AdminBand, name: string): Promise<boolean> {
  if (!permsIn(band, name).admin) return false;
  const links = (await q.query("select member_name from band_members where band_id=$1", [band.id])).rows.map((r) => String(r.member_name));
  const me = normalize(name);
  // Un admin sense compte no administra res: treure'l no canvia res.
  if (!links.some((n) => normalize(n) === me)) return false;
  if (links.some((n) => normalize(n) !== me && permsIn(band, n).admin)) return false;
  const agency = await q.query(
    `select 1 from profiles where workspace_id=$1 and role='manager'
       and (agency_owner or view_all_groups is not false or coalesce(assigned_band_ids, '[]'::jsonb) ? $2) limit 1`,
    [band.workspace_id, band.id]
  );
  return !agency.rows.length;
}
export const LAST_ADMIN = "És l'únic admin del grup: abans, fes admin algú altre que ja tingui compte.";
