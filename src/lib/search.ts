import "server-only";
import { db } from "./db";
import { getProfile, hasBandMembership } from "./current-user";
import { getViewMode } from "./view-mode";
import { memberPerms } from "./perms";
import { normalize } from "./text";
import { bareEvent } from "./event-kind";
import { capitalize, formatDate, formatDateWeekdayAbbr } from "./format";
import type { Person } from "./types";

// La cerca general de la capçalera (Ctrl+K, /api/cerca): una sola consulta de
// només lectura quan algú escriu, i només el que aquell usuari pot veure a
// l'app — el gestor, els grups que té visibles del seu workspace; el músic,
// els grups on toca i els esdeveniments on està convocat (les mateixes regles
// que lib/data.ts i lib/artist-data.ts). Les pantalles les busca el navegador.

export type FoundKind = "bolo" | "grup" | "persona" | "contacte" | "canco" | "factura";

export type Found = {
  kind: FoundKind;
  id: string;
  title: string;
  detail: string;
  href: string;
  status?: { text: string; tone: "ok" | "bad" | "plain" };
  // La pàgina de href mostra el grup triat a la cookie escenari_band (vegeu
  // selectBand a AppShell): cal posar-hi aquest grup abans de navegar-hi.
  bandId?: string;
};

export type SearchWho =
  // Àrea de gestió: el workspace i els grups visibles (null = tots, com
  // visibleBandIds a lib/current-user).
  | { view: "manager"; clerkUserId: string; workspaceId: string; visibleBandIds: string[] | null }
  // Àrea de músic: els seus grups surten de band_members a la mateixa
  // consulta; aquí només hi ha el que depèn dels permisos de cada grup.
  | { view: "artist"; clerkUserId: string; seeAllBandIds: string[]; contactsWorkspaceId: string | null };

// Quina àrea veu qui busca, com decideixen requireManager / requireArtist,
// però sense redirigir: sense perfil (o sense nom d'usuari) no hi ha cerca.
export async function currentSearchWho(): Promise<SearchWho | null> {
  const profile = await getProfile();
  if (!profile || !profile.username) return null;
  // La regla de requireManager: un gestor és a la vista de músic només si l'ha
  // triada i toca en algun grup (si no, la cookie es queda i ell, a la de gestió).
  const artistView = (await getViewMode()) === "artist" && (await hasBandMembership(profile.clerkUserId));
  if (profile.role === "manager" && profile.workspaceId && !artistView) {
    return {
      view: "manager",
      clerkUserId: profile.clerkUserId,
      workspaceId: profile.workspaceId,
      // La regla de visibleBandIds, sobre el perfil que ja tenim (fora d'una
      // pàgina, el cache() de React no estalvia la segona consulta).
      visibleBandIds: profile.viewAllGroups ? null : profile.assignedBandIds,
    };
  }
  // Els permisos del músic a cada grup (memberPerms, com getArtistConcertsFull
  // i /artista/contactes): "Veure tots els esdeveniments" i "Contactes".
  const { rows } = await db().query(
    `select b.id, b.workspace_id, b.members, b.crew, bm.member_name
     from band_members bm join bands b on b.id = bm.band_id
     where bm.clerk_user_id = $1
     order by b.name`,
    [profile.clerkUserId],
  );
  const groups = rows.map((r) => ({
    id: r.id as string,
    workspaceId: r.workspace_id as string,
    perms: memberPerms(personNamed(r.members, r.crew, r.member_name)),
  }));
  // Com /artista/contactes: amb el permís a algun grup (o si també és
  // gestor), els contactes del workspace del primer grup.
  const contacts = groups.length > 0 && (profile.role === "manager" || groups.some((g) => g.perms.contacts));
  return {
    view: "artist",
    clerkUserId: profile.clerkUserId,
    seeAllBandIds: groups.filter((g) => g.perms.seeAllEvents).map((g) => g.id),
    contactsWorkspaceId: contacts ? groups[0].workspaceId : null,
  };
}

// Músic o crew amb aquest nom (primer els músics), com permsForMember.
function personNamed(members: unknown, crew: unknown, name: string): Person | null {
  const n = normalize(name);
  const people = [...(Array.isArray(members) ? members : []), ...(Array.isArray(crew) ? crew : [])] as Person[];
  return people.find((p) => normalize(p?.name || "") === n) || null;
}

// ── Text ──────────────────────────────────────────────────────────────────

// Sense accents ni majúscules als dos costats: la base de dades no té
// l'extensió unaccent, així que es fa amb translate(), que és del nucli de
// Postgres. "·" s'esborra (col·la = colla) i l'apòstrof tipogràfic passa a
// recte. Les majúscules accentuades hi són per si lower() no les toca.
const ACCENTED = "àáâäãåèéêëìíîïòóôöõùúûüçñŀ";
const PLAIN = "aaaaaaeeeeiiiiooooouuuucnl";
const FOLD_FROM = ACCENTED + ACCENTED.toUpperCase() + "’·";
const FOLD_TO = PLAIN + PLAIN + "'";
const FOLD = new Map([...FOLD_FROM].map((c, i) => [c, FOLD_TO[i] ?? ""]));

function fold(s: string): string {
  return [...s.normalize("NFC").toLowerCase()].map((c) => FOLD.get(c) ?? c).join("");
}

// Cada paraula ha de sortir en algun dels camps (en qualsevol ordre): "sopa
// girona" troba el bolo del grup Sopa a Girona. %, _ i \ es busquen tal qual.
function patterns(text: string): string[] {
  const words = [...new Set(fold(text).split(/\s+/).filter(Boolean))].slice(0, 6);
  return words.map((w) => `%${w.replace(/[\\%_]/g, (c) => "\\" + c)}%`);
}

// ── Consulta ──────────────────────────────────────────────────────────────

// $1 paraules (text[]), $2/$3 la taula de translate(), $4 l'usuari, i a
// partir de $5 el que toca a cada àrea. Les columnes són sempre les mateixes:
// kind, id, n (ordre dins el tipus), title, sub, band_id, band_name, day,
// state, a, b, ref — què vol dir cadascuna depèn del tipus (vegeu toFound).
const matches = (...fields: string[]) =>
  `translate(lower(concat_ws(' ', ${fields.join(", ")})), $2, $3) like all ($1::text[])`;

const LIMIT: Record<FoundKind, number> = { bolo: 6, grup: 3, persona: 4, contacte: 4, canco: 4, factura: 4 };

// Primer els propers (el més aviat primer), després els passats (el més recent).
const EVENT_ORDER = "c.date < current_date, case when c.date >= current_date then c.date end, c.date desc";

// Músics i crew dels grups de la CTE "g" (bandRoster: un cop per nom), amb el
// paper o, si no en té, els instruments.
const people = (g: string) => `
people as (
  select g.id as band_id, g.name as band_name, trim(p.v->>'name') as name, nullif(trim(p.v->>'role'), '') as role,
         (select string_agg(i.v, ', ') from jsonb_array_elements_text(
            case when jsonb_typeof(p.v->'instruments') = 'array' then p.v->'instruments' else '[]'::jsonb end) as i(v)) as instruments
  from ${g} g
  cross join lateral jsonb_array_elements(
    (case when jsonb_typeof(g.members) = 'array' then g.members else '[]'::jsonb end) ||
    (case when jsonb_typeof(g.crew) = 'array' then g.crew else '[]'::jsonb end)) as p(v)
  where coalesce(trim(p.v->>'name'), '') <> ''
),
found_people as (
  select lower(name) as key, min(name) as name,
         string_agg(distinct coalesce(role, instruments), ', ') as what,
         (array_agg(band_id order by band_name))[1] as band_id,
         string_agg(distinct band_name, ', ') as band_names,
         row_number() over (order by lower(min(name))) as n
  from people
  where ${matches("name", "role", "instruments")}
  group by lower(name)
  order by n limit ${LIMIT.persona}
)`;

// Els contactes del workspace ($ws), sense els que ja surten com a persona
// (un contacte és únic pel nom dins el workspace, com contacts_ws_name_lower_key).
const contactsBranch = (ws: string) => `
(select 'contacte', k.id, row_number() over (order by lower(k.name)), k.name, nullif(k.role, ''), null, null, null, null,
        nullif(k.company, ''), coalesce(nullif(k.phone, ''), nullif(k.email, '')), null
 from contacts k
 where k.workspace_id = ${ws}
   and ${matches("k.name", "k.company", "k.role", "k.email", "k.phone", "replace(k.phone, ' ', '')")}
   and not exists (select 1 from found_people fp where fp.key = lower(k.name))
 order by 3 limit ${LIMIT.contacte})`;

const songsBranch = (g: string) => `
(select 'canco', s.id, row_number() over (order by lower(s.title)), s.title, nullif(s.artist, ''), s.band_id, g.name, null, null, null, null, null
 from my_songs s left join ${g} g on g.id = s.band_id
 where ${matches("s.title", "s.artist")}
 order by 3 limit ${LIMIT.canco})`;

const groupsBranch = (g: string) => `
(select 'grup', g.id, row_number() over (order by lower(g.name)), g.name,
        jsonb_array_length(case when jsonb_typeof(g.members) = 'array' then g.members else '[]'::jsonb end)::text,
        g.id, g.name, null, null, null, nullif(g.city, ''), null
 from ${g} g
 where ${matches("g.name", "g.city", "g.tags::text")}
 order by 3 limit ${LIMIT.grup})`;

// Gestor: $5 workspace, $6 grups visibles (null = tots). Concerts i factures
// com getConcerts / getInvoices: del workspace, i amb grups assignats, només
// els d'aquests grups. Contactes: tots els del workspace (/contactes).
const MANAGER_SQL = `
with vb as (
  select id, name, city, tags, members, crew from bands
  where workspace_id = $5 and ($6::text[] is null or id = any($6::text[]))
),
my_songs as (
  select s.id, s.title, s.artist, s.band_id from songs s join vb on vb.id = s.band_id
  union all
  select s.id, s.title, s.artist, s.band_id from songs s where s.band_id is null and s.owner_clerk_user_id = $4
),
${people("vb")}
(select 'bolo'::text as kind, c.id, row_number() over (order by ${EVENT_ORDER}) as n, c.festa_entitat as title, c.kind as sub,
        c.band_id, coalesce(vb.name, c.band_name) as band_name, c.date::text as day, c.status as state, c.venue as a, c.city as b, null::text as ref
 from concerts c left join vb on vb.id = c.band_id
 where c.workspace_id = $5 and ($6::text[] is null or vb.id is not null)
   and ${matches("c.festa_entitat", "c.venue", "c.city", "c.address", "coalesce(vb.name, c.band_name)", "c.contact->>'company'", "c.contact->>'name'")}
 order by 3 limit ${LIMIT.bolo})
union all ${groupsBranch("vb")}
union all
(select 'persona', fp.key, fp.n, fp.name, fp.what, fp.band_id, fp.band_names, null, null, null, null, pr.id
 from found_people fp left join person_profiles pr on pr.workspace_id = $5 and lower(pr.person_name) = fp.key)
union all ${contactsBranch("$5")}
union all ${songsBranch("vb")}
union all
(select 'factura', i.id, row_number() over (order by i.issue_date desc, i.id desc), i.id, nullif(i.client, ''),
        c.band_id, coalesce(vb.name, nullif(i.band_name, '')), i.issue_date::text, i.state, i.concert_id, null, null
 from invoices i left join concerts c on c.id = i.concert_id left join vb on vb.id = c.band_id
 where i.workspace_id = $5 and ($6::text[] is null or vb.id is not null)
   and ${matches("i.id", "i.client")}
 order by 3 limit ${LIMIT.factura})`;

// Músic: els grups de band_members ($4), $5 els grups on té "Veure tots els
// esdeveniments", $6 el workspace dels contactes (null = no en veu). Els
// esdeveniments, amb la convocatòria de getArtistConcertsFull (la mateixa que
// comprova la fitxa); només pels camps que la seva fitxa li ensenya.
const ARTIST_SQL = `
with mb as (
  select b.id, b.name, b.city, b.tags, b.members, b.crew, bm.member_name
  from band_members bm join bands b on b.id = bm.band_id
  where bm.clerk_user_id = $4
),
my_songs as (
  select s.id, s.title, s.artist, s.band_id from songs s join mb on mb.id = s.band_id
  union all
  select s.id, s.title, s.artist, s.band_id from songs s where s.band_id is null and s.owner_clerk_user_id = $4
),
${people("mb")}
(select 'bolo'::text as kind, c.id, row_number() over (order by ${EVENT_ORDER}) as n, c.festa_entitat as title, c.kind as sub,
        c.band_id, mb.name as band_name, c.date::text as day, c.status as state, c.venue as a, c.city as b, null::text as ref
 from concerts c join mb on mb.id = c.band_id
 where ((coalesce(c.kind, 'bolo') = 'bolo'
         and coalesce((c.convocatoria_excluded->>mb.member_name)::boolean, false) = false)
        or (coalesce(c.kind, 'bolo') <> 'bolo'
            and (jsonb_array_length(coalesce(c.invited, '[]'::jsonb)) = 0 or c.invited ? mb.member_name))
        or c.band_id = any($5::text[]))
   and ${matches("c.festa_entitat", "c.venue", "c.city", "c.address", "mb.name")}
 order by 3 limit ${LIMIT.bolo})
union all ${groupsBranch("mb")}
union all
(select 'persona', fp.key, fp.n, fp.name, fp.what, fp.band_id, fp.band_names, null, null, null, null, null
 from found_people fp)
union all ${contactsBranch("$6::text")}
union all ${songsBranch("mb")}`;

type Row = {
  kind: FoundKind; id: string; n: string | number; title: string | null; sub: string | null;
  band_id: string | null; band_name: string | null; day: string | null; state: string | null;
  a: string | null; b: string | null; ref: string | null;
};

const ORDER: FoundKind[] = ["bolo", "grup", "persona", "contacte", "canco", "factura"];

export async function searchAll(q: string, who: SearchWho): Promise<Found[]> {
  const text = q.trim().slice(0, 80);
  if (text.length < 2) return [];
  const words = patterns(text);
  if (!words.length) return [];
  const { rows } = who.view === "manager"
    ? await db().query(MANAGER_SQL, [words, FOLD_FROM, FOLD_TO, who.clerkUserId, who.workspaceId, who.visibleBandIds])
    : await db().query(ARTIST_SQL, [words, FOLD_FROM, FOLD_TO, who.clerkUserId, who.seeAllBandIds, who.contactsWorkspaceId]);
  return (rows as Row[])
    .sort((x, y) => ORDER.indexOf(x.kind) - ORDER.indexOf(y.kind) || Number(x.n) - Number(y.n))
    .map((r) => toFound(r, who.view));
}

// ── Com es mostra cada cosa ───────────────────────────────────────────────

const join = (parts: (string | null | undefined)[], sep = " · ") => parts.map((p) => (p || "").trim()).filter(Boolean).join(sep);

const EVENT_STATUS: Record<string, "ok" | "bad" | "plain"> = { confirmat: "ok", pendent: "plain", reservat: "plain", "cancel·lat": "bad" };
const INVOICE_STATUS: Record<string, { text: string; tone: "ok" | "bad" | "plain" }> = {
  pagada: { text: "Pagada", tone: "ok" },
  pendent: { text: "Pendent", tone: "plain" },
  "vençuda": { text: "Vençuda", tone: "bad" },
};

function toFound(r: Row, view: SearchWho["view"]): Found {
  const mgr = view === "manager";
  const base = mgr ? "" : "/artista";
  const id = r.id;
  switch (r.kind) {
    case "bolo": {
      // Títol: la festa / entitat (o el títol de l'assaig); si no en té, el
      // tipus (si no és un bolo), el lloc o la població.
      const kind = r.sub && r.sub !== "bolo" ? capitalize(bareEvent(r.sub)) : "";
      const venue = (r.a || "").trim();
      const town = (r.b || "").split(",")[0].trim();
      const title = (r.title || "").trim() || kind || venue || town || "Bolo";
      return {
        kind: "bolo",
        id,
        title,
        detail: join([
          r.day ? formatDateWeekdayAbbr(r.day) : "",
          kind !== title ? kind : "",
          r.band_name,
          join([venue, town].filter((p) => p !== title), ", "),
        ]),
        href: `${base}/concerts/${encodeURIComponent(id)}`,
        status: r.state ? { text: capitalize(r.state), tone: EVENT_STATUS[r.state] || "plain" } : undefined,
      };
    }
    case "grup": {
      const count = Number(r.sub) || 0;
      return {
        kind: "grup",
        id,
        title: r.title || "",
        detail: join([r.b, count ? `${count} ${count === 1 ? "músic" : "músics"}` : ""]),
        href: `${base}/grup`,
        bandId: id,
      };
    }
    case "persona":
      // El gestor obre el perfil de la persona, si ja en té (com des de
      // l'equip del grup); si no, i per al músic, l'equip del seu grup.
      return r.ref && mgr
        ? { kind: "persona", id, title: r.title || "", detail: join([r.sub, r.band_name]), href: `/p/${encodeURIComponent(r.ref)}` }
        : { kind: "persona", id, title: r.title || "", detail: join([r.sub, r.band_name]), href: `${base}/grup?tab=equip`, bandId: r.band_id || undefined };
    case "contacte":
      return {
        kind: "contacte",
        id,
        title: r.title || "",
        detail: join([r.sub, r.a, r.b]),
        href: `${base}/contactes?contacte=${encodeURIComponent(id)}`,
      };
    case "canco":
      return {
        kind: "canco",
        id,
        title: r.title || "",
        detail: join([r.sub, r.band_id ? r.band_name : "Les meves cançons"]),
        href: `/canco/${encodeURIComponent(id)}`,
        bandId: r.band_id || undefined,
      };
    case "factura":
      return {
        kind: "factura",
        id,
        title: `Factura ${id}`,
        detail: join([r.sub, r.band_name, r.day ? formatDate(r.day) : ""]),
        href: `/facturacio?factura=${encodeURIComponent(id)}`,
        status: r.state ? INVOICE_STATUS[r.state] : undefined,
      };
  }
}
