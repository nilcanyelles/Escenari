import { riderIdsOf } from "@/lib/rider-ids";
import { db } from "./db";
import { normalizeContact, type Person } from "./types";
import { normalize } from "./text";
import { memberPerms } from "./perms";

export type ArtistBand = {
  id: string;
  name: string;
  city: string;
  logo: string;
  color1: string;
  color2: string;
  memberCount: number;
  memberName: string;
};

export type ArtistGig = {
  id: string;
  date: string;
  time: string;
  venue: string;
  city: string;
  festaEntitat: string;
  status: "confirmat" | "pendent" | "cancel·lat";
  bandId: string;
  bandName: string;
  bandLogo: string;
  color1: string;
  color2: string;
  myAttendance: "yes" | "no" | null;
  mySubstitute: string;
  myNoSubstitute: boolean;
  bandBackups: { name: string; instruments: string[] }[];
  amount: number | null; // només si el gestor ha activat "els membres veuen el caixet"
};

export type PendingInvitation = {
  id: string;
  bandId: string;
  bandName: string;
  bandLogo: string;
  color1: string;
  color2: string;
  managerName: string;
};

function toDateStr(d: Date | string): string {
  if (typeof d === "string") return d.slice(0, 10);
  // Un Date d'una columna "date" de Postgres representa mitjanit LOCAL
  // d'aquell dia — amb toISOString() (que sempre passa a UTC) es podia
  // desplaçar un dia enrere segons la zona horària del servidor.
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

export async function getArtistBands(clerkUserId: string): Promise<ArtistBand[]> {
  const { rows } = await db().query(
    `select b.id, b.name, b.city, b.logo, b.color1, b.color2,
            jsonb_array_length(b.members) as member_count, bm.member_name
     from band_members bm
     join bands b on b.id = bm.band_id
     where bm.clerk_user_id = $1
     order by b.name`,
    [clerkUserId]
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    city: r.city,
    logo: r.logo,
    color1: r.color1,
    color2: r.color2,
    memberCount: Number(r.member_count) || 0,
    memberName: r.member_name,
  }));
}

export async function getArtistGigs(clerkUserId: string): Promise<ArtistGig[]> {
  const { rows } = await db().query(
    `select c.id, c.date, c.time, c.venue, c.city, c.festa_entitat, c.status,
            c.attendance, c.substitutes, c.no_substitute, c.amount, c.kind, c.invited, bm.member_name,
            b.id as band_id, b.name as band_name, b.logo, b.color1, b.color2, b.backups, b.show_fees
     from concerts c
     join band_members bm on bm.band_id = c.band_id and bm.clerk_user_id = $1
     join bands b on b.id = c.band_id
     where c.status <> 'cancel·lat'
       and ((coalesce(c.kind, 'bolo') = 'bolo' and coalesce((c.convocatoria_excluded->>bm.member_name)::boolean, false) = false)
            or jsonb_array_length(coalesce(c.invited, '[]'::jsonb)) = 0
            or c.invited ? bm.member_name)
     order by c.date, c.time`,
    [clerkUserId]
  );
  return rows.map((r) => {
    const att = (r.attendance || {})[r.member_name];
    return {
      id: r.id,
      date: toDateStr(r.date),
      time: r.time,
      venue: r.venue,
      city: r.city,
      festaEntitat: r.festa_entitat,
      status: r.status,
      bandId: r.band_id,
      bandName: r.band_name,
      bandLogo: r.logo,
      color1: r.color1,
      color2: r.color2,
      myAttendance: att === "yes" || att === "no" ? att : null,
      mySubstitute: (r.substitutes || {})[r.member_name] || "",
      myNoSubstitute: !!(r.no_substitute || {})[r.member_name],
      bandBackups: (r.backups || []).map((b: { name?: string; instruments?: string[] }) => ({ name: b.name || "", instruments: b.instruments || [] })),
      amount: r.show_fees ? r.amount : null,
    };
  });
}

// Grups complets (forma Band) on l'usuari és membre — per reutilitzar les
// vistes del gestor (calendari, grup, concerts) dins l'àrea d'artista.
export async function getArtistBandsFull(clerkUserId: string): Promise<import("./types").Band[]> {
  const { rows } = await db().query(
    `select b.* from band_members bm join bands b on b.id = bm.band_id
     where bm.clerk_user_id = $1 order by b.name`,
    [clerkUserId]
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    city: r.city,
    rate: r.rate,
    contact: r.contact,
    phone: r.phone,
    tags: r.tags,
    members: r.members,
    crew: r.crew,
    joinCode: r.join_code,
    joinCodeActive: r.join_code_active,
    logo: r.logo,
    color1: r.color1,
    color2: r.color2,
    backups: r.backups || [],
    showFees: !!r.show_fees,
    coverUrl: r.cover_url || "",
    logoAspect: r.logo_aspect || "1:1",
    coverPos: r.cover_pos || "50% 50%",
    socialLinks: r.social_links || {},
    socialStats: r.social_stats || {},
    socialTracking: r.social_tracking || {},
    publicToken: r.public_token || "",
    bio: r.bio || "",
    vehicles: r.vehicles || [],
    defaultRouteSheet: r.default_route_sheet || null,
  }));
}

// Concerts complets (forma Concert) dels grups on l'usuari és membre, per a
// les vistes de calendari i llistat de l'àrea d'artista. Amaga els diners:
// amount es posa a 0 tret que el grup mostri caixets, i respecta els convidats
// dels esdeveniments que no són bolos.
// "monthsBack": vegeu getConcerts a data.ts — mateix estalvi per a la
// pestanya "Concerts" del músic, sense tocar la resta de pantalles que
// segueixen fent servir aquesta mateixa funció sense l'opció (calendari,
// estadístiques...).
export async function getArtistConcertsFull(clerkUserId: string, opts?: { monthsBack?: number }): Promise<import("./types").Concert[]> {
  // Grups on té el permís "Veure tots els esdeveniments": hi veu també els
  // bolos, assajos, reunions i altres als quals no estigui convocat
  // (bypass del filtre de convocatòria de sota).
  const links = (await db().query(
    "select band_id, member_name from band_members where clerk_user_id=$1", [clerkUserId]
  )).rows;
  let bypassBandIds: string[] = [];
  if (links.length) {
    const bandRows = (await db().query(
      "select id, members, crew from bands where id = any($1::text[])",
      [links.map((l) => l.band_id)]
    )).rows;
    bypassBandIds = bandRows
      .filter((b) => {
        const link = links.find((l) => l.band_id === b.id);
        if (!link) return false;
        const people: Person[] = [...(b.members || []), ...(b.crew || [])];
        const me = people.find((p) => normalize(p.name) === normalize(link.member_name)) || null;
        return memberPerms(me).seeAllEvents;
      })
      .map((b) => b.id);
  }

  const { rows } = await db().query(
    `select c.*, b.show_fees, bm.member_name
     from concerts c
     join band_members bm on bm.band_id = c.band_id and bm.clerk_user_id = $1
     join bands b on b.id = c.band_id
     where (
            -- Bolo: convocat per defecte, tret que el gestor l'hagi tret
            -- explícitament de la convocatòria (convocatoria_excluded).
            (coalesce(c.kind, 'bolo') = 'bolo'
             and coalesce((c.convocatoria_excluded->>bm.member_name)::boolean, false) = false)
            -- Assaig/reunió/altre: convocat si no s'ha triat ningú concret
            -- (invited buit) o hi surt el seu nom.
            or (coalesce(c.kind, 'bolo') <> 'bolo'
                and (jsonb_array_length(coalesce(c.invited, '[]'::jsonb)) = 0 or c.invited ? bm.member_name))
            or c.band_id = any($3::text[])
            )
       and ($2::int is null or c.date >= (current_date - ($2 || ' months')::interval))
     order by c.date desc`,
    [clerkUserId, opts?.monthsBack ?? null, bypassBandIds]
  );
  return rows.map((r) => ({
    id: r.id,
    date: toDateStr(r.date),
    time: r.time,
    exactTime: r.exact_time || "",
    venue: r.venue,
    city: r.city,
    address: r.address || "",
    festaEntitat: r.festa_entitat,
    bandId: r.band_id,
    bandName: r.band_name,
    tags: r.tags,
    status: r.status,
    paid: !!r.paid,
    amount: r.show_fees ? r.amount : 0,
    attendance: r.attendance,
    substitutes: r.substitutes,
    substituteConfirmed: r.substitute_confirmed || {},
    noSubstitute: r.no_substitute,
    convocatoriaExcluded: r.convocatoria_excluded || {},
    formationId: r.formation_id || null,
    formationAssignments: r.formation_assignments || {},
    personRoles: r.person_roles || undefined,
    clientInvoiceFileId: r.client_invoice_file_id || null,
    setlistHighlights: r.setlist_highlights || {},
    contact: normalizeContact(r.contact),
    routeSheet: r.route_sheet,
    payouts: r.payouts || {},
    riderId: r.rider_id || null,
    riderIds: riderIdsOf(r),
    setlistId: r.setlist_id || null,
    kind: r.kind || "bolo",
    canAnnounce: r.can_announce === "yes" || r.can_announce === "no" ? r.can_announce : "",
    announceAfter: r.announce_after || "",
    ticketType: r.ticket_type === "pagament" ? "pagament" : r.ticket_type === "gratuit" ? "gratuit" : "",
    invited: r.invited || [],
  }));
}

// Token del feed iCal personal de l'usuari.
export async function getFeedToken(clerkUserId: string): Promise<string> {
  const { rows } = await db().query("select feed_token from profiles where clerk_user_id=$1", [clerkUserId]);
  return rows[0]?.feed_token || "";
}

export type OpenBackupSearch = {
  id: string;
  date: string;
  city: string;
  venue: string;
  bandId: string;
  bandName: string;
  bandLogo: string;
  color1: string;
  instruments: string[];
  role: string;
  note: string;
  myApplicationStatus: "pendent" | "acceptada" | "rebutjada" | null;
  isMine: boolean;
};

// Borsa de suplències: cerques obertes de qualsevol grup d'Escenari.
export async function getOpenBackupSearches(clerkUserId: string): Promise<OpenBackupSearch[]> {
  const { rows } = await db().query(
    `select br.id, br.instruments, br.role, br.note, br.member_name,
            c.date, c.city, c.venue,
            b.id as band_id, b.name as band_name, b.logo, b.color1,
            ba.status as my_status,
            exists (select 1 from band_members bm where bm.band_id = br.band_id and bm.clerk_user_id = $1) as is_mine
     from backup_requests br
     join concerts c on c.id = br.concert_id
     join bands b on b.id = br.band_id
     left join backup_applications ba on ba.request_id = br.id and ba.clerk_user_id = $1
     where br.status = 'oberta' and c.date >= current_date
     order by c.date`,
    [clerkUserId]
  );
  return rows.map((r) => ({
    id: r.id,
    date: toDateStr(r.date),
    city: r.city,
    venue: r.venue,
    bandId: r.band_id,
    bandName: r.band_name,
    bandLogo: r.logo,
    color1: r.color1,
    instruments: r.instruments || [],
    role: r.role || "",
    note: r.note || "",
    myApplicationStatus: r.my_status || null,
    isMine: !!r.is_mine,
  }));
}

export async function getPendingInvitations(email: string): Promise<PendingInvitation[]> {
  if (!email) return [];
  const { rows } = await db().query(
    `select i.id, b.id as band_id, b.name as band_name, b.logo, b.color1, b.color2,
            coalesce((select p.name from profiles p
                      where p.workspace_id = b.workspace_id and p.role = 'manager'
                      order by p.created_at limit 1), '') as manager_name
     from invitations i
     join bands b on b.id = i.band_id
     where lower(i.email) = lower($1) and i.status = 'pendent'
     order by i.created_at desc`,
    [email]
  );
  return rows.map((r) => ({
    id: r.id,
    bandId: r.band_id,
    bandName: r.band_name,
    bandLogo: r.logo,
    color1: r.color1,
    color2: r.color2,
    managerName: r.manager_name,
  }));
}
