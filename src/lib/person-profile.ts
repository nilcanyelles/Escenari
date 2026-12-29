import { randomBytes } from "node:crypto";
import { db } from "./db";
import { normalize } from "./text";
import { isConcertOver } from "./format";

export type ProfileBand = {
  id: string;
  name: string;
  logo: string;
  color1: string;
  color2: string;
  instruments: string[];
  role: string;
  perms?: Partial<import("./types").MemberPerms>;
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
  perms?: Partial<import("./types").MemberPerms>;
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

// Permisos de la persona a cada grup on és (músic o crew), per al gestor.
export type ProfileBandPerms = {
  bandId: string;
  bandName: string;
  logo: string;
  color1: string;
  roleText: string;
  perms: Partial<import("./types").MemberPerms>;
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
  bandPerms: ProfileBandPerms[]; // tots els grups (per al gestor)
  instruments: string[];
  concerts: ProfileConcert[];  // dels grups visibles
  songs: ProfileSong[];        // totes les dels grups visibles (amb "hidden")
  counts: Record<string, ProfileCounts>; // per grup visible
  totalConcerts: number;
  since: string | null;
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

export async function getPersonProfileData(token: string): Promise<PersonProfileData | null> {
  const pool = db();
  const row = (await pool.query("select * from person_profiles where id=$1", [token])).rows[0];
  if (!row) return null;

  const nameKey = normalize(row.person_name);
  const hiddenBands: string[] = row.hidden_bands || [];
  const hiddenSongs: string[] = row.hidden_songs || [];

  // Una persona pot ser músic, de l'equip tècnic, o totes dues coses (a
  // vegades en grups diferents) — es busca a totes dues llistes per separat.
  const bandsRows = (await pool.query("select * from bands where workspace_id=$1", [row.workspace_id])).rows;
  const memberBands = bandsRows.filter((b) =>
    (b.members || []).some((m: { name: string }) => normalize(m.name) === nameKey)
  );
  const crewBands = bandsRows.filter((b) =>
    (b.crew || []).some((m: { name: string }) => normalize(m.name) === nameKey)
  );
  const allBandsInvolved = Array.from(new Map([...memberBands, ...crewBands].map((b) => [b.id, b])).values());
  const allBandIds = allBandsInvolved.map((b) => ({ id: b.id, name: b.name }));
  // Permisos a tots els grups (també els amagats del perfil públic): el
  // gestor els edita des d'aquí mateix.
  const bandPerms: ProfileBandPerms[] = allBandsInvolved.map((b) => {
    const asMember = (b.members || []).find((m: { name: string }) => normalize(m.name) === nameKey);
    const asCrew = (b.crew || []).find((m: { name: string }) => normalize(m.name) === nameKey);
    const me = asMember || asCrew;
    const parts = [
      asMember ? (asMember.instruments?.length ? asMember.instruments.join(", ") : asMember.role) : "",
      asCrew ? (asCrew.role || "Crew") : "",
    ].filter(Boolean);
    return {
      bandId: b.id, bandName: b.name, logo: b.logo || "", color1: b.color1 || "",
      roleText: parts.join(" · "), perms: me?.perms || {},
    };
  });
  const visible = memberBands.filter((b) => !hiddenBands.includes(b.id));
  const crewVisible = crewBands.filter((b) => !hiddenBands.includes(b.id));

  // Telèfon i correu: primera dada no buida entre tots els grups (com a
  // músic o com a crew).
  let phone = "";
  let email = "";
  allBandsInvolved.forEach((b) => {
    const me = (b.members || []).find((m: { name: string }) => normalize(m.name) === nameKey) ||
      (b.crew || []).find((m: { name: string }) => normalize(m.name) === nameKey);
    if (me?.phone && !phone) phone = me.phone;
    if (me?.email && !email) email = me.email;
  });

  const instruments: string[] = [];
  const seenIns: Record<string, boolean> = {};
  const bands: ProfileBand[] = visible.map((b) => {
    const me = (b.members || []).find((m: { name: string }) => normalize(m.name) === nameKey);
    const ins: string[] = me?.instruments?.length ? me.instruments : String(me?.role || "").split(/[,/]| i /i).map((s: string) => s.trim()).filter(Boolean);
    ins.forEach((i) => { const k = i.toLowerCase(); if (!seenIns[k]) { seenIns[k] = true; instruments.push(i); } });
    return {
      id: b.id, name: b.name, logo: b.logo || "", color1: b.color1 || "", color2: b.color2 || "",
      instruments: ins, role: me?.role || "",
      perms: me?.perms || {},
    };
  });

  const crewRoles: ProfileCrewRole[] = crewVisible.map((b) => {
    const me = (b.crew || []).find((m: { name: string }) => normalize(m.name) === nameKey);
    return {
      bandId: b.id, bandName: b.name, logo: b.logo || "", color1: b.color1 || "", color2: b.color2 || "",
      role: me?.role || "", perms: me?.perms || {},
    };
  });

  const visibleIds = visible.map((b) => b.id);
  let concerts: ProfileConcert[] = [];
  let songs: ProfileSong[] = [];
  if (visibleIds.length) {
    const cRows = (await pool.query(
      `select id, date, time, city, venue, band_id, band_name, status, kind, attendance from concerts
       where workspace_id=$1 and band_id = any($2) and status <> 'cancel·lat'
       order by date`,
      [row.workspace_id, visibleIds]
    )).rows;
    concerts = cRows.map((c) => {
      const att = Object.entries(c.attendance || {}).find(([n]) => normalize(n) === nameKey)?.[1];
      const band = visible.find((b) => b.id === c.band_id);
      return {
        id: c.id,
        date: toDateStr(c.date),
        time: c.time || "",
        city: c.city,
        venue: c.venue,
        bandId: c.band_id,
        bandName: c.band_name,
        bandColor: band?.color1 || "#8b7bff",
        status: c.status,
        kind: c.kind || "bolo",
        answer: att === "yes" ? "yes" : att === "no" ? "no" : "pending",
      };
    });

    const sRows = (await pool.query(
      `select s.id, s.title, s.artist, s.duration, s.song_key, s.band_id, s.cover_url,
              (select f.id from files f where f.song_id = s.id and f.mime like 'audio%' order by f.created_at limit 1) as audio_id
       from songs s where s.band_id = any($1) order by lower(s.title)`,
      [visibleIds]
    )).rows;
    songs = sRows.map((s) => {
      const band = visible.find((b) => b.id === s.band_id);
      return {
        id: s.id, title: s.title, artist: s.artist, duration: s.duration, songKey: s.song_key,
        bandId: s.band_id, bandName: band?.name || "", bandColor: band?.color1 || "#8b7bff",
        bandLogo: band?.logo || "",
        coverUrl: s.cover_url || "",
        audioFileId: s.audio_id || null,
        hidden: hiddenSongs.includes(s.id),
      };
    });
  }

  // "Concerts fets": només bolos de debò (no assajos ni reunions), que
  // realment ja han passat (isConcertOver, mateix criteri que la pestanya
  // Esdeveniments) i on aquesta persona en concret hi va confirmar
  // assistència — si no, un grup gran on només hi participen alguns membres
  // a cada bolo comptaria bolos d'altres companys com a propis.
  const past = concerts.filter((c) => c.kind === "bolo" && c.answer === "yes" && isConcertOver(c.date, c.time));

  const counts: Record<string, ProfileCounts> = {};
  visibleIds.forEach((id) => {
    const count = (kind: string, over: boolean) => concerts.filter((c) =>
      c.bandId === id && c.kind === kind && isConcertOver(c.date, c.time) === over && (!over || c.answer === "yes")).length;
    counts[id] = { done: count("bolo", true), rehearsals: count("assaig", true), upcoming: count("bolo", false), rehearsalsUpcoming: count("assaig", false) };
  });

  // Disponibilitat (només si té compte) i dies ocupats per bolos.
  const availability: Record<string, boolean> = {};
  let username = "";
  if (row.clerk_user_id) {
    const aRows = (await pool.query(
      "select to_char(day, 'YYYY-MM-DD') as day, available from subs_availability where clerk_user_id=$1",
      [row.clerk_user_id]
    )).rows;
    aRows.forEach((a) => { availability[a.day] = !!a.available; });
    const prof = (await pool.query("select username from profiles where clerk_user_id=$1", [row.clerk_user_id])).rows[0];
    username = prof?.username || "";
  }
  const busyDays: Record<string, string> = {};
  concerts.forEach((c) => {
    if (c.answer === "no" || c.status === "cancel·lat") return;
    if (!busyDays[c.date]) busyDays[c.date] = `${c.bandName} · ${c.city || c.venue || "bolo"}`;
  });

  return {
    token: row.id,
    workspaceId: row.workspace_id,
    name: row.person_name,
    clerkUserId: row.clerk_user_id,
    username,
    photoFileId: row.photo_file_id,
    bio: row.bio || "",
    igHandle: row.ig_handle || "",
    phone,
    email,
    hiddenBands,
    hiddenSongs,
    bands,
    crewRoles,
    allBandIds,
    bandPerms,
    instruments,
    concerts,
    songs,
    counts,
    totalConcerts: past.length,
    since: concerts.length ? concerts[0].date.slice(0, 4) : null,
    availability,
    busyDays,
  };
}

// El que rep qui obre l'enllaç i no és la persona ni qui porta l'agència. Es tria camp
// per camp: el que no és en aquesta llista no surt del servidor (telèfon, correu,
// permisos, grups amagats, bolos, cançons, dies ocupats ni l'identificador del compte).
export function publicProfile(d: PersonProfileData): PersonProfileData {
  return {
    token: d.token, workspaceId: "", name: d.name, clerkUserId: d.clerkUserId ? "compte" : null, // només per a la marca de verificat
    username: d.username, photoFileId: d.photoFileId, bio: d.bio, igHandle: d.igHandle, phone: "", email: "",
    hiddenBands: [], hiddenSongs: [], allBandIds: [], bandPerms: [], concerts: [], songs: [], availability: {}, busyDays: {},
    bands: d.bands.map(({ id, name, logo, color1, color2, instruments, role }) => ({ id, name, logo, color1, color2, instruments, role })),
    crewRoles: d.crewRoles.map(({ bandId, bandName, logo, color1, color2, role }) => ({ bandId, bandName, logo, color1, color2, role })),
    instruments: d.instruments,
    counts: Object.fromEntries(Object.entries(d.counts).map(([id, { done, rehearsals }]) => [id, { done, rehearsals }])),
    totalConcerts: d.totalConcerts, since: d.since,
  };
}
