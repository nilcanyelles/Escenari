import { db } from "./db";
import { normalize } from "./text";

/** La gent dels grups d'una agència que té un compte d'Escenari vinculat, pel nom. Les seves dades només les canvia ella. */
export async function linkedNames(workspaceId: string): Promise<Set<string>> {
  const { rows } = await db().query(
    `select m.member_name as name, b.members, b.crew from band_members m join bands b on b.id=m.band_id where b.workspace_id=$1
     union all
     select p.person_name, b.members, b.crew from person_profiles p join bands b on b.workspace_id=p.workspace_id where p.workspace_id=$1 and p.clerk_user_id is not null`, [workspaceId]);
  // Qui ja no és a l'equip es torna a poder editar: la seva fitxa del grup ja no hi és.
  return new Set(rows.filter((r) => [...(r.members || []), ...(r.crew || [])].some((x: { name?: string }) => normalize(x.name || "") === normalize(r.name))).map((r) => normalize(r.name)));
}
