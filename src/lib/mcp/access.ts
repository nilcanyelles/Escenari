import "server-only";
import { db } from "../db";
import { getProfile, type Profile } from "../current-user";
import { ALL_PERMS, memberPerms } from "../perms";
import { normalize } from "../text";
import { bandRoster } from "../roster";
import { getUnavailabilityTitlesOnDate } from "../unavailability";
import { normalizeContact, type BackupPerson, type Concert, type MemberPerms, type Person } from "../types";
import { slotOf, ToolMessage } from "./core";
import { shownHour } from "../event-hour";
import { asCurrency, type Currency } from "../format";
import { currencyOf, isHidden } from "../route-sheet";

// Què pot veure i fer l'usuari del connector, amb les mateixes regles que
// l'app: el gestor del workspace ho veu tot dels grups que té visibles
// (lib/current-user visibleBandIds), un membre només els esdeveniments on
// està convocat (lib/artist-data getArtistConcertsFull) tret que tingui
// "Veure tots els esdeveniments", i cada canvi el torna a comprovar l'acció
// de l'app que el desa (requireBandAccess / requireConcertAccess).

export type GroupAccess = {
  id: string;
  name: string;
  city: string;
  workspaceId: string;
  access: "manager" | "member";
  // El seu nom dins el grup ("" si hi entra només com a gestor).
  memberName: string;
  perms: MemberPerms;
  rate: number;
  currency: Currency; // la dels bolos nous
  members: Person[];
  crew: Person[];
  backups: BackupPerson[];
};

// Què permet cada acció de l'app (vegeu els requireBandAccess de cada una).
export const can = {
  // saveConcertAction amb bandId: "admin" per crear. Canviar els detalls, a l'app,
  // també ho pot fer qui té «events» (sense el caixet); des d'aquí, només els admins.
  createGig: (g: GroupAccess) => g.perms.admin,
  editGig: (g: GroupAccess) => g.perms.admin,
  // createEventAction, setConcertStatusAction, deleteConcertAction: "events".
  editEvents: (g: GroupAccess) => g.perms.events,
  // Canviar el caixet, el cobrat o els ingressos (requireConcertAccess(…, "admin")).
  money: (g: GroupAccess) => g.perms.admin,
  // Veure'ls, i apuntar despeses d'un bolo: «Dades econòmiques».
  seeMoney: (g: GroupAccess) => g.perms.finances,
  contacts: (g: GroupAccess) => g.perms.admin || g.perms.contacts,
};

export async function requireProfile(): Promise<Profile> {
  const p = await getProfile();
  if (!p) {
    throw new ToolMessage("This account has not finished signing up on Escenari. Open Escenari in a browser once to finish, then try again.");
  }
  return p;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function findPerson(members: any, crew: any, name: string): Person | null {
  const n = normalize(name);
  return ((members || []) as Person[]).find((p) => normalize(p.name) === n)
    || ((crew || []) as Person[]).find((p) => normalize(p.name) === n)
    || null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toGroup(r: any, access: GroupAccess["access"], memberName: string, perms: MemberPerms): GroupAccess {
  return {
    id: r.id,
    name: r.name,
    city: r.city || "",
    workspaceId: r.workspace_id,
    access,
    memberName,
    perms,
    rate: Number(r.rate) || 0,
    currency: asCurrency(r.default_route_sheet?.currency),
    members: r.members || [],
    crew: r.crew || [],
    backups: r.backups || [],
  };
}

// Els grups de l'usuari: els del seu workspace de gestor (els que té
// visibles) i aquells on és membre o crew. Si és totes dues coses, mana
// l'accés de gestor (com a requireBandAccess).
export async function myGroups(profile: Profile): Promise<GroupAccess[]> {
  const pool = db();
  const out = new Map<string, GroupAccess>();
  if (profile.role === "manager" && profile.workspaceId) {
    const { rows } = await pool.query("select * from bands where workspace_id=$1 order by name", [profile.workspaceId]);
    for (const r of rows) {
      if (!profile.viewAllGroups && !profile.assignedBandIds.includes(r.id)) continue;
      out.set(r.id, toGroup(r, "manager", "", { ...ALL_PERMS }));
    }
  }
  const { rows: links } = await pool.query(
    `select bm.member_name, b.* from band_members bm join bands b on b.id = bm.band_id
     where bm.clerk_user_id = $1 order by b.name`,
    [profile.clerkUserId],
  );
  for (const r of links) {
    const existing = out.get(r.id);
    if (existing) {
      existing.memberName = r.member_name;
      continue;
    }
    out.set(r.id, toGroup(r, "member", r.member_name, memberPerms(findPerson(r.members, r.crew, r.member_name))));
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function groupFor(profile: Profile, groupId: string): Promise<GroupAccess> {
  const g = (await myGroups(profile)).find((x) => x.id === groupId);
  if (!g) throw new ToolMessage(`No group with id "${groupId}" on this Escenari account. Call list_groups to see the groups.`);
  return g;
}

// ── Esdeveniments ───────────────────────────────────────────────────────────

export type EventKind = "bolo" | "assaig" | "reunio" | "altre" | "premsa";

export type EventRow = {
  id: string;
  workspaceId: string;
  bandId: string;
  bandName: string;
  kind: EventKind;
  date: string;
  time: string;
  exactTime: string;
  title: string; // festa_entitat: l'organitzador del bolo, o el títol d'un assaig / reunió
  venue: string;
  city: string;
  address: string;
  status: Concert["status"];
  paid: boolean;
  amount: number;
  tags: string[];
  attendance: Record<string, string>;
  substitutes: Record<string, string>;
  substituteConfirmed: Record<string, boolean>;
  noSubstitute: Record<string, boolean>;
  convocatoriaExcluded: Record<string, boolean>;
  invited: string[];
  formationId: string | null;
  formationAssignments: Record<string, string>;
  contact: Concert["contact"];
  canAnnounce: "yes" | "no" | "";
  announceAfter: string;
  ticketType: "gratuit" | "pagament" | "";
  routeSheet: unknown;
};

function toDateStr(d: Date | string): string {
  if (typeof d === "string") return d.slice(0, 10);
  // Com a lib/data.ts: una columna "date" és mitjanit LOCAL d'aquell dia.
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapEvent(r: any): EventRow {
  const kind = r.kind === "assaig" || r.kind === "reunio" || r.kind === "altre" || r.kind === "premsa" ? r.kind : "bolo";
  return {
    id: r.id,
    workspaceId: r.workspace_id,
    bandId: r.band_id || "",
    bandName: r.band_name || "",
    kind,
    date: toDateStr(r.date),
    time: r.time || "",
    exactTime: r.exact_time || "",
    title: r.festa_entitat || "",
    venue: r.venue || "",
    city: r.city || "",
    address: r.address || "",
    status: r.status,
    paid: !!r.paid,
    amount: Number(r.amount) || 0,
    tags: r.tags || [],
    attendance: r.attendance || {},
    substitutes: r.substitutes || {},
    substituteConfirmed: r.substitute_confirmed || {},
    noSubstitute: r.no_substitute || {},
    convocatoriaExcluded: r.convocatoria_excluded || {},
    invited: r.invited || [],
    formationId: r.formation_id || null,
    formationAssignments: r.formation_assignments || {},
    contact: normalizeContact(r.contact),
    canAnnounce: r.can_announce === "yes" || r.can_announce === "no" ? r.can_announce : "",
    announceAfter: r.announce_after || "",
    ticketType: r.ticket_type === "pagament" ? "pagament" : r.ticket_type === "gratuit" ? "gratuit" : "",
    routeSheet: r.route_sheet ?? null,
  };
}

// Convocat: a un bolo, tothom tret dels exclosos; a un assaig / reunió /
// altre, tothom si no s'ha triat ningú, o els triats (mateixa regla que
// getArtistConcertsFull).
export function isConvoked(name: string, e: Pick<EventRow, "kind" | "convocatoriaExcluded" | "invited">): boolean {
  if (!name) return false;
  if (e.kind === "bolo") return !e.convocatoriaExcluded[name];
  return e.invited.length === 0 || e.invited.includes(name);
}

export function canSeeEvent(g: GroupAccess, e: EventRow): boolean {
  if (e.workspaceId !== g.workspaceId) return false;
  if (isHidden(e) && !g.perms.events) return false;
  if (g.access === "manager" || g.perms.seeAllEvents) return true;
  return isConvoked(g.memberName, e);
}

// La gent convocada a un esdeveniment, amb el seu paper al grup.
export function convokedPeople(g: GroupAccess, e: EventRow): Person[] {
  return bandRoster({ members: g.members, crew: g.crew }).filter((p) => isConvoked(p.name, e));
}

export type ListOptions = {
  from: string | null;
  to: string | null;
  kinds: EventKind[] | null;
  includeCancelled: boolean;
  search: string | null;
  order: "asc" | "desc";
  limit: number;
};

export async function listEvents(groups: GroupAccess[], o: ListOptions): Promise<{ rows: { event: EventRow; group: GroupAccess }[]; more: boolean }> {
  if (!groups.length) return { rows: [], more: false };
  const byId = new Map(groups.map((g) => [g.id, g]));
  const { rows } = await db().query(
    `select * from concerts
     where band_id = any($1::text[])
       and ($2::date is null or date >= $2::date)
       and ($3::date is null or date <= $3::date)
     order by date ${o.order === "desc" ? "desc" : "asc"}, time ${o.order === "desc" ? "desc" : "asc"}
     limit 3000`,
    [groups.map((g) => g.id), o.from, o.to],
  );
  const q = o.search ? normalize(o.search) : "";
  const out: { event: EventRow; group: GroupAccess }[] = [];
  for (const r of rows) {
    const e = mapEvent(r);
    const g = byId.get(e.bandId);
    if (!g || !canSeeEvent(g, e)) continue;
    if (!o.includeCancelled && e.status === "cancel·lat") continue;
    if (o.kinds && !o.kinds.includes(e.kind)) continue;
    if (q && !normalize(`${e.title} ${e.venue} ${e.city} ${e.address}`).includes(q)) continue;
    out.push({ event: e, group: g });
  }
  return { rows: out.slice(0, o.limit), more: out.length > o.limit };
}

const NOT_FOUND = (id: string) =>
  new ToolMessage(`No event with id "${id}" that this Escenari account can see. Call list_events to find it.`);

export async function eventFor(profile: Profile, eventId: string): Promise<{ event: EventRow; group: GroupAccess }> {
  const { rows } = await db().query("select * from concerts where id=$1", [eventId]);
  if (!rows[0]) throw NOT_FOUND(eventId);
  const event = mapEvent(rows[0]);
  const group = (await myGroups(profile)).find((g) => g.id === event.bandId);
  if (!group || !canSeeEvent(group, event)) throw NOT_FOUND(eventId);
  return { event, group };
}

// Altres esdeveniments del grup el mateix dia (per avisar d'un doble bolo).
export async function sameDayEvents(bandId: string, date: string, excludeId: string | null): Promise<EventRow[]> {
  const { rows } = await db().query(
    "select * from concerts where band_id=$1 and date=$2::date and ($3::text is null or id <> $3) and status <> 'cancel·lat' order by time",
    [bandId, date, excludeId],
  );
  return rows.map(mapEvent);
}

// Qui del grup s'ha marcat "no disponible" aquell dia (perfil personal), amb el motiu.
export async function unavailableOn(bandId: string, date: string): Promise<{ name: string; reason: string }[]> {
  const { rows } = await db().query("select member_name, clerk_user_id from band_members where band_id=$1", [bandId]);
  if (!rows.length) return [];
  const titles = await getUnavailabilityTitlesOnDate(rows.map((r) => r.clerk_user_id), date);
  return rows
    .filter((r) => titles[r.clerk_user_id] != null)
    .map((r) => ({ name: r.member_name as string, reason: titles[r.clerk_user_id] || "No disponible" }));
}

// ── Com es mostra un esdeveniment ───────────────────────────────────────────

export const ANSWER_LABEL: Record<string, string> = { yes: "yes", no: "no", potser: "maybe" };

export function answerOf(e: EventRow, name: string): string {
  return ANSWER_LABEL[e.attendance[name] || ""] || "pending";
}

// La fila d'un esdeveniment a les llistes: sense diners si no els pot veure.
export function eventLine(e: EventRow, g: GroupAccess): Record<string, unknown> {
  const people = convokedPeople(g, e);
  const counts = { yes: 0, no: 0, maybe: 0, pending: 0 };
  for (const p of people) counts[answerOf(e, p.name) as keyof typeof counts]++;
  return {
    id: e.id,
    group: g.name,
    group_id: g.id,
    kind: e.kind,
    date: e.date,
    time_slot: slotOf(e.time),
    ...(shownHour(e) ? { exact_time: shownHour(e) } : {}),
    title: e.title || undefined,
    venue: e.venue || undefined,
    city: e.city || undefined,
    status: e.status,
    ...(can.seeMoney(g) && e.kind === "bolo" ? { fee: e.amount, ...(currencyOf(e) !== "EUR" ? { currency: currencyOf(e) } : {}) } : {}),
    ...(can.seeMoney(g) && e.kind === "bolo" ? { paid: e.paid } : {}),
    ...(g.memberName ? { my_answer: isConvoked(g.memberName, e) ? answerOf(e, g.memberName) : "not_convoked" } : {}),
    attendance: counts,
  };
}
