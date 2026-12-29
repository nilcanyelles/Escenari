import { randomBytes } from "node:crypto";
import { db } from "./db";
import { normalize } from "./text";
import { answerOf, gigStats, isDone, type GigEvent } from "./gig-stats";
import { permsIn } from "./perms";
import type { Person } from "./types";
import { instrumentsFor, splitInstruments } from "./tags";
import { mostDone } from "./callup";
import { addDays, today } from "./format";

export type ProfileBand = {
  id: string;
  name: string;
  logo: string;
  color1: string;
  color2: string;
  instruments: string[];
  role: string;
};

// Càrrec dins l'equip tècnic d'un grup — una persona pot ser-hi músic,
// crew, o totes dues coses alhora (a vegades en grups diferents).
export type ProfileCrewRole = {
  bandId: string;
  bandName: string;
  logo: string;
  color1: string;
  color2: string;
  role: string;
};

export type ProfileConcert = {
  id: string;
  date: string;
  time: string;
  city: string;
  venue: string;
  bandId: string;
  bandName: string;
  bandColor: string;
  status: string;
  kind: string;
  answer: "yes" | "no" | "pending";
};

export type ProfileSong = {
  id: string;
  title: string;
  artist: string;
  duration: string;
  songKey: string;
  bandId: string;
  bandName: string;
  bandColor: string;
  bandLogo: string;
  coverUrl: string;
  audioFileId: string | null;
  // Amagada del perfil públic pel músic (l'editor la segueix llistant).
  hidden: boolean;
};

// Bolos i assajos d'un grup. «A la vista» només per a la persona mateixa i qui porta l'agència.
export type ProfileCounts = { done: number; rehearsals: number; upcoming?: number; rehearsalsUpcoming?: number };

export type PersonProfileData = {
  token: string;
  workspaceId: string;
  name: string;
  clerkUserId: string | null;
  // Nom d'usuari (@...) del compte d'Escenari vinculat, si n'hi ha.
  username: string;
  photoFileId: string | null;
  bio: string;
  igHandle: string;
  phone: string;
  email: string;
  hiddenBands: string[];
  hiddenSongs: string[];
  bands: ProfileBand[];        // només les visibles
  crewRoles: ProfileCrewRole[]; // càrrecs a l'equip tècnic (només els visibles)
  allBandIds: { id: string; name: string }[]; // totes (per a l'editor de visibilitat)
  instruments: string[];
  concerts: ProfileConcert[];  // dels grups visibles
  songs: ProfileSong[];        // totes les dels grups visibles (amb "hidden")
  counts: Record<string, ProfileCounts>; // per grup visible
  totalConcerts: number;
  since: string | null; // l'any del primer bolo que ha fet
  // Al teu perfil hi ha els grups de totes les agències; el que es comparteix (la imatge i
  // l'enllaç) és només el d'aquesta. Sense valor: tot és d'una sola agència.
  share?: Pick<PersonProfileData, "bands" | "crewRoles" | "instruments" | "counts" | "totalConcerts" | "since">;
  // Els grups amagats, amb les seves xifres a part: no se sumen als totals. Només per a la
  // persona mateixa i qui porta l'agència.
  hiddenGroups?: Pick<PersonProfileData, "bands" | "crewRoles" | "counts">;
  // Disponibilitat per a suplències: dies marcats pel músic i dies ocupats
  // per bolos (dia -> motiu; la pàgina el buida per a qui no l'ha de veure).
  availability: Record<string, boolean>;
  busyDays: Record<string, string>;
};

function toDateStr(d: Date | string): string {
  if (typeof d === "string") return d.slice(0, 10);
  // Un Date d'una columna "date" de Postgres representa mitjanit LOCAL
  // d'aquell dia — amb toISOString() (que sempre passa a UTC) es podia
  // desplaçar un dia enrere segons la zona horària del servidor.
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// Foto i Instagram de l'equip d'un o més grups — mai la d'algú que només
// coincideix de nom amb un altre músic/crew ja reclamat en un altre grup
// del mateix workspace: un perfil sense compte vinculat és segur de
// mostrar (ningú més el pot reclamar sense ser-ho de veres), però un que ja
// té compte només es mostra per als grups on aquell compte s'ha vinculat
// de veres (band_members) — si no, la foto real d'una persona sortiria a
// algú altre que el gestor acaba de crear amb el mateix nom, fins que
// aquesta persona reclami el seu propi lloc en aquell grup.
export async function getTeamPhotosAndIg(workspaceId: string, bandIds: string[]): Promise<{ photosByName: Record<string, string>; igByName: Record<string, string> }> {
  const photosByName: Record<string, string> = {};
  const igByName: Record<string, string> = {};
  if (!bandIds.length) return { photosByName, igByName };
  const pool = db();
  const { rows } = await pool.query(
    `select pp.person_name, pp.photo_file_id, pp.ig_handle,
            (pp.clerk_user_id is null or exists(
              select 1 from band_members bm where bm.clerk_user_id = pp.clerk_user_id and bm.band_id = any($2)
            )) as safe
     from person_profiles pp
     where pp.workspace_id = $1`,
    [workspaceId, bandIds]
  );
  rows.forEach((r) => {
    if (!r.safe) return;
    if (r.photo_file_id) photosByName[normalize(r.person_name)] = r.photo_file_id;
    if (r.ig_handle) igByName[normalize(r.person_name)] = r.ig_handle;
  });
  return { photosByName, igByName };
}

// Grups que cada persona ha amagat del seu propi perfil públic, per nom
// normalitzat — per filtrar la llista de grups que es mostra a la pestanya
// de Contactes perquè coincideixi amb el que la persona ha triat mostrar.
export async function getHiddenBandsByName(workspaceId: string): Promise<Record<string, string[]>> {
  const { rows } = await db().query(
    "select person_name, hidden_bands from person_profiles where workspace_id=$1",
    [workspaceId]
  );
  const map: Record<string, string[]> = {};
  rows.forEach((r) => { map[normalize(r.person_name)] = r.hidden_bands || []; });
  return map;
}

// Crea (o troba) el perfil d'una persona d'un workspace i torna el token.
// Sempre en blanc si no n'hi havia cap (sense compte vinculat ni foto/bio/IG
// prellenades) encara que ja hi hagi algú amb el mateix nom en un altre grup
// del mateix workspace — coincidir de nom no vol dir ser la mateixa persona,
// així que cal reclamar-lo igualment (codi d'unió o invitació) per vincular-
// hi el compte real.
export async function getOrCreatePersonProfile(workspaceId: string, personName: string): Promise<string> {
  const pool = db();
  const existing = (await pool.query(
    "select id from person_profiles where workspace_id=$1 and lower(person_name)=lower($2)",
    [workspaceId, personName]
  )).rows[0];
  if (existing) return existing.id;

  // Entre la comprovació de dalt i aquest insert, una altra petició en
  // paral·lel (dues pestanyes, o dues pàgines carregant-se alhora just
  // després d'entrar) pot haver creat ja el mateix perfil — abans es
  // deixava petar amb un error de clau duplicada (que arribava a bloquejar
  // l'entrada a l'app just després d'iniciar sessió). Amb ON CONFLICT DO
  // NOTHING mai peta: si ha guanyat l'altra petició, es reutilitza la seva
  // fila en comptes de la que s'anava a crear aquí.
  const id = "p_" + randomBytes(10).toString("base64url");
  const inserted = (await pool.query(
    `insert into person_profiles (id, workspace_id, person_name)
     values ($1,$2,$3)
     on conflict (workspace_id, lower(person_name)) do nothing
     returning id`,
    [id, workspaceId, personName]
  )).rows[0];
  if (inserted) return inserted.id;
  const winner = (await pool.query(
    "select id from person_profiles where workspace_id=$1 and lower(person_name)=lower($2)",
    [workspaceId, personName]
  )).rows[0];
  return winner.id;
}

// La fitxa d'una persona amb compte en una agència, vinculada al compte. El primer cop, el que
// hi falta (foto, bio, Instagram) hi arriba del que ja tenia: la fitxa d'una altra agència o el
// que havia omplert abans de ser a cap grup. Null si aquell nom ja és d'un altre compte.
export async function linkPersonProfile(workspaceId: string, name: string, clerkUserId: string): Promise<string | null> {
  const pool = db();
  const own = (await pool.query("select id from person_profiles where workspace_id=$1 and clerk_user_id=$2 order by (lower(person_name)=lower($3)) desc, created_at limit 1", [workspaceId, clerkUserId, name])).rows[0];
  if (own) return own.id;
  const token = await getOrCreatePersonProfile(workspaceId, name);
  const { rowCount } = await pool.query("update person_profiles set clerk_user_id=$1 where id=$2 and clerk_user_id is null", [clerkUserId, token]);
  if (!rowCount) return null;
  await pool.query(
    `update person_profiles t set
       photo_file_id = coalesce(t.photo_file_id, s.photo_file_id),
       bio = coalesce(nullif(t.bio, ''), s.bio, ''),
       ig_handle = coalesce(nullif(t.ig_handle, ''), s.ig_handle, '')
     from (select photo_file_id, bio, ig_handle, 0 as last, created_at from person_profiles where clerk_user_id=$1 and id<>$2 and (photo_file_id is not null or bio<>'' or ig_handle<>'')
           union all select photo_file_id, bio, ig_handle, 1, null from profiles where clerk_user_id=$1
           order by last, created_at limit 1) s
     where t.id=$2`, [clerkUserId, token]);
  return token;
}

// El gestor apareix automàticament com a "Mànager" a l'equip tècnic de tots
// els grups del seu workspace (tret que ja hi sigui com a membre o crew, o
// que algú l'hagi tret expressament — vegeu "manager_hidden" a
// removeBandPersonAction, que llavors ho deixa de banda per sempre en
// aquell grup concret). Idempotent: es crida en carregar la pàgina del grup.
export async function ensureManagerCrew(workspaceId: string, manager: { clerkUserId: string; name: string; email: string }) {
  const name = (manager.name || "").trim();
  if (!name) return;
  const pool = db();
  const token = await getOrCreatePersonProfile(workspaceId, name);
  await pool.query("update person_profiles set clerk_user_id=$1 where id=$2 and clerk_user_id is null", [manager.clerkUserId, token]);
  const pp = (await pool.query("select phone, whatsapp, role_label from person_profiles where id=$1", [token])).rows[0] || {};
  const key = normalize(name);
  const bands = (await pool.query("select id, members, crew from bands where workspace_id=$1 and manager_hidden=false", [workspaceId])).rows;
  for (const b of bands) {
    const present = [...(b.members || []), ...(b.crew || [])].some((m: { name: string }) => normalize(m.name) === key);
    if (present) continue;
    const crew = [...(b.crew || []), {
      name,
      role: pp.role_label || "Mànager",
      phone: pp.phone || "",
      whatsapp: pp.whatsapp || "",
      email: manager.email || "",
      instruments: [],
    }];
    await pool.query("update bands set crew=$1 where id=$2", [JSON.stringify(crew), b.id]);
  }
}

type BandRow = { id: string; workspace_id: string; name: string; logo?: string; color1?: string; color2?: string; members?: Person[]; crew?: Person[]; backups?: Person[] };
type LinkRow = { band_id: string; clerk_user_id: string; member_name: string };
const named = (list: Person[] | undefined, name: string) => (list || []).find((m) => normalize(m.name) === normalize(name));

// A quins grups és una persona i com s'hi diu. Amb compte, els que hi té vinculats; dins de
// l'agència, també els que en porten el nom, si allà aquell nom no és d'un altre compte.
export function bandsOf<B extends BandRow>(person: { name: string; clerkUserId: string | null }, bands: B[], links: LinkRow[]): { band: B; name: string }[] {
  return bands.flatMap((band) => {
    const here = links.filter((l) => l.band_id === band.id), mine = person.clerkUserId && here.find((l) => l.clerk_user_id === person.clerkUserId);
    const taken = !mine && !!person.clerkUserId && here.some((l) => normalize(l.member_name) === normalize(person.name));
    const name = mine ? mine.member_name : person.name;
    return !taken && (named(band.members, name) || named(band.crew, name)) ? [{ band, name }] : [];
  });
}

const EVENT = "id, date, time, city, venue, band_id, band_name, status, kind, attendance, convocatoria_excluded, invited";
const asEvent = (c: { band_id: string; date: Date | string; time: string; kind: string; status: string; attendance: GigEvent["attendance"]; convocatoria_excluded?: GigEvent["excluded"]; invited?: string[] }): GigEvent => ({
  bandId: c.band_id, date: toDateStr(c.date), time: c.time || "", kind: c.kind || "bolo", status: c.status,
  attendance: c.attendance, excluded: c.convocatoria_excluded, invited: c.invited,
});

// Els bolos fets de tota la gent de l'agència, pel nom que tenen als grups. El mateix total
// que surt al seu perfil: sense els grups que la persona ha amagat.
export async function getGigsDone(workspaceId: string): Promise<Record<string, number>> {
  const pool = db();
  const [bands, links, profiles, gigs] = await Promise.all([
    pool.query("select id, workspace_id, name, members, crew from bands where workspace_id=$1", [workspaceId]).then((r) => r.rows as BandRow[]),
    pool.query("select bm.band_id, bm.clerk_user_id, bm.member_name from band_members bm join bands b on b.id = bm.band_id where b.workspace_id=$1", [workspaceId]).then((r) => r.rows as LinkRow[]),
    pool.query("select person_name, clerk_user_id, hidden_bands from person_profiles where workspace_id=$1", [workspaceId]).then((r) => r.rows),
    pool.query("select band_id, date, time, status, kind, attendance from concerts where workspace_id=$1 and kind='bolo' and status<>'cancel·lat' and date<=current_date + 1", [workspaceId]).then((r) => r.rows.map(asEvent)),
  ]);
  const done: Record<string, Record<string, number>> = {};
  gigs.forEach((g) => new Set(Object.keys(g.attendance || {}).map(normalize)).forEach((k) => {
    if (isDone(g, k)) (done[g.bandId] ||= {})[k] = (done[g.bandId][k] || 0) + 1;
  }));
  const out: Record<string, number> = {};
  bands.forEach((b) => [...(b.members || []), ...(b.crew || [])].forEach((p) => {
    if (out[p.name] !== undefined) return;
    const row = profiles.find((r) => r.person_name.toLowerCase() === p.name.toLowerCase());
    const clerkUserId = row?.clerk_user_id || links.find((l) => l.band_id === b.id && normalize(l.member_name) === normalize(p.name))?.clerk_user_id || null;
    const hidden: string[] = (row || profiles.find((r) => clerkUserId && r.clerk_user_id === clerkUserId))?.hidden_bands || [];
    out[p.name] = bandsOf({ name: p.name, clerkUserId }, bands, links).filter((x) => !hidden.includes(x.band.id))
      .reduce((n, x) => n + (done[x.band.id]?.[normalize(x.name)] || 0), 0);
  }));
  return out;
}

// «viewerId»: el compte de qui mira. Si és la persona mateixa, hi entren els grups de totes
// les agències on és, units pel compte; per a la resta, només els d'aquesta agència.
export async function getPersonProfileData(token: string, viewerId?: string | null): Promise<PersonProfileData | null> {
  const pool = db();
  const row = (await pool.query("select * from person_profiles where id=$1", [token])).rows[0];
  if (!row) return null;
  const account: string | null = row.clerk_user_id, own = !!account && account === viewerId;
  const hiddenSongs: string[] = row.hidden_songs || [];

  const bandsRows = (await pool.query(
    `select * from bands where workspace_id=$1 or ($2::text is not null and id in (select band_id from band_members where clerk_user_id=$2))
     order by (workspace_id=$1) desc, created_at, id`, [row.workspace_id, own ? account : null])).rows as BandRow[];
  const links = (await pool.query("select band_id, clerk_user_id, member_name from band_members where band_id = any($1)", [bandsRows.map((b) => b.id)])).rows as LinkRow[];
  const mine = bandsOf({ name: row.person_name, clerkUserId: account }, bandsRows, links)
    .map(({ band, name }) => ({ band, name, asMember: named(band.members, name), asCrew: named(band.crew, name) }));
  // Què s'amaga d'un grup ho diu la fitxa de l'agència d'aquell grup.
  const hiddenBands: string[] = own
    ? [...new Set((await pool.query("select hidden_bands from person_profiles where clerk_user_id=$1 or id=$2", [account, token])).rows.flatMap((r) => (r.hidden_bands || []) as string[]))]
    : row.hidden_bands || [];
  const allBandIds = mine.map(({ band }) => ({ id: band.id, name: band.name }));
  const visible = mine.filter(({ band }) => !hiddenBands.includes(band.id)), secret = mine.filter((x) => !visible.includes(x));
  const visibleIds = visible.map(({ band }) => band.id), allIds = mine.map(({ band }) => band.id);

  // Telèfon i correu: la primera dada no buida d'entre tots els grups.
  const contact = (key: "phone" | "email") => mine.map((x) => (x.asMember || x.asCrew)?.[key]).find(Boolean) || "";

  const songRows = visible.filter((x) => x.asMember).map((x) => x.band.id);
  const [allRows, formations, sRows] = await Promise.all([
    allIds.length ? pool.query(`select ${EVENT}, substitutes, person_roles, formation_id, formation_assignments from concerts where band_id = any($1) and status <> 'cancel·lat' order by date`, [allIds]).then((r) => r.rows) : [],
    allIds.length ? pool.query("select id, slots from formations where band_id = any($1)", [allIds]).then((r) => r.rows) : [],
    songRows.length ? pool.query(
      `select s.id, s.title, s.artist, s.duration, s.song_key, s.band_id, s.cover_url,
              (select f.id from files f where f.song_id = s.id and f.mime like 'audio%' order by f.created_at limit 1) as audio_id
       from songs s where s.band_id = any($1) order by lower(s.title)`, [songRows]).then((r) => r.rows) : [],
  ]);
  const cRows = allRows.filter((c) => visibleIds.includes(c.band_id));
  const bandOf = (id: string) => mine.find((x) => x.band.id === id)!;
  const concerts: ProfileConcert[] = cRows.map((c) => ({
    id: c.id, date: toDateStr(c.date), time: c.time || "", city: c.city, venue: c.venue,
    bandId: c.band_id, bandName: c.band_name, bandColor: bandOf(c.band_id).band.color1 || "#8b7bff",
    status: c.status, kind: c.kind || "bolo", answer: answerOf(c.attendance, bandOf(c.band_id).name),
  }));
  const songs: ProfileSong[] = sRows.map((s) => {
    const { band } = bandOf(s.band_id);
    return {
      id: s.id, title: s.title, artist: s.artist, duration: s.duration, songKey: s.song_key,
      bandId: s.band_id, bandName: band.name, bandColor: band.color1 || "#8b7bff", bandLogo: band.logo || "",
      coverUrl: s.cover_url || "", audioFileId: s.audio_id || null, hidden: hiddenSongs.includes(s.id),
    };
  });

  // El que canvia segons els grups que hi entren: tots els visibles o només els d'aquesta agència.
  const events = allRows.map(asEvent), nameIn = (id: string) => bandOf(id).name;
  // El que hi fa cadascú, amb el que fa més al davant: el mateix ordre que a Equip.
  const recent = addDays(today(), -365);
  const firsts = new Map(mine.map(({ band, name }) => {
    const order = mostDone(band, allRows.filter((c) => c.band_id === band.id && toDateStr(c.date) >= recent).map((c) => ({
      status: c.status, attendance: c.attendance || {}, substitutes: c.substitutes || {}, convocatoriaExcluded: c.convocatoria_excluded || {},
      formationId: c.formation_id, formationAssignments: c.formation_assignments || {}, personRoles: c.person_roles || undefined,
    })), formations);
    return [band.id, (does: string[]) => order(name, does)];
  }));
  const sheet = (list: typeof visible) => {
    const ids = list.map((x) => x.band.id), here = events.filter((e) => ids.includes(e.bandId)), total = gigStats(here, nameIn);
    const look = ({ band }: { band: BandRow }) => ({ logo: band.logo || "", color1: band.color1 || "", color2: band.color2 || "" });
    const seen = new Set<string>();
    return {
      bands: list.filter((x) => x.asMember).map((x): ProfileBand => ({ id: x.band.id, name: x.band.name, ...look(x), instruments: firsts.get(x.band.id)!(instrumentsFor(x.asMember!)), role: x.asMember!.role || "" })),
      crewRoles: list.filter((x) => x.asCrew).map((x): ProfileCrewRole => ({ bandId: x.band.id, bandName: x.band.name, ...look(x), role: firsts.get(x.band.id)!(splitInstruments(x.asCrew!.role || "")).join(", ") })),
      // El que toca als grups i, al final, el que ha dit que també sap tocar.
      instruments: [...list.flatMap((x) => (x.asMember ? firsts.get(x.band.id)!(instrumentsFor(x.asMember)) : [])), ...((row.instruments || []) as string[])]
        .filter((i) => !seen.has(i.toLowerCase()) && seen.add(i.toLowerCase())),
      counts: Object.fromEntries(ids.map((id): [string, ProfileCounts] => {
        const { since: _, ...n } = gigStats(here.filter((e) => e.bandId === id), nameIn);
        return [id, n];
      })),
      totalConcerts: total.done, since: total.since,
    };
  };
  const { bands: hBands, crewRoles: hCrew, counts: hCounts } = sheet(secret);
  const elsewhere = visible.some((x) => x.band.workspace_id !== row.workspace_id);

  // Disponibilitat (només si té compte) i dies ocupats per bolos.
  const availability: Record<string, boolean> = {};
  let username = "";
  if (account) {
    const aRows = (await pool.query("select to_char(day, 'YYYY-MM-DD') as day, available from subs_availability where clerk_user_id=$1", [account])).rows;
    aRows.forEach((a) => { availability[a.day] = !!a.available; });
    username = (await pool.query("select username from profiles where clerk_user_id=$1", [account])).rows[0]?.username || "";
  }
  const busyDays: Record<string, string> = {};
  concerts.forEach((c) => {
    if (c.answer !== "no" && !busyDays[c.date]) busyDays[c.date] = `${c.bandName} · ${c.city || c.venue || "bolo"}`;
  });

  return {
    token: row.id, workspaceId: row.workspace_id, name: row.person_name, clerkUserId: account, username,
    photoFileId: row.photo_file_id, bio: row.bio || "", igHandle: row.ig_handle || "", phone: contact("phone"), email: contact("email"),
    hiddenBands, hiddenSongs, allBandIds, concerts, songs, availability, busyDays,
    ...sheet(visible),
    ...(secret.length ? { hiddenGroups: { bands: hBands, crewRoles: hCrew, counts: hCounts } } : {}),
    ...(elsewhere ? { share: sheet(visible.filter((x) => x.band.workspace_id === row.workspace_id)) } : {}),
  };
}

// El que rep qui obre l'enllaç i no és la persona ni qui porta l'agència. Es tria camp
// per camp: el que no és en aquesta llista no surt del servidor (telèfon, correu,
// permisos, grups amagats, bolos, cançons, dies ocupats ni l'identificador del compte).
export function publicProfile(d: PersonProfileData): PersonProfileData {
  return {
    token: d.token, workspaceId: "", name: d.name, clerkUserId: d.clerkUserId ? "compte" : null, // només per a la marca de verificat
    username: d.username, photoFileId: d.photoFileId, bio: d.bio, igHandle: d.igHandle, phone: "", email: "",
    hiddenBands: [], hiddenSongs: [], allBandIds: [], concerts: [], songs: [], availability: {}, busyDays: {},
    bands: d.bands.map(({ id, name, logo, color1, color2, instruments, role }) => ({ id, name, logo, color1, color2, instruments, role })),
    crewRoles: d.crewRoles.map(({ bandId, bandName, logo, color1, color2, role }) => ({ bandId, bandName, logo, color1, color2, role })),
    instruments: d.instruments,
    counts: Object.fromEntries(Object.entries(d.counts).map(([id, { done, rehearsals }]) => [id, { done, rehearsals }])),
    totalConcerts: d.totalConcerts, since: d.since,
  };
}

// El perfil tal com li toca a qui el mira. La persona mateixa i qui porta l'agència ho reben
// tot; un company de grup, a més del que és públic, el contacte que ja veu a Equip i quants
// bolos hi ha a la vista als grups on són tots dos (sense dates ni llocs); la resta, el públic.
export async function profileFor(token: string, me: { clerkUserId: string; role: string; workspaceId: string | null } | null): Promise<{ data: PersonProfileData; isOwner: boolean; isManager: boolean } | null> {
  const data = await getPersonProfileData(token, me?.clerkUserId);
  if (!data) return null;
  const isOwner = !!me && !!data.clerkUserId && me.clerkUserId === data.clerkUserId;
  const isManager = !!me && me.role === "manager" && me.workspaceId === data.workspaceId;
  if (isOwner || isManager) return { data, isOwner, isManager };
  const out = publicProfile(data);
  if (!me) return { data: out, isOwner, isManager };

  const shared = (await db().query(
    "select b.id, b.workspace_id, b.name, b.members, b.crew, b.backups, bm.member_name as me from band_members bm join bands b on b.id = bm.band_id where bm.clerk_user_id=$1 and b.workspace_id=$2",
    [me.clerkUserId, data.workspaceId]
  )).rows as (BandRow & { me: string })[];
  const links = (await db().query("select band_id, clerk_user_id, member_name from band_members where band_id = any($1)", [shared.map((b) => b.id)])).rows as LinkRow[];
  const together = bandsOf({ name: data.name, clerkUserId: data.clerkUserId }, shared, links);
  const entries = [...together.map((x) => named(x.band.members, x.name) || named(x.band.crew, x.name)), ...shared.map((b) => named(b.backups, data.name))];
  out.phone = entries.find((p) => p?.phone)?.phone || "";
  out.email = entries.find((p) => p?.email)?.email || "";
  together.forEach(({ band }) => {
    const n = data.counts[band.id];
    if (n && permsIn(band, (band as BandRow & { me: string }).me).seeAllEvents) out.counts[band.id] = { ...n };
  });
  return { data: out, isOwner, isManager };
}
