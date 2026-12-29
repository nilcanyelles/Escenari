import { normalize } from "./text";
import type { BackupPerson, Person, Vehicle } from "./types";

// Canviar el nom d'algú sense perdre res. A cada grup, la gent s'identifica pel nom:
// l'assistència, els suplents, la convocatòria, les places de la formació, el
// repartiment i els viatges el porten escrit. Aquí es mou tot alhora, dins d'una
// transacció: o canvia pertot o no canvia enlloc.

export type Query = (sql: string, args?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Json = Record<string, unknown>;

export class RenameError extends Error {}

const same = (a: unknown, b: string) => typeof a === "string" && normalize(a.trim()) === normalize(b.trim());

// Una persona amb dues respostes diferents (la seva i una de desada amb el nom nou, que
// pot ser d'algú que ja no hi és): no es tria per ningú, s'atura.
function moveKey(map: Json | null, from: string, to: string): Json | null {
  const mine = Object.keys(map || {}).filter((k) => same(k, from));
  if (!map || !mine.length || (mine.length === 1 && mine[0] === to)) return map;
  const value = map[mine.includes(from) ? from : mine[0]];
  const taken = Object.keys(map).find((k) => same(k, to) && !same(k, from));
  if (taken && JSON.stringify(map[taken]) !== JSON.stringify(value)) throw new RenameError(`En aquest grup ja hi ha respostes desades amb el nom «${to}». Tria'n un altre.`);
  const out: Json = {};
  Object.entries(map).forEach(([k, v]) => { if (!mine.includes(k) && k !== taken) out[k] = v; });
  out[to] = value;
  return out;
}
const moveValues = (map: Json | null, from: string, to: string) => map && Object.fromEntries(Object.entries(map).map(([k, v]) => [k, same(v, from) ? to : v]));
const moveList = (list: string[] | null, from: string, to: string) => list && [...new Set(list.map((n) => (same(n, from) ? to : n)))];
// Els seients van per posició: aquí no se'n pot treure cap de repetit.
const moveSeats = (list: string[] | undefined, from: string, to: string) => list?.map((n) => (same(n, from) ? to : n));

type Transport = { driver?: string; external?: boolean; seating?: string[]; stops?: { people?: string[] }[]; proposedBy?: string };
const moveTransport = (x: Transport, from: string, to: string): Transport => ({
  ...x,
  ...(!x.external && same(x.driver, from) ? { driver: to } : {}),
  ...(x.seating ? { seating: moveSeats(x.seating, from, to) } : {}),
  ...(x.stops ? { stops: x.stops.map((s) => (s.people ? { ...s, people: moveList(s.people, from, to)! } : s)) } : {}),
  ...(same(x.proposedBy, from) ? { proposedBy: to } : {}),
});

// Les columnes d'un esdeveniment que van per nom.
const KEYS = ["attendance", "substitutes", "substitute_confirmed", "no_substitute", "convocatoria_excluded", "person_roles", "payouts"];

async function writeRows(q: Query, table: "concerts" | "trips", columns: string[], rows: Json[]) {
  if (!rows.length) return;
  await q(
    `update ${table} t set ${columns.map((c) => `${c}=x.${c}`).join(", ")}
     from jsonb_to_recordset($1::jsonb) as x(id text, ${columns.map((c) => `${c} jsonb`).join(", ")}) where t.id = x.id`,
    [JSON.stringify(rows)]
  );
}

export async function renameInBand(q: Query, bandId: string, from: string, to: string): Promise<void> {
  if (from === to) return;
  const band = (await q("select members, crew, backups, vehicles, default_payout_split from bands where id=$1 for update", [bandId])).rows[0];
  if (!band) return;
  const people: Person[] = [...(band.members || []), ...(band.crew || [])];
  if (!same(from, to) && people.some((p) => same(p.name, to))) throw new RenameError(`Ja hi ha algú que es diu «${to}» en un dels grups. Afegeix-hi un cognom.`);
  const rename = <T extends { name: string }>(list: T[] | null) => (list || []).map((p) => (same(p.name, from) ? { ...p, name: to } : p));
  await q("update bands set members=$1, crew=$2, backups=$3, vehicles=$4, default_payout_split=$5 where id=$6", [
    JSON.stringify(rename<Person>(band.members)), JSON.stringify(rename<Person>(band.crew)), JSON.stringify(rename<BackupPerson>(band.backups)),
    JSON.stringify((band.vehicles || []).map((v: Vehicle) => (same(v.owner, from) ? { ...v, owner: to } : v))),
    JSON.stringify(moveKey(band.default_payout_split || {}, from, to)), bandId,
  ]);

  const columns = [...KEYS, "formation_assignments", "invited"];
  const changed = (before: Json, after: Json) => columns.some((c) => JSON.stringify(before[c]) !== JSON.stringify(after[c]));
  const concerts = (await q(`select id, ${columns.join(", ")} from concerts where band_id=$1 for update`, [bandId])).rows;
  await writeRows(q, "concerts", columns, concerts.map((c): Json => {
    const next: Json = { id: c.id };
    KEYS.forEach((k) => { next[k] = moveKey(c[k], from, to); });
    next.substitutes = moveValues(next.substitutes as Json, from, to);
    next.formation_assignments = moveValues(c.formation_assignments, from, to);
    next.invited = moveList(c.invited, from, to);
    return next;
  }).filter((next, i) => changed(concerts[i], next)));

  const trips = (await q("select id, transports, assignments from trips where band_id=$1 for update", [bandId])).rows;
  await writeRows(q, "trips", ["transports", "assignments"], trips.map((t): Json => ({
    id: t.id, transports: (t.transports || []).map((x: Transport) => moveTransport(x, from, to)), assignments: moveKey(t.assignments || {}, from, to),
  })).filter((n, i) => JSON.stringify([n.transports, n.assignments]) !== JSON.stringify([trips[i].transports, trips[i].assignments])));

  // Les taules amb el nom en una columna. Les despeses i les reclamacions, només les del grup.
  const each = async (table: string, column: string, where: string) => {
    const rows = (await q(`select distinct ${column} as name from ${table} where ${where}`, [bandId])).rows.filter((r) => same(r.name, from) && r.name !== to);
    for (const r of rows) await q(`update ${table} set ${column}=$2 where ${where} and ${column}=$3`, [bandId, to, r.name]);
  };
  await each("band_members", "member_name", "band_id=$1");
  await each("backup_requests", "member_name", "band_id=$1");
  await each("invitations", "name", "band_id=$1 and status='pendent'");
  await each("transactions", "member", "concert_id in (select id from concerts where band_id=$1)");
  if ((await q("select to_regclass('expense_claims') is not null as ok")).rows[0]?.ok) await each("expense_claims", "member", "concert_id in (select id from concerts where band_id=$1)");
}

// La fitxa de la persona a l'agència (foto, bio, enllaç) i el seu contacte. Si el nom nou ja
// és d'una altra fitxa: si és buida, s'intercanvien els noms (cap enllaç no es perd); si no, s'atura.
export async function renameProfile(q: Query, id: string, workspaceId: string, to: string): Promise<void> {
  const from: string | undefined = (await q("select person_name from person_profiles where id=$1 for update", [id])).rows[0]?.person_name;
  if (!from || from === to) return;
  const name = (value: string, of: string) => q("update person_profiles set person_name=$1 where id=$2", [value, of]);
  const other = (await q("select * from person_profiles where workspace_id=$1 and lower(person_name)=lower($2) and id<>$3 for update", [workspaceId, to, id])).rows[0];
  if (other) {
    const blank = !other.clerk_user_id && !other.photo_file_id && !other.bio && !other.ig_handle && !other.phone && !other.whatsapp && !(other.instruments || []).length;
    if (!blank) throw new RenameError(`A l'agència ja hi ha un altre perfil amb el nom «${to}». Afegeix-hi un cognom.`);
    await name(`${other.id} (canvi de nom)`, other.id);
  }
  await name(to, id);
  if (other) await name(from, other.id);
  // El contacte (amb les seves notes) el segueix, si ningú més de l'agència no es diu com abans.
  await q(
    `update contacts set name=$3 where workspace_id=$1 and lower(name)=lower($2)
       and not exists (select 1 from contacts where workspace_id=$1 and lower(name)=lower($3) and lower(name)<>lower($2))
       and not exists (select 1 from bands b, jsonb_array_elements(coalesce(b.members, '[]'::jsonb) || coalesce(b.crew, '[]'::jsonb)) p where b.workspace_id=$1 and lower(p->>'name')=lower($2) and lower($2)<>lower($3))`,
    [workspaceId, from, to]
  );
}

// Tot el canvi alhora. Un RenameError es pot ensenyar tal com és; qualsevol altre error, no.
export async function inTransaction(connect: () => Promise<{ query: Query; release: () => void }>, work: (q: Query) => Promise<void>): Promise<{ ok: boolean; error?: string }> {
  const client = await connect(), q: Query = (sql, args) => client.query(sql, args);
  try {
    await q("begin");
    await work(q);
    await q("commit");
    return { ok: true };
  } catch (err) {
    await q("rollback").catch(() => {});
    if (err instanceof RenameError) return { ok: false, error: err.message };
    throw err;
  } finally { client.release(); }
}
