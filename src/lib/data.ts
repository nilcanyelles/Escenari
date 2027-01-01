import { linkedNames } from "./linked-people";
import { normalize } from "./text";
import { riderIdsOf } from "@/lib/rider-ids";
import { db } from "./db";
import { visibleBandIds } from "./current-user";
import type { Band, Concert, Invoice, CompanyInfo, ClientDetails, Contact } from "./types";
import { normalizeContact } from "./types";
import { dayPending } from "@/lib/route-sheet";

function toDateStr(d: Date | string): string {
  if (typeof d === "string") return d.slice(0, 10);
  // Un Date d'una columna "date" de Postgres representa mitjanit LOCAL
  // d'aquell dia — amb toISOString() (que sempre passa a UTC) es podia
  // desplaçar un dia enrere segons la zona horària del servidor.
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// Els gestors que només tenen alguns grups assignats veuen només aquests
// (i els seus concerts i factures) a tota l'app.
export async function getBands(workspaceId: string): Promise<Band[]> {
  const [{ rows: allRows }, scope] = await Promise.all([
    db().query("select * from bands where workspace_id=$1 order by name", [workspaceId]),
    visibleBandIds(),
  ]);
  const rows = scope ? allRows.filter((r) => scope.has(r.id)) : allRows;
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
    coverUrl: r.cover_url || "",
    logoAspect: r.logo_aspect || "1:1",
    coverPos: r.cover_pos || "50% 50%",
    vehicles: r.vehicles || [],
    defaultRouteSheet: r.default_route_sheet || null,
    socialLinks: r.social_links || {},
    socialStats: r.social_stats || {},
    socialTracking: r.social_tracking || {},
    bio: r.bio || "",
    activeSince: r.active_since || "",
    agencyPct: r.agency_pct,
  }));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapConcertRow(r: any): Concert {
  return {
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
    amount: r.amount,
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
    agencyAssumesExpenses: r.agency_assumes_expenses !== false,
    agencyPct: r.agency_pct ?? 20,
    posterSchedule: r.poster_schedule || null,
    riderId: r.rider_id || null,
    riderIds: riderIdsOf(r),
    setlistId: r.setlist_id || null,
    kind: r.kind || "bolo",
    canAnnounce: r.can_announce === "yes" || r.can_announce === "no" ? r.can_announce : "",
    announceAfter: r.announce_after || "",
    ticketType: r.ticket_type === "pagament" ? "pagament" : r.ticket_type === "gratuit" ? "gratuit" : "",
    invited: r.invited || [],
    attToken: r.att_token || "",
    contract: r.contract || null,
    contractToken: r.contract_token || "",
  };
}

// "monthsBack": si es dona, només carrega concerts des d'aquests mesos
// enrere ençà (els futurs sempre hi entren, siguin quan siguin) — la
// pestanya "Concerts" ho fa servir per no haver de transmetre tot
// l'historial (que pot pesar molts MB en un workspace amb anys d'ús) cada
// vegada que s'hi entra; un botó "Carrega tot l'historial" hi demana la
// llista sencera quan de veres cal buscar-hi enrere.
export async function getConcerts(workspaceId: string, opts?: { monthsBack?: number }): Promise<Concert[]> {
  const sql = opts?.monthsBack
    ? "select * from concerts where workspace_id=$1 and date >= (current_date - ($2 || ' months')::interval) order by date desc"
    : "select * from concerts where workspace_id=$1 order by date desc";
  const params = opts?.monthsBack ? [workspaceId, opts.monthsBack] : [workspaceId];
  const [{ rows: allRows }, scope] = await Promise.all([
    db().query(sql, params),
    visibleBandIds(),
  ]);
  const rows = scope ? allRows.filter((r) => scope.has(r.band_id)) : allRows;
  return rows.map(mapConcertRow);
}

// Un sol concert per id — la fitxa el fa servir en comptes de demanar tot
// l'historial del workspace només per fer-hi un .find() (vegeu getConcerts).
export async function getConcertById(workspaceId: string, id: string): Promise<Concert | null> {
  const [{ rows }, scope] = await Promise.all([
    db().query("select * from concerts where id=$1 and workspace_id=$2", [id, workspaceId]),
    visibleBandIds(),
  ]);
  const r = rows[0];
  if (!r) return null;
  if (scope && !scope.has(r.band_id)) return null;
  return mapConcertRow(r);
}

// Altres esdeveniments del mateix dia i hora (per detectar coincidències de
// convocatòria) — consulta acotada a aquella data, no tot l'historial. Els que
// encara no tenen el dia decidit no hi compten: la data que porten és provisional.
export async function getConcertsOnDate(workspaceId: string, date: string, excludeId: string): Promise<Concert[]> {
  const [{ rows: allRows }, scope] = await Promise.all([
    db().query("select * from concerts where workspace_id=$1 and date=$2 and id<>$3 and status<>'cancel·lat'", [workspaceId, date, excludeId]),
    visibleBandIds(),
  ]);
  const rows = scope ? allRows.filter((r) => scope.has(r.band_id)) : allRows;
  return rows.map(mapConcertRow).filter((c) => !dayPending(c));
}

// Historial d'un recinte concret (per a la fitxa del concert) — acotat pel
// nom del recinte, no tot l'historial del workspace.
export async function getVenueHistory(workspaceId: string, venue: string, excludeId: string, opts?: { bandId?: string; limit?: number }): Promise<Concert[]> {
  const venueKey = venue.trim();
  if (!venueKey) return [];
  const limit = opts?.limit ?? 8;
  const sql = opts?.bandId
    ? `select * from concerts where workspace_id=$1 and lower(venue)=lower($2) and id<>$3 and status<>'cancel·lat' and band_id=$5
       order by date desc limit $4`
    : `select * from concerts where workspace_id=$1 and lower(venue)=lower($2) and id<>$3 and status<>'cancel·lat'
       order by date desc limit $4`;
  const params = opts?.bandId ? [workspaceId, venueKey, excludeId, limit, opts.bandId] : [workspaceId, venueKey, excludeId, limit];
  const { rows } = await db().query(sql, params);
  return rows.map(mapConcertRow);
}

// Historial de bolos amb el mateix client (empresa del contacte), per al
// bloc "Client" de Despeses i facturació — a diferència de getVenueHistory,
// SÍ inclou els cancel·lats (es mostren amb la seva etiqueta, no s'amaguen).
export async function getClientHistory(workspaceId: string, company: string, excludeId: string, opts?: { bandId?: string; limit?: number }): Promise<Concert[]> {
  const key = company.trim();
  if (!key) return [];
  const limit = opts?.limit ?? 10;
  const sql = opts?.bandId
    ? `select * from concerts where workspace_id=$1 and lower(contact->>'company')=lower($2) and id<>$3 and band_id=$5
       order by date desc limit $4`
    : `select * from concerts where workspace_id=$1 and lower(contact->>'company')=lower($2) and id<>$3
       order by date desc limit $4`;
  const params = opts?.bandId ? [workspaceId, key, excludeId, limit, opts.bandId] : [workspaceId, key, excludeId, limit];
  const { rows } = await db().query(sql, params);
  return rows.map(mapConcertRow);
}

export async function getClientDetails(workspaceId: string): Promise<Record<string, ClientDetails>> {
  const { rows } = await db().query(
    "select client_name, cif, nom, address from client_details where workspace_id=$1",
    [workspaceId]
  );
  const map: Record<string, ClientDetails> = {};
  rows.forEach((r) => { map[r.client_name] = { clientName: r.client_name, cif: r.cif, nom: r.nom, address: r.address }; });
  return map;
}

export async function getCompanyInfo(workspaceId: string): Promise<CompanyInfo> {
  const { rows } = await db().query(
    "select nom, cif, address, iban, iva_rate, irpf_rate from company_info where workspace_id=$1",
    [workspaceId]
  );
  const r = rows[0];
  if (!r) return { nom: "Escenari", cif: "", address: "", iban: "", ivaRate: 21, irpfRate: 0 };
  return { nom: r.nom, cif: r.cif, address: r.address, iban: r.iban, ivaRate: Number(r.iva_rate) || 21, irpfRate: Number(r.irpf_rate) || 0 };
}

export async function getContacts(workspaceId: string): Promise<Contact[]> {
  const [{ rows }, linked] = await Promise.all([db().query("select * from contacts where workspace_id=$1 order by name", [workspaceId]), linkedNames(workspaceId)]);
  return rows.map((r) => ({
    ...(linked.has(normalize(r.name)) ? { linked: true } : {}),
    id: r.id,
    name: r.name,
    kinds: r.kinds,
    role: r.role,
    phone: r.phone,
    email: r.email,
    company: r.company,
    cif: r.cif,
    address: r.address,
    iban: r.iban,
    notes: r.notes,
  }));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapInvoiceRow(r: any): Invoice {
  return {
    id: r.id,
    concertId: r.concert_id,
    client: r.client,
    bandName: r.band_name,
    issueDate: toDateStr(r.issue_date),
    dueDate: toDateStr(r.due_date),
    amount: r.amount,
    state: r.state,
    baseAmount: r.base_amount || Math.round(r.amount / 1.21),
    ivaRate: Number(r.iva_rate) || 21,
    irpfRate: Number(r.irpf_rate) || 0,
    depositAmount: r.deposit_amount || 0,
    depositPaid: !!r.deposit_paid,
    hash: r.hash || "",
  };
}

// La factura d'UN concert (com a molt n'hi ha una, concert_id és únic) —
// evita demanar totes les factures del workspace per trobar-ne una.
export async function getInvoiceForConcert(workspaceId: string, concertId: string): Promise<Invoice | null> {
  const { rows } = await db().query("select * from invoices where workspace_id=$1 and concert_id=$2", [workspaceId, concertId]);
  return rows[0] ? mapInvoiceRow(rows[0]) : null;
}

export async function getInvoices(workspaceId: string): Promise<Invoice[]> {
  const [{ rows: allRows }, scope] = await Promise.all([
    db().query(
      `select i.*, c.band_id from invoices i left join concerts c on c.id = i.concert_id
       where i.workspace_id=$1 order by i.issue_date desc`,
      [workspaceId]
    ),
    visibleBandIds(),
  ]);
  const rows = scope ? allRows.filter((r) => scope.has(r.band_id)) : allRows;
  return rows.map(mapInvoiceRow);
}
