"use server";

import { appChanged } from "@/lib/fresh";
import { db } from "@/lib/db";
import { shownSql } from "@/lib/hidden-events";
import { permsIn } from "@/lib/perms";
import { requireArtistAction, requireManagerAction, getProfile, runsBand } from "@/lib/current-user";
import { createBandWithPeople, type CreateGroupInput, type CreateGroupResult } from "@/lib/group-create";
import { inviteTeam, type AgencyInvitePerms, type TeamLink, type TeamPerson } from "@/lib/agency";
import { requireFeature } from "@/lib/billing";
import { joinBand, joinByLink, type JoinLink, type JoinPick, type JoinResult } from "@/lib/join-band";
import { safeLogo } from "@/lib/logo";
import type { Person } from "@/lib/types";
import { normalize } from "@/lib/text";
import { isLastAdmin } from "@/lib/group-admins";
import { linkPersonProfile } from "@/lib/person-profile";
import { createUnavailabilityEvent, deleteUnavailabilityEvent } from "@/lib/unavailability";

export async function respondInvitationAction(invitationId: string, accept: boolean) {
  const profile = await requireArtistAction();
  const pool = db();
  const invitation = (
    await pool.query(
      "select id, band_id, name, as_crew, role_label from invitations where id=$1 and lower(email)=lower($2) and status='pendent'",
      [invitationId, profile.email]
    )
  ).rows[0];
  if (!invitation) return { ok: false as const, error: "La invitació ja no és vàlida." };

  if (accept) {
    const res = await joinBand(invitation.band_id, profile, { name: invitation.name || "", inv: invitation });
    if (!res.ok) return res;
  } else await pool.query("update invitations set status='rebutjada' where id=$1", [invitationId]);
  appChanged();
  return { ok: true as const, bandId: invitation.band_id as string };
}

// Entrar a un grup des del seu enllaç: el d'una persona (/invitacio/…) o el de tothom (/uneix-te/…).
// «pick»: qui diu que és, si s'ha hagut de preguntar; null, «No hi surto», i llavors «roles» és el que hi fa qui
// s'acaba de donar d'alta com a crew.
export async function enterGroupAction(link: JoinLink, pick?: JoinPick, roles: string[] = []): Promise<JoinResult> {
  const res = await joinByLink(link, await requireArtistAction(), pick, roles.map((r) => String(r).trim().slice(0, 60)).filter(Boolean).slice(0, 20));
  if (res.ok && res.me) appChanged();
  return res;
}

// Un músic crea el seu propi grup: hi entra com a membre amb el permís
// "Admin" (vegeu createBandWithPeople — qui crea el grup hi mana des del
// primer moment), amb el mateix accés que un gestor DINS d'aquest grup
// (vegeu requireBandAccess(bandId, "admin") i isAdminLike a GroupHomeView).
// El compte es queda com a artista: no es toca ni el rol ni el workspace
// del perfil, així que segueix veient i podent accedir a la resta de grups
// on ja fos (amb els permisos que hi tingués) — abans això convertia el
// compte en gestor de la seva pròpia agència, cosa que el desconnectava de
// qualsevol altre grup on ja fos membre. Es pot fer servir més d'un cop:
// cada crida crea un grup (workspace) nou i independent.
export async function createGroupAsMusicianAction(input: CreateGroupInput, myInstruments: string[], myRoles: string[] = []): Promise<CreateGroupResult> {
  const profile = await requireArtistAction();
  if (profile.role !== "artist") throw new Error("Només els músics poden crear el seu grup des d'aquí.");
  const name = (input.name || "").trim();
  if (!name) throw new Error("Cal el nom del grup");
  const wsId = "ws" + Date.now(), logo = safeLogo(input.logo);
  const res = await createBandWithPeople({
    workspaceId: wsId,
    creatorName: profile.name,
    input,
    self: { clerkUserId: profile.clerkUserId, name: profile.name, email: profile.email, phone: profile.phone, instruments: (myInstruments || []).filter(Boolean), roles: (myRoles || []).filter(Boolean) },
    // Workspace només per allotjar aquest grup (bands.workspace_id és
    // obligatori) — no hi ha cap gestor que en depengui, hi mana qui l'ha
    // creat gràcies al permís d'Admin.
    before: async (q) => {
      await q("insert into workspaces (id, name, logo, trial_ends_at) values ($1, $2, $3, now() + interval '14 days')", [wsId, name, logo]);
      await q("insert into company_info (workspace_id) values ($1) on conflict do nothing", [wsId]);
    },
  });
  appChanged();
  return { bandId: res.bandId, url: res.url, invites: res.invites };
}

// Qui ja té compte crea la seva agència: passa a portar-la sense perdre res del
// que ja té (els grups on és, la biblioteca, les suplències…). Només una per compte.
// «team»: la gent de l'equip, que rep el seu enllaç. Si només fallen les invitacions, l'agència ja hi és: es
// diu («failed») i es tornen a provar soles (inviteAgencyTeamAction).
export type AgencyMade = { ok: true; invites: TeamLink[]; failed?: boolean } | { ok: false; error: string };
export async function createAgencyAction(input: { name: string; role?: string; logo?: string; team?: TeamPerson[] }): Promise<AgencyMade> {
  const profile = await requireArtistAction();
  const name = (input.name || "").trim(), role = (input.role || "").trim() || "Mànager";
  if (!name) return { ok: false, error: "Escriu el nom de l'agència." };
  const logo = safeLogo(input.logo), wsId = "ws" + Date.now();
  const client = await db().connect();
  try {
    await client.query("begin");
    await client.query("insert into workspaces (id, name, logo, trial_ends_at) values ($1, $2, $3, now() + interval '14 days')", [wsId, name, logo]);
    await client.query("insert into company_info (workspace_id) values ($1) on conflict do nothing", [wsId]);
    const { rowCount } = await client.query(
      `update profiles set role='manager', workspace_id=$2, agency_role=$3, agency_owner=true, can_create_groups=true, view_all_groups=true
       where clerk_user_id=$1 and role='artist' and workspace_id is null`,
      [profile.clerkUserId, wsId, role]
    );
    if (!rowCount) {
      await client.query("rollback");
      return { ok: false, error: "Ja tens una agència." };
    }
    await client.query("commit");
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
  const token = await linkPersonProfile(wsId, profile.name, profile.clerkUserId);
  await db().query("update person_profiles set role_label=$1 where id=$2", [role, token]);
  const invites = await inviteTeam(wsId, profile.name, input.team).catch(() => null);
  appChanged();
  return { ok: true, invites: invites || [], ...(invites ? {} : { failed: true }) };
}

// Les invitacions de l'equip que no es van poder fer en crear l'agència, o les que es fan després des d'Equip.
export async function inviteAgencyTeamAction(team: TeamPerson[], perms?: AgencyInvitePerms): Promise<TeamLink[]> {
  const p = await requireManagerAction();
  if (!p.agencyOwner) throw new Error("Només qui mana a l'agència hi pot convidar gent.");
  await requireFeature(p.workspaceId, "agency");
  const out = await inviteTeam(p.workspaceId, p.name, team, perms && { agencyOwner: perms.agencyOwner === true, canCreateGroups: !!perms.canCreateGroups, viewAllGroups: !!perms.viewAllGroups, assignedBandIds: perms.viewAllGroups ? [] : (perms.assignedBandIds || []).map(String) });
  appChanged();
  return out;
}

// "value" null = treu la resposta (torna a "pendent") — clicar la mateixa
// que ja tenies marcada la dessel·lecciona.
export async function setMyAttendanceAction(concertId: string, value: "yes" | "no" | "potser" | null) {
  const profile = await requireArtistAction();
  if (value !== null && value !== "yes" && value !== "no" && value !== "potser") return;
  const pool = db();
  const membership = (
    await pool.query(
      `select bm.member_name, b.members, b.crew, not (${shownSql()}) as hidden from band_members bm
       join concerts c on c.band_id = bm.band_id join bands b on b.id = bm.band_id
       where c.id = $1 and bm.clerk_user_id = $2`,
      [concertId, profile.clerkUserId]
    )
  ).rows[0];
  if (!membership || (membership.hidden && !permsIn(membership, membership.member_name).events)) return;

  if (value === "yes") {
    // En confirmar, es neteja qualsevol substitut que el gestor hagués posat.
    await pool.query(
      `update concerts set
         attendance = attendance || jsonb_build_object($1::text, 'yes'),
         substitutes = substitutes - $1,
         no_substitute = no_substitute - $1
       where id = $2`,
      [membership.member_name, concertId]
    );
  } else if (value === null) {
    await pool.query(
      `update concerts set attendance = attendance - $1 where id = $2`,
      [membership.member_name, concertId]
    );
  } else {
    // "no" o "potser": no toquen el substitut que el gestor hagi posat.
    await pool.query(
      `update concerts set attendance = attendance || jsonb_build_object($1::text, $3::text)
       where id = $2`,
      [membership.member_name, concertId, value]
    );
  }
  appChanged();
}

// L'artista que no pot venir publica una cerca a la borsa de suplències.
export async function publishBackupSearchAction(concertId: string) {
  const profile = await requireArtistAction();
  const pool = db();
  const row = (
    await pool.query(
      `select bm.member_name, c.band_id, c.workspace_id from band_members bm
       join concerts c on c.band_id = bm.band_id
       where c.id = $1 and bm.clerk_user_id = $2 and ${shownSql()}`,
      [concertId, profile.clerkUserId]
    )
  ).rows[0];
  if (!row) return { ok: false as const };
  const existing = (
    await pool.query(
      "select id from backup_requests where concert_id=$1 and member_name=$2 and status='oberta'",
      [concertId, row.member_name]
    )
  ).rows[0];
  if (existing) return { ok: true as const };
  await pool.query(
    `insert into backup_requests (id, workspace_id, band_id, concert_id, member_name, instruments)
     values ($1,$2,$3,$4,$5,$6)`,
    ["br" + Date.now(), row.workspace_id, row.band_id, concertId, row.member_name, JSON.stringify(profile.instruments || [])]
  );
  await pool.query(
    `update concerts set no_substitute = no_substitute || jsonb_build_object($1::text, true) where id=$2`,
    [row.member_name, concertId]
  );
  appChanged();
  return { ok: true as const };
}

// Un músic d'Escenari es presenta a una cerca de suplent.
export async function applyToBackupRequestAction(requestId: string, message: string) {
  const profile = await requireArtistAction();
  const pool = db();
  const req = (await pool.query("select id from backup_requests where id=$1 and status='oberta'", [requestId])).rows[0];
  if (!req) return { ok: false as const, error: "Aquesta cerca ja no està oberta." };
  await pool.query(
    `insert into backup_applications (request_id, clerk_user_id, message)
     values ($1,$2,$3)
     on conflict (request_id, clerk_user_id) do update set message = excluded.message`,
    [requestId, profile.clerkUserId, (message || "").slice(0, 500)]
  );
  appChanged();
  return { ok: true as const };
}

// Disponibilitat per a suplències: s'aplica a tots els perfils vinculats al
// compte (un per workspace on és membre).
export async function setSubsAvailabilityAction(input: { open?: boolean; visible?: boolean }) {
  const profile = await requireArtistAction();
  await db().query(
    `update person_profiles set
       open_to_subs = coalesce($1, open_to_subs),
       profile_public = coalesce($2, profile_public)
     where clerk_user_id = $3`,
    [input.open ?? null, input.visible ?? null, profile.clerkUserId]
  );
  appChanged();
}

// Un dia del calendari de disponibilitat: disponible (true), no disponible
// (false) o sense marcar (null). Qualsevol compte pot marcar el seu.
// Preferències de suplències (per compte): fins a quina distància se'l pot
// contactar i des d'on, i per a quins instruments.
const SUBS_KM_OPTIONS = [0, 25, 50, 100, 150, 250];
export async function setSubsPrefsAction(input: { maxKm: number; homeCity: string; anyInstrument: boolean; instruments: string[] }) {
  const profile = await getProfile();
  if (!profile) throw new Error("Sessió no vàlida");
  const maxKm = SUBS_KM_OPTIONS.includes(Number(input.maxKm)) ? Number(input.maxKm) : 0;
  const instruments = (input.instruments || []).map((s) => String(s).trim()).filter(Boolean).slice(0, 20);
  await db().query(
    "update profiles set subs_max_km=$1, subs_home_city=$2, subs_any_instrument=$3, subs_instruments=$4 where clerk_user_id=$5",
    [maxKm, (input.homeCity || "").trim().slice(0, 120), !!input.anyInstrument, JSON.stringify(instruments), profile.clerkUserId]
  );
  appChanged();
}

export async function setDayAvailabilityAction(day: string, available: boolean | null) {
  const profile = await getProfile();
  if (!profile) throw new Error("Sessió no vàlida");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Data no vàlida");
  if (available === null) {
    await db().query("delete from subs_availability where clerk_user_id=$1 and day=$2", [profile.clerkUserId, day]);
  } else {
    await db().query(
      `insert into subs_availability (clerk_user_id, day, available) values ($1,$2,$3)
       on conflict (clerk_user_id, day) do update set available=excluded.available`,
      [profile.clerkUserId, day, available]
    );
  }
  appChanged();
}

// Esdeveniments de "no disponible" (vacances, etc.) al perfil personal —
// vegeu src/lib/unavailability.ts. Qualsevol compte (músic o crew) en pot
// crear i esborrar els seus.
export async function createUnavailabilityAction(input: {
  title: string; startDate: string; startTime: string; endDate: string; endTime: string; allDay: boolean;
}) {
  const profile = await getProfile();
  if (!profile) throw new Error("Sessió no vàlida");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) throw new Error("Data d'inici no vàlida");
  const created = await createUnavailabilityEvent(profile.clerkUserId, input);
  appChanged();
  return created;
}

export async function deleteUnavailabilityAction(id: string) {
  const profile = await getProfile();
  if (!profile) throw new Error("Sessió no vàlida");
  await deleteUnavailabilityEvent(profile.clerkUserId, id);
  appChanged();
}

export type LeaveChoices = { ask: boolean; stuck: boolean; people: { name: string; account: boolean; admin: boolean }[] };
/** Abans de sortir d'un grup: si cal triar qui en serà admin («ask»), entre qui, i si no en pot sortir perquè ningú més hi té compte («stuck»). */
export async function leaveChoicesAction(bandId: string): Promise<LeaveChoices> {
  const none: LeaveChoices = { ask: false, stuck: false, people: [] };
  const profile = await requireArtistAction(), pool = db();
  const band = (await pool.query("select id, workspace_id, members, crew from bands where id=$1", [bandId])).rows[0];
  const links = (await pool.query("select member_name, clerk_user_id from band_members where band_id=$1", [bandId])).rows;
  const mine = links.find((l) => l.clerk_user_id === profile.clerkUserId);
  if (!band || !mine || !permsIn(band, mine.member_name).admin) return none;
  if (runsBand(profile, bandId, band.workspace_id)) return none;
  // A qui porta l'agència se'l posa sol a l'equip: no cal fer-lo admin, que ja ho mana tot.
  const runs = new Set((await pool.query("select name from profiles where workspace_id=$1 and role='manager'", [band.workspace_id])).rows.map((r) => normalize(r.name || "")));
  const linked = new Set(links.filter((l) => l !== mine).map((l) => normalize(l.member_name)));
  const people = [...new Map(([...(band.members || []), ...(band.crew || [])] as Person[]).map((p) => [normalize(p.name), p.name])).entries()]
    .filter(([key]) => key !== normalize(mine.member_name) && (linked.has(key) || !runs.has(key)))
    .map(([key, name]) => ({ name, account: linked.has(key), admin: linked.has(key) && permsIn(band, name).admin }));
  if (people.some((p) => p.account)) return { ask: true, stuck: false, people };
  return { ...none, stuck: await isLastAdmin(pool, band, mine.member_name), people };
}

// Sortir d'un grup. Cadascú es pot treure a si mateix sense cap permís; l'únic que
// no pot és qui n'és l'últim admin, si no tria qui ho serà («successor»: algú del grup
// que hi tingui el compte vinculat). Qui gestiona el grup des de l'agència deixa de
// ser a l'equip, però el continua gestionant.
export async function leaveBandAction(bandId: string, successor = ""): Promise<{ ok: boolean; error?: string; stillManages?: boolean }> {
  const profile = await requireArtistAction();
  const client = await db().connect();
  try {
    await client.query("begin");
    const band = (await client.query("select id, workspace_id, members, crew from bands where id=$1 for update", [bandId])).rows[0];
    const link = (await client.query("select member_name from band_members where band_id=$1 and clerk_user_id=$2", [bandId, profile.clerkUserId])).rows[0];
    const manages = !!band && runsBand(profile, bandId, band.workspace_id);
    const key = normalize(link?.member_name || (manages ? profile.name : ""));
    const not = (p: { name: string }) => normalize(p.name) !== key;
    let members: Person[] = (band?.members || []).filter(not), crew: Person[] = (band?.crew || []).filter(not);
    const inTeam = !!key && members.length + crew.length < (band?.members || []).length + (band?.crew || []).length;
    if (!band || (!link && !inTeam)) { await client.query("rollback"); return { ok: false, error: "No ets a l'equip d'aquest grup" }; }
    if (!manages && successor && permsIn(band, link.member_name).admin) { // només un admin en pot fer un altre
      const next = normalize(successor), is = (p: { name: string }) => normalize(p.name) === next;
      const linked = (await client.query("select member_name from band_members where band_id=$1 and clerk_user_id<>$2", [bandId, profile.clerkUserId])).rows;
      if (![...members, ...crew].some(is) || !linked.some((r) => normalize(r.member_name) === next)) {
        await client.query("rollback");
        return { ok: false, error: `${successor} ja no pot ser admin del grup. Tria algú altre.` };
      }
      const raise = (p: Person) => (is(p) ? { ...p, perms: { ...(p.perms || {}), admin: true } } : p);
      members = members.map(raise); crew = crew.map(raise);
    } else if (!manages && await isLastAdmin(client, band, link.member_name)) {
      await client.query("rollback");
      return { ok: false, error: "Ets l'únic admin del grup. Abans de sortir-ne, fes admin algú altre que ja tingui compte." };
    }
    // «manager_hidden»: si no, a qui el gestiona se'l tornaria a posar sol a la crew.
    await client.query("update bands set members=$1, crew=$2, manager_hidden=(manager_hidden or $3) where id=$4", [JSON.stringify(members), JSON.stringify(crew), manages, bandId]);
    await client.query("delete from band_members where band_id=$1 and clerk_user_id=$2", [bandId, profile.clerkUserId]);
    if (link) await client.query("delete from invitations where band_id=$1 and lower(name)=lower($2) and status='pendent'", [bandId, link.member_name]);
    await client.query("commit");
    appChanged();
    return { ok: true, stillManages: manages };
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
