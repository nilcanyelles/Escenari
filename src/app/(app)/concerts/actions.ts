"use server";

import { repeatDates } from "@/lib/repeat";
import { db } from "@/lib/db";
import { appChanged } from "@/lib/fresh";
import type { Concert } from "@/lib/types";
import { requireAccount, requireManager, requireManagerAction, getProfile, runsBand } from "@/lib/current-user";
import { requireBandAccess, requireConcertAccess } from "@/lib/band-access";
import { syncRouteSheetContactsToContacts } from "@/app/(app)/contactes/actions";
import { getCompanyInfo, getConcerts } from "@/lib/data";
import { scopeConcerts } from "@/lib/band-scope";
import { memberEvents } from "@/lib/events-list";
import { scopeHere } from "@/lib/my-groups-data";
import { googlePlacesAutocomplete, googlePlaceDetails, photonSearch, photonReverseGeocode, resolveVenueFromDetails, geocodePlace } from "@/lib/geo-search";
import { addressFromMapsLink } from "@/lib/maps-link";
import { asCurrency } from "@/lib/format";
import { cleanVenuePoint, currencyOf, isHidden, keepHotelStay, normalizeRouteSheet, type RouteSheet, type RouteSheetDefaults, type VenuePoint } from "@/lib/route-sheet";
import { addHotel, addMeal } from "@/lib/hospitality";
import type { ImportedConcert } from "@/lib/concert-import";
import { geocodeCitiesCached, normalizeForMatch } from "@/lib/geocode";
import { autoCreateShareLinkForConcert } from "@/app/(app)/concerts/share-actions";
import { moveRecipientsWithContact } from "@/lib/share-data";
import { spaceProblem, uploadFileBlob } from "@/lib/blob-storage";
import { contactsForForm } from "@/lib/contacts-data";
import type { SavedContact } from "@/lib/contact-search";
import { deleteUnusedTickets, ticketIds } from "@/lib/trip-tickets";
import type { TripTransport } from "@/lib/trips";
import { bandRoster } from "@/lib/roster";
import { applyCallup, type CallupChange } from "@/lib/callup";
import { normalize } from "@/lib/text";
import { applyGroupMoney } from "@/lib/event-money";

// Utilitats de cerca/geocodificació (Photon, Google Places, Overpass): no
// toquen cap dada d'un workspace concret, són pura consulta a serveis
// externs — hi val qualsevol sessió (gestor o artista, admin d'un grup o
// no), no cal ser gestor.
async function requireSignedIn() {
  const profile = await getProfile();
  if (!profile) throw new Error("Sessió no vàlida");
  return profile;
}

export type SaveConcertInput = {
  id: string | null;
  // Si es dona (p. ex. des de la pàgina de grup d'un músic admin, que
  // sempre sap quin és "el seu" grup), s'edita exactament aquest grup —
  // mai es busca ni es crea per nom, com fa el gestor amb "bandName".
  bandId?: string;
  bandName: string;
  date: string;
  time: string;
  exactTime?: string;
  venue: string;
  city: string;
  address?: string;
  festaEntitat: string;
  dayPending?: boolean; // en crear-lo: ningú no n'ha triat el dia (vegeu RouteSheet.dayPending)
  venuePoint?: VenuePoint | null; // en crear-lo: el punt del recinte, si surt d'un enllaç
  dayChosen?: boolean; // en desar-lo: ara sí, encara que sigui el mateix que ja portava
  // El caixet i la convocatòria, si no s'hi envien, es queden com estan.
  amount?: number;
  status: string;
  attendance?: Record<string, string>;
  substitutes?: Record<string, string>;
  substituteConfirmed?: Record<string, boolean>;
  noSubstitute?: Record<string, boolean>;
  convocatoriaExcluded?: Record<string, boolean>;
  formationId?: string | null;
  formationAssignments?: Record<string, string>;
  contact?: { email: string; name: string; phone: string; company: string };
  canAnnounce?: "yes" | "no" | "";
  announceAfter?: string;
  ticketType?: "gratuit" | "pagament" | "";
  skipDefaults?: boolean;
};

// Sense caràcters ambigus (0/O, 1/I/L).
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function generateJoinCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}

// Els contactes desats, per triar-ne un en crear un bolo: només per a qui en pot crear, i si pot veure Contactes.
export async function contactsForNewGigAction(bandId: string): Promise<SavedContact[]> {
  const { workspaceId, perms } = await requireBandAccess(bandId, "admin");
  return perms.contacts ? contactsForForm(workspaceId, bandId, false) : [];
}

/** Tots els de la Llista, també els de fa més d'un any (la pantalla només porta els últims 12 mesos): el Calendari
 *  els demana quan s'hi arriba. Els mateixos que a esdeveniments/page.tsx, ni un de més. */
export async function allEventsAction(): Promise<Concert[]> {
  const profile = await requireAccount(), { bandId, area } = await scopeHere(profile);
  if (area === "manager") return scopeConcerts(await getConcerts((await requireManager()).workspaceId), bandId);
  return (await memberEvents(profile, { only: bandId ? [bandId] : undefined })).concerts;
}

export async function saveConcertAction(data: SaveConcertInput) {
  const pool = db();
  const typedName = (data.bandName || "").trim();
  const typedLower = typedName.toLowerCase();

  let workspaceId: string, admin = true;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let bandRow: any;

  if (data.bandId) {
    // Ve d'un grup concret i conegut (l'admin d'un grup sempre sap quin és
    // el seu bandId) — es va directe a aquell grup, sense cercar-lo ni
    // crear-ne un altre per nom (evita que un typo al nom en creï un de
    // duplicat, i evita haver de confiar en el nom com a identificador).
    // Crear un bolo, només els admins; canviar-lo, també qui té «Editar
    // esdeveniments», que no en pot tocar el caixet.
    const access = await requireBandAccess(data.bandId, data.id ? "events" : "admin");
    workspaceId = access.workspaceId;
    admin = access.perms.admin;
    bandRow = (await pool.query("select * from bands where id=$1", [data.bandId])).rows[0];
    if (!bandRow) throw new Error("Grup no trobat");
  } else {
    const profile = await requireManagerAction();
    ({ workspaceId } = profile);
    // Qui només porta alguns grups de l'agència no toca els altres, ni escrivint-ne el nom.
    const own = (b: { id: string } | undefined) => { if (b && !runsBand(profile, b.id, workspaceId)) throw new Error("Grup no trobat"); return b; };
    bandRow = own((await pool.query("select * from bands where lower(name) = $1 and workspace_id=$2", [typedLower, workspaceId])).rows[0]);

    if (!bandRow && data.id) {
      const existing = (await pool.query("select * from concerts where id=$1 and workspace_id=$2", [data.id, workspaceId])).rows[0];
      if (existing) {
        bandRow = own((await pool.query("select * from bands where id=$1 and workspace_id=$2", [existing.band_id, workspaceId])).rows[0]);
        if (bandRow && typedName && bandRow.name !== typedName) {
          await pool.query("update bands set name=$1 where id=$2", [typedName, bandRow.id]);
          await pool.query("update concerts set band_name=$1 where band_id=$2", [typedName, bandRow.id]);
          bandRow.name = typedName;
        }
      }
    }
    if (!bandRow && typedName) {
      const newId = "b" + Date.now();
      await pool.query(
        "insert into bands (id, name, city, rate, contact, phone, tags, members, crew, workspace_id, join_code) values ($1,$2,$3,$4,'','', '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, $5, $6)",
        [newId, typedName, data.city || "—", Math.round(data.amount || 0) || 0, workspaceId, generateJoinCode()]
      );
      bandRow = (await pool.query("select * from bands where id=$1", [newId])).rows[0];
    }
    if (!bandRow && !data.skipDefaults) {
      bandRow = (await pool.query("select * from bands where workspace_id=$1 and ($2 or id = any($3)) order by name limit 1", [workspaceId, profile.viewAllGroups, profile.assignedBandIds])).rows[0];
    }
    if (!bandRow && !data.skipDefaults) return;
  }

  // Editant un concert existent: cal que sigui d'aquest mateix grup — evita
  // que un admin (amb bandId fix) pugui tocar el concert d'un altre grup
  // passant-hi el seu id a mà.
  if (data.bandId && data.id) {
    const existing = (await pool.query("select band_id from concerts where id=$1 and workspace_id=$2", [data.id, workspaceId])).rows[0];
    if (existing ? existing.band_id !== data.bandId : !admin) throw new Error("Aquest concert no és d'aquest grup");
  }

  const venue = data.skipDefaults ? data.venue.trim() : (data.venue.trim() || "Sala per determinar");
  const city = data.skipDefaults ? data.city.trim() : (data.city.trim() || bandRow.city);

  const id = data.id || "c" + Date.now();
  const contact = data.contact || { email: "", name: "", phone: "", company: "" };
  const exactTime = data.exactTime || "";
  const address = data.address || "";
  const canAnnounce = data.canAnnounce === "yes" || data.canAnnounce === "no" ? data.canAnnounce : "";
  const announceAfter = data.announceAfter || "";
  const ticketType = data.ticketType === "pagament" ? "pagament" : data.ticketType === "gratuit" ? "gratuit" : "";
  const amount = admin ? Math.round(data.amount || 0) || 0 : 0;
  const oldContact = data.id ? (await pool.query("select contact from concerts where id=$1 and workspace_id=$2", [id, workspaceId])).rows[0]?.contact : null;
  await pool.query(
    `insert into concerts (id, date, time, exact_time, venue, city, address, festa_entitat, band_id, band_name, tags, status, amount, attendance, substitutes, substitute_confirmed, no_substitute, convocatoria_excluded, contact, can_announce, announce_after, ticket_type, workspace_id, formation_id, formation_assignments)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
     on conflict (id) do update set
       date=$2, time=$3, exact_time=$4, venue=$5, city=$6, address=$7, festa_entitat=$8, band_id=$9, band_name=$10, tags=$11, status=$12, amount=case when $28::boolean then concerts.amount else $13 end,
       attendance=coalesce($29::jsonb, concerts.attendance), substitutes=coalesce($30::jsonb, concerts.substitutes),
       substitute_confirmed=coalesce($31::jsonb, concerts.substitute_confirmed), no_substitute=coalesce($32::jsonb, concerts.no_substitute),
       convocatoria_excluded=case when $26::boolean and concerts.band_id is not distinct from $9 then concerts.convocatoria_excluded else $18 end, contact=$19, can_announce=$20, announce_after=$21, ticket_type=$22,
       formation_id=case when $27::boolean and concerts.band_id is not distinct from $9 then concerts.formation_id else $24 end,
       formation_assignments=case when $27::boolean and concerts.band_id is not distinct from $9 then concerts.formation_assignments else $25 end,
       route_sheet=case when $33::boolean or concerts.date is distinct from excluded.date then concerts.route_sheet - 'dayPending' else concerts.route_sheet end
     where concerts.workspace_id = excluded.workspace_id`,
    [
      id, data.date, data.time, exactTime, venue, city, address, (data.festaEntitat || "").trim(),
      bandRow ? bandRow.id : null, bandRow ? bandRow.name : "", JSON.stringify(bandRow?.tags || []), data.status, amount,
      JSON.stringify(data.attendance || {}), JSON.stringify(data.substitutes || {}), JSON.stringify(data.substituteConfirmed || {}), JSON.stringify(data.noSubstitute || {}),
      JSON.stringify(data.convocatoriaExcluded || {}), JSON.stringify(contact), canAnnounce, announceAfter, ticketType,
      workspaceId, data.formationId || null, JSON.stringify(data.formationAssignments || {}),
      // Qui desa sense dir res de la convocatòria o la formació (l'edició
      // ràpida, la vista de músic) no les ha d'esborrar.
      data.convocatoriaExcluded === undefined, data.formationId === undefined,
      !admin || data.amount === undefined,
      ...[data.attendance, data.substitutes, data.substituteConfirmed ?? (data.substitutes && {}), data.noSubstitute].map((x) => (x ? JSON.stringify(x) : null)),
      data.dayChosen === true,
    ]
  );

  const point = data.id ? null : cleanVenuePoint(data.venuePoint);
  if (point) await pool.query("update concerts set route_sheet = coalesce(route_sheet, '{}'::jsonb) || jsonb_build_object('venuePoint', $1::jsonb) where id=$2 and workspace_id=$3", [JSON.stringify(point), id, workspaceId]);
  if (!data.id && data.dayPending) await pool.query("update concerts set route_sheet = coalesce(route_sheet, '{}'::jsonb) || '{\"dayPending\":true}'::jsonb where id=$1 and workspace_id=$2", [id, workspaceId]);

  appChanged();

  // El contacte principal d'aquest concert entra al mateix magatzem
  // compartit que els contactes del full de ruta, perquè es pugui
  // reutilitzar (autocompletar) des de qualsevol altre esdeveniment.
  if (contact.name && contact.name.trim()) {
    await syncRouteSheetContactsToContacts(workspaceId, [
      { name: contact.name, role: "", phone: contact.phone, company: contact.company, email: contact.email },
    ]);
    appChanged();
  }

  // Concert nou (mai en edicions): l'enllaç de regidor ja hi és, amb el
  // contacte d'aquí mateix com a destinatari. Si després el contacte canvia,
  // l'enllaç el segueix, tret que algú n'hagi posat un altre a mà.
  if (!data.id) await applyGroupMoney([id]);
  if (data.id && data.contact) await moveRecipientsWithContact(id, workspaceId, oldContact, contact);
  if (!data.id) {
    await autoCreateShareLinkForConcert({ concertId: id, workspaceId, date: data.date, recipientName: contact.name, recipientEmail: contact.email });
  }

  const money = asCurrency(bandRow?.default_route_sheet?.currency);
  return {
    id,
    date: data.date,
    time: data.time,
    exactTime,
    venue,
    city,
    address,
    festaEntitat: (data.festaEntitat || "").trim(),
    bandId: bandRow ? bandRow.id : "",
    bandName: bandRow ? bandRow.name : "",
    tags: bandRow?.tags || [],
    status: data.status as Concert["status"],
    amount,
    attendance: data.attendance || {},
    substitutes: data.substitutes || {},
    substituteConfirmed: data.substituteConfirmed || {},
    noSubstitute: data.noSubstitute || {},
    convocatoriaExcluded: data.convocatoriaExcluded || {},
    contact,
    canAnnounce,
    announceAfter,
    ticketType,
    routeSheet: !data.id && (data.dayPending || money !== "EUR") ? { ...(data.dayPending ? { dayPending: true } : {}), currency: money } : null,
  } as Concert;
}

// El punt exacte del recinte triat, amb l'adreça a què correspon (vegeu
// venuePointOf). Va a part del full de ruta, que l'editor desa sencer.
export async function setVenuePointAction(concertId: string, point: VenuePoint) {
  const { workspaceId } = await requireConcertAccess(concertId, "events");
  const clean = cleanVenuePoint(point);
  if (!clean) return;
  await db().query("update concerts set route_sheet = coalesce(route_sheet, '{}'::jsonb) || jsonb_build_object('venuePoint', $1::jsonb) where id=$2 and workspace_id=$3", [JSON.stringify(clean), concertId, workspaceId]);
  appChanged();
}

// Què fa cadascú en aquest bolo (vegeu Concert.personRoles). Va a part de
// saveConcertAction, que reescriu el bolo sencer: qui desa des d'un altre lloc no ho esborra.
export async function setPersonRolesAction(concertId: string, roles: Record<string, string[]>) {
  const { workspaceId } = await requireConcertAccess(concertId, "events");
  const clean = Object.fromEntries(Object.entries(roles || {})
    .map(([name, list]) => [name, [...new Set((Array.isArray(list) ? list : []).map((x) => String(x).trim()).filter(Boolean))]] as const)
    .filter(([name, list]) => name.trim() && list.length));
  await db().query("update concerts set person_roles=$1 where id=$2 and workspace_id=$3", [JSON.stringify(clean), concertId, workspaceId]);
  appChanged();
}

// Un restaurant o l'allotjament, des de la pantalla de l'esdeveniment: a sobre del
// full de ruta que hi hagi desat en aquell moment (vegeu lib/hospitality.ts).
export async function addHospitalityAction(concertId: string, add: { meal: unknown; time?: string } | { hotel: unknown }): Promise<{ error?: string }> {
  const { workspaceId } = await requireConcertAccess(concertId, "events");
  const client = await db().connect();
  try {
    await client.query("begin");
    const c = (await client.query("select band_id, venue, time, exact_time, route_sheet from concerts where id=$1 and workspace_id=$2 for update", [concertId, workspaceId])).rows[0];
    const band = (await client.query("select default_route_sheet from bands where id=$1", [c.band_id])).rows[0];
    const rs = normalizeRouteSheet(c.route_sheet as RouteSheet | null, { venue: c.venue, time: c.time }, band?.default_route_sheet as RouteSheetDefaults | null);
    const next = "hotel" in add ? addHotel(rs, add.hotel) : addMeal(rs, add.meal, add.time, c.exact_time || "");
    if ("error" in next) { await client.query("rollback"); return next; }
    await client.query("update concerts set route_sheet=$1 where id=$2 and workspace_id=$3", [JSON.stringify(next), concertId, workspaceId]);
    await client.query("commit");
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally { client.release(); }
  appChanged();
  return {};
}

// Els detalls (o l'ordre del dia), escrits des de la pantalla de l'esdeveniment: només canvien
// ells, a sobre del que hi ha desat ara. «was»: el text que hi havia en començar a escriure;
// si entremig algú l'ha canviat, no es trepitja sense dir-ho i torna el d'ara.
export async function saveNotesAction(concertId: string, text: string, was: string): Promise<{ error?: string; now?: string }> {
  const { workspaceId } = await requireConcertAccess(concertId, "events");
  const next = String(text ?? "").trim().slice(0, 20000), client = await db().connect();
  try {
    await client.query("begin");
    const c = (await client.query("select venue, time, route_sheet from concerts where id=$1 and workspace_id=$2 for update", [concertId, workspaceId])).rows[0];
    const rs = c.route_sheet as RouteSheet | null, now = rs ? (normalizeRouteSheet(rs, { venue: c.venue, time: c.time }).llocNotes || "").trim() : "";
    if (now !== String(was ?? "").trim() && now !== next) { await client.query("rollback"); return { error: "Algú ha canviat aquest text mentre l'escrivies. Torna a prémer «Desa» per deixar-hi el teu.", now }; }
    // D'un full de ruta amb llocs, sencer: les notes antigues de cada lloc ja són dins del text.
    const sheet = rs?.lloc?.length ? { ...rs, lloc: normalizeRouteSheet(rs, { venue: c.venue, time: c.time }).lloc, llocNotes: next } : { ...(rs || {}), llocNotes: next };
    await client.query("update concerts set route_sheet=$1 where id=$2 and workspace_id=$3", [JSON.stringify(sheet), concertId, workspaceId]);
    await client.query("commit");
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally { client.release(); }
  appChanged();
  return {};
}

export async function saveRouteSheetAction(concertId: string, routeSheet: unknown) {
  const { workspaceId } = await requireConcertAccess(concertId, "events");
  const pool = db();
  const current = (await pool.query("select route_sheet from concerts where id=$1 and workspace_id=$2", [concertId, workspaceId])).rows[0]?.route_sheet;
  await pool.query("update concerts set route_sheet = $1 where id = $2 and workspace_id=$3", [JSON.stringify(keepHotelStay(routeSheet, current)), concertId, workspaceId]);
  const contacts = (routeSheet as { contacts?: { name: string; role: string; phone: string; company: string }[] } | null)?.contacts;
  if (contacts) await syncRouteSheetContactsToContacts(workspaceId, contacts);
  appChanged();
}

// Importació ràpida de bolos passats o futurs: una línia per concert,
// "data; grup; població; ubicació; festa; import; estat".
export async function importConcertsAction(raw: string): Promise<{ imported: number; errors: number }> {
  const profile = await requireManagerAction(), { workspaceId } = profile;
  const pool = db();
  let imported = 0, errors = 0;
  const newIds: string[] = [];
  for (const line of (raw || "").split("\n")) {
    const parts = line.split(/[;\t]/).map((p) => p.trim());
    const dateRaw = parts[0];
    const bandName = parts[1];
    if (!dateRaw || !bandName) { if (line.trim()) errors++; continue; }
    // Accepta aaaa-mm-dd o dd/mm/aaaa.
    let date = dateRaw;
    const dm = dateRaw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dm) date = `${dm[3]}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { errors++; continue; }

    let bandRow = (await pool.query("select id, name, tags from bands where lower(name)=$1 and workspace_id=$2", [bandName.toLowerCase(), workspaceId])).rows[0];
    if (!bandRow) {
      const newId = "b" + Date.now() + imported;
      await pool.query(
        "insert into bands (id, name, city, rate, contact, phone, tags, members, crew, workspace_id, join_code) values ($1,$2,$3,0,'','','[]'::jsonb,'[]'::jsonb,'[]'::jsonb,$4,$5)",
        [newId, bandName, parts[2] || "—", workspaceId, generateJoinCode()]
      );
      bandRow = { id: newId, name: bandName, tags: [] };
    } else if (!runsBand(profile, bandRow.id, workspaceId)) { errors++; continue; }
    const status = ["confirmat", "pendent", "reservat", "cancel·lat"].includes(parts[6]) ? parts[6] : "confirmat";
    const newId = "c" + Date.now() + imported;
    newIds.push(newId);
    await pool.query(
      `insert into concerts (id, date, time, venue, city, festa_entitat, band_id, band_name, tags, status, amount, attendance, substitutes, no_substitute, workspace_id)
       values ($1,$2,'21:00',$3,$4,$5,$6,$7,$8,$9,$10,'{}','{}','{}',$11)`,
      [newId, date, parts[3] || "", parts[2] || "", parts[4] || "", bandRow.id, bandRow.name,
        JSON.stringify(bandRow.tags || []), status, parseInt(parts[5], 10) || 0, workspaceId]
    );
    imported++;
  }
  await applyGroupMoney(newIds);
  appChanged();
  return { imported, errors };
}

// Importació des d'Excel (ImportConcertsModal): les files ja arriben
// interpretades (dates, estats i imports normalitzats a concert-import.ts);
// aquí només es creen els concerts — i els grups que encara no existeixin.
// El client crida aquesta acció en trams (no tot l'Excel de cop) perquè el
// botó "Important…" pugui mostrar quants concerts ja s'han creat; rowOffset
// és la posició del primer element de "rows" dins del fitxer sencer, només
// perquè els missatges d'error ("Fila X") numerin bé encara que arribin
// trossejats.
// asMember: des de la vista de músic. Només als grups on és Admin (com crear
// un bolo), trobats pel nom entre els seus grups; mai no se'n crea cap.
export async function importConcertRowsAction(rows: ImportedConcert[], rowOffset = 0, asMember = false): Promise<{ imported: number; errors: string[] }> {
  const profile = asMember ? await getProfile() : await requireManagerAction();
  if (!profile) throw new Error("Sessió no vàlida");
  const workspaceId = asMember ? "" : profile.workspaceId!;
  const pool = db();
  const errors: string[] = [];
  let imported = 0;
  const newIds: string[] = [];
  const bandCache: Record<string, { id: string; name: string; tags: unknown[]; workspaceId: string } | null> = {};
  // Un mateix recinte sol repetir-se a moltes files (un grup que hi torna
  // cada any, per exemple) — es valida contra Google Places només un cop
  // per cerca, no per fila, perquè un import de centenars de files no
  // s'eternitzi fent la mateixa crida una vegada i una altra.
  const venueCache: Record<string, { venue: string; city?: string; address?: string } | null> = {};
  const stamp = Date.now();
  const list = (rows || []).slice(0, 2000);
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    const date = String(r.date || "");
    const bandName = String(r.band || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !bandName) { errors.push(`Fila ${i + 1 + rowOffset}: falta la data o l'artista`); continue; }
    const key = bandName.toLowerCase();
    let bandRow = bandCache[key];
    if (bandRow === undefined && asMember) {
      const mine = (await pool.query(
        "select b.id, b.name, b.tags from bands b join band_members m on m.band_id=b.id where lower(b.name)=$1 and m.clerk_user_id=$2",
        [key, profile.clerkUserId])).rows;
      bandRow = null;
      for (const b of mine) {
        const access = await requireBandAccess(b.id, "admin").catch(() => null);
        if (access) { bandRow = { ...b, workspaceId: access.workspaceId }; break; }
      }
      bandCache[key] = bandRow;
    }
    if (!bandRow && asMember) { errors.push(`Fila ${i + 1 + rowOffset}: no ets Admin de cap grup que es digui «${bandName}»`); continue; }
    if (!bandRow) {
      bandRow = (await pool.query("select id, name, tags from bands where lower(name)=$1 and workspace_id=$2", [key, workspaceId])).rows[0];
      if (bandRow && !runsBand(profile, bandRow.id, workspaceId)) { errors.push(`Fila ${i + 1 + rowOffset}: no portes cap grup que es digui «${bandName}»`); continue; }
      if (bandRow) bandRow = { ...bandRow, workspaceId };
      if (!bandRow) {
        const newId = "b" + stamp + (i + rowOffset);
        await pool.query(
          "insert into bands (id, name, city, rate, contact, phone, tags, members, crew, workspace_id, join_code) values ($1,$2,$3,0,'','','[]'::jsonb,'[]'::jsonb,'[]'::jsonb,$4,$5)",
          [newId, bandName, (r.city || "").trim() || "—", workspaceId, generateJoinCode()]
        );
        bandRow = { id: newId, name: bandName, tags: [], workspaceId };
      }
      bandCache[key] = bandRow;
    }
    const status = ["confirmat", "pendent", "reservat", "cancel·lat"].includes(r.status) ? r.status : "confirmat";
    const newId = "c" + stamp + (i + rowOffset);
    newIds.push(newId);
    const time = /^\d{2}:\d{2}$/.test(r.time || "") ? r.time : "";
    const contact = {
      name: (r.contactName || "").trim(), phone: (r.contactPhone || "").trim(),
      email: (r.contactEmail || "").trim(), company: (r.contactCompany || "").trim(),
    };
    // Valida el recinte contra Google Places amb "Recinte, Població" com a
    // cerca (la mateixa que faria un gestor a la fitxa del concert) i, com
    // que aquí no hi ha ningú per triar-ne un del desplegable, s'agafa
    // directament la primera opció. Sense clau de Google (o sense resultats)
    // es queda amb el text literal de l'Excel, tal com ja feia abans.
    let venue = (r.venue || "").trim(), venueCity = (r.city || "").trim(), address = "";
    const venueQuery = [venue, venueCity].filter(Boolean).join(", ");
    if (venueQuery) {
      const venueKey = venueQuery.toLowerCase();
      if (!(venueKey in venueCache)) {
        let resolved: { venue: string; city?: string; address?: string } | null = null;
        const hits = await googlePlacesAutocomplete(venueQuery);
        if (hits.length) {
          const details = await googlePlaceDetails(hits[0].placeId);
          if (details) resolved = await resolveVenueFromDetails(details);
        }
        venueCache[venueKey] = resolved;
      }
      const resolved = venueCache[venueKey];
      if (resolved) {
        venue = resolved.venue || venue;
        if (resolved.city) venueCity = resolved.city;
        if (resolved.address) address = resolved.address;
      }
    }
    await pool.query(
      `insert into concerts (id, date, time, exact_time, venue, city, address, festa_entitat, band_id, band_name, tags, status, amount, attendance, substitutes, no_substitute, contact, workspace_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'{}','{}','{}',$14,$15)`,
      [newId, date, time || "21:00", time, venue, venueCity, address, (r.title || "").trim(), bandRow.id, bandRow.name,
        JSON.stringify(bandRow.tags || []), status, Math.max(0, Math.round(Number(r.amount) || 0)), JSON.stringify(contact), bandRow.workspaceId]
    );
    // El contacte de cada fila entra al magatzem compartit de contactes,
    // com quan es desa des de la fitxa del concert.
    if (contact.name) {
      await syncRouteSheetContactsToContacts(bandRow.workspaceId, [{ name: contact.name, role: "", phone: contact.phone, company: contact.company, email: contact.email }]);
    }
    imported++;
  }
  await applyGroupMoney(newIds);
  appChanged();
  if (imported) appChanged();
  return { imported, errors };
}

// Creació d'un esdeveniment intern (assaig, reunió, altre) amb convidats i
// repetició estil Google Calendar. Torna els ids creats.
export async function createEventAction(input: {
  bandId: string;
  kind: "assaig" | "reunio" | "altre" | "premsa";
  title: string;
  date: string;
  time: string;
  exactTime?: string;
  city: string;
  venue: string;
  address?: string;
  venuePoint?: VenuePoint | null; // el punt del recinte, si s'ha triat
  invited: string[];
  repeat: { freq: "cap" | "setmanal" | "quinzenal" | "mensual"; count: number };
}): Promise<{ created: number; firstId: string | null }> {
  // Gestor, o membre del grup amb el permís "Esdeveniments".
  const { workspaceId } = await requireBandAccess(input.bandId, "events");
  const pool = db();
  const band = (await pool.query("select id, name, tags, city from bands where id=$1 and workspace_id=$2", [input.bandId, workspaceId])).rows[0];
  if (!band) return { created: 0, firstId: null };

  const venuePoint = cleanVenuePoint(input.venuePoint);
  let created = 0;
  const newIds: string[] = [];
  let firstId: string | null = null;
  for (const [i, dateStr] of repeatDates(input.date, input.repeat).entries()) {
    const id = "c" + Date.now() + i;
    if (!firstId) firstId = id;
    await pool.query(
      `insert into concerts (id, date, time, exact_time, venue, city, address, festa_entitat, band_id, band_name, tags, status, amount,
                             attendance, substitutes, no_substitute, workspace_id, kind, invited, route_sheet)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'confirmat',0,'{}','{}','{}',$12,$13,$14,$15)`,
      [id, dateStr, input.time || "20:00", input.exactTime || "", (input.venue || "").trim(), (input.city || "").trim() || band.city || "",
        (input.address || "").trim(), (input.title || "").trim(), band.id, band.name,
        JSON.stringify(band.tags || []), workspaceId, input.kind, JSON.stringify(input.invited || []), venuePoint ? JSON.stringify({ venuePoint }) : null]
    );
    newIds.push(id);
    created++;
  }
  await applyGroupMoney(newIds);
  appChanged();
  return { created, firstId };
}

// Tipus d'esdeveniment del calendari (bolo, assaig, reunió, altre).
export async function setConcertKindAction(id: string, kind: "bolo" | "assaig" | "reunio" | "altre" | "premsa") {
  const { workspaceId } = await requireConcertAccess(id, "events");
  await db().query("update concerts set kind=$1 where id=$2 and workspace_id=$3", [kind, id, workspaceId]);
  appChanged();
}

// Repeteix un esdeveniment (típicament un assaig) fins a una data —
// setmanalment, cada dues setmanes o cada mes — creant un concert nou i
// independent per a cada ocurrència (mateixa hora, lloc i títol; sense
// assistència ni substituts, que són propis de cada dia). Topall de
// seguretat perquè una data massa llunyana no en generi milers.
export async function repeatConcertAction(id: string, freq: "setmanal" | "quinzenal" | "mensual", untilDate: string): Promise<{ created: number }> {
  const { workspaceId, perms } = await requireConcertAccess(id, "events");
  const pool = db();
  const c = (await pool.query("select * from concerts where id=$1 and workspace_id=$2", [id, workspaceId])).rows[0];
  if (!c || !untilDate) return { created: 0 };
  // Els bolos, amb el seu caixet, només els creen els admins.
  if (!perms.admin && (c.kind || "bolo") === "bolo") throw new Error("El gestor no t'ha donat aquest permís");
  const baseDate = typeof c.date === "string" ? c.date.slice(0, 10) : c.date.toISOString().slice(0, 10);
  if (untilDate <= baseDate) return { created: 0 };
  const p = baseDate.split("-").map(Number);
  const MAX_OCCURRENCES = 104;
  // Les còpies d'un d'ocult també ho són, i l'import continua en la mateixa moneda.
  const from = { routeSheet: c.route_sheet }, money = currencyOf(from), usual = (await pool.query("select default_route_sheet->>'currency' as currency from bands where id=$1", [c.band_id])).rows[0]?.currency;
  const same = { ...(isHidden(from) ? { hidden: true } : {}), ...(money !== asCurrency(usual) || money !== "EUR" ? { currency: money } : {}) };
  let created = 0;
  const newIds: string[] = [];
  for (let i = 1; i <= MAX_OCCURRENCES; i++) {
    const d = freq === "mensual"
      ? new Date(p[0], p[1] - 1 + i, p[2])
      : new Date(p[0], p[1] - 1, p[2] + i * (freq === "quinzenal" ? 14 : 7));
    const dateStr = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    if (dateStr > untilDate) break;
    const newId = "c" + Date.now() + i;
    await pool.query(
      `insert into concerts (id, date, time, venue, city, festa_entitat, band_id, band_name, tags, status, amount, attendance, substitutes, no_substitute, workspace_id, kind, route_sheet)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'{}','{}','{}',$12,$13,$14)`,
      [newId, dateStr, c.time, c.venue, c.city, c.festa_entitat, c.band_id, c.band_name, JSON.stringify(c.tags || []), c.status, c.amount, workspaceId, c.kind || "bolo", Object.keys(same).length ? JSON.stringify(same) : null]
    );
    newIds.push(newId);
    created++;
  }
  await applyGroupMoney(newIds);
  appChanged();
  return { created };
}

// Repartiment del caixet entre les persones del bolo: { "Nom": import en € }.
export async function savePayoutsAction(concertId: string, payouts: Record<string, number>) {
  const { workspaceId } = await requireConcertAccess(concertId, "admin");
  await db().query("update concerts set payouts=$1 where id=$2 and workspace_id=$3", [JSON.stringify(payouts || {}), concertId, workspaceId]);
  appChanged();
}

// Si l'agència assumeix les despeses del bolo (% sobre el net) o no (%
// sobre el brut, i les despeses les absorbeix només la resta).
export async function setAgencyAssumesExpensesAction(concertId: string, value: boolean) {
  const { workspaceId } = await requireConcertAccess(concertId, "admin");
  await db().query("update concerts set agency_assumes_expenses=$1 where id=$2 and workspace_id=$3", [value, concertId, workspaceId]);
  appChanged();
}

// Percentatge fix de la comissió de l'agència (es manté fix encara que
// canviïn les despeses o el caixet).
export async function setAgencyPctAction(concertId: string, pct: number) {
  const { workspaceId } = await requireConcertAccess(concertId, "admin");
  await db().query("update concerts set agency_pct=$1 where id=$2 and workspace_id=$3", [pct, concertId, workspaceId]);
  appChanged();
}

// Horaris del pòster del concert (l'oficial + els que s'hagin afegit per
// altres actuacions el mateix dia), editables des del modal del pòster.
export async function savePosterScheduleAction(concertId: string, items: { time: string; label: string; isOwn?: boolean }[]) {
  const { workspaceId } = await requireConcertAccess(concertId, "admin");
  await db().query(
    "update concerts set poster_schedule=$1 where id=$2 and workspace_id=$3",
    [JSON.stringify(items || []), concertId, workspaceId]
  );
  appChanged();
}

export async function setInvoiceStateAction(invoiceId: string, state: "pagada" | "pendent" | "vençuda") {
  const inv = (await db().query("select concert_id from invoices where id=$1", [invoiceId])).rows[0];
  if (!inv?.concert_id) throw new Error("Factura no trobada");
  const { workspaceId } = await requireConcertAccess(inv.concert_id, "admin");
  await db().query("update invoices set state=$1 where id=$2 and workspace_id=$3", [state, invoiceId, workspaceId]);
  appChanged();
}

export async function setConcertStatusAction(id: string, status: string) {
  // Gestor, o membre amb el permís "Editar esdeveniments" — igual que per
  // crear-ne un o eliminar-lo.
  const { workspaceId } = await requireConcertAccess(id, "events");
  await db().query("update concerts set status=$1 where id=$2 and workspace_id=$3", [status, id, workspaceId]);
  appChanged();
}

// «Publicat» o «Ocult» per a la resta del grup (vegeu lib/hidden-events.ts).
export async function setConcertHiddenAction(id: string, hidden: boolean) {
  const { workspaceId } = await requireConcertAccess(id, "events");
  await db().query(
    hidden ? "update concerts set route_sheet = coalesce(route_sheet, '{}'::jsonb) || '{\"hidden\":true}'::jsonb where id=$1 and workspace_id=$2"
      : "update concerts set route_sheet = route_sheet - 'hidden' where id=$1 and workspace_id=$2", [id, workspaceId]);
  appChanged();
}

export async function setConcertPaidAction(id: string, paid: boolean) {
  const { workspaceId } = await requireConcertAccess(id, "admin");
  await db().query("update concerts set paid=$1 where id=$2 and workspace_id=$3", [paid, id, workspaceId]);
  appChanged();
}

export async function deleteConcertAction(id: string) {
  // Gestor, o membre del grup amb el permís "Esdeveniments" (igual que per
  // crear-ne un) — no cal ser admin del grup per eliminar-lo.
  const { workspaceId, bandId } = await requireConcertAccess(id, "events");
  const client = await db().connect();
  let trips: { transports: TripTransport[] }[] = [];
  // O s'elimina tot o res; amb el bolo bloquejat, ningú no hi proposa cap cotxe mentrestant.
  try {
    await client.query("begin");
    await client.query("select 1 from concerts where id=$1 and workspace_id=$2 for update", [id, workspaceId]);
    await client.query("delete from invoices where concert_id=$1 and workspace_id=$2", [id, workspaceId]);
    // Els seus viatges també. El que va d'aquest esdeveniment a un altre, no: l'altre es quedaria sense.
    trips = (await client.query(
      `delete from trips where band_id=$2 and (to_concert_id=$1 or from_concert_id=$1)
         and coalesce(nullif(from_concert_id, $1), nullif(to_concert_id, $1)) is null returning transports`, [id, bandId])).rows;
    await client.query("delete from concerts where id=$1 and workspace_id=$2", [id, workspaceId]);
    await client.query("delete from formations where workspace_id=$1 and starts_with(id, $2)", [workspaceId, `bolo:${id}:`]); // la que només era d'aquest bolo
    await client.query("commit");
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  await deleteUnusedTickets(bandId, ticketIds(trips.flatMap((t) => t.transports || [])));
  appChanged();
}

// Cerca de poblacions reals de tot el món via Photon (photon.komoot.io), una
// API de geocodificació gratuïta basada en OpenStreetMap que no necessita
// clau. Es filtra per type="city" (la classificació pròpia de Photon per a
// nuclis de població: ciutats, viles i pobles), descartant carrers, comarques
// i altres resultats que no siguin una població.
export async function searchCitiesAction(query: string): Promise<{ description: string; placeId: string }[]> {
  await requireSignedIn();
  const q = (query || "").trim();
  if (!q || q.length < 2) return [];
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", q);
  url.searchParams.set("limit", "8");
  url.searchParams.set("lang", "en");
  try {
    const res = await fetch(url.toString());
    if (!res.ok) return [];
    const data = await res.json();
    const features: { properties: Record<string, unknown> }[] = data.features || [];
    const seen = new Set<string>();
    const out: { description: string; placeId: string }[] = [];
    for (const f of features) {
      const p = f.properties || {};
      if (p.type !== "city") continue;
      const name = String(p.name || "").trim();
      if (!name) continue;
      const description = [name, p.state, p.country].filter(Boolean).join(", ");
      const key = description.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ description, placeId: `${p.osm_type || "n"}${p.osm_id ?? out.length}` });
    }
    return out;
  } catch {
    return [];
  }
}

// Cerca de recintes via Google Places (Autocomplete): a diferència de
// Photon, gairebé sempre sap el número de carrer exacte del lloc — per
// això és la que s'usa per al camp "Recinte" (Photon es queda només per a
// la cerca de poblacions i d'adreça lliure, que no necessiten aquest grau
// de detall). Sense GOOGLE_MAPS_API_KEY, torna una llista buida en comptes
// de trencar — el camp es pot seguir omplint a mà.
export async function searchVenuesGoogleAction(query: string): Promise<{ description: string; placeId: string }[]> {
  await requireSignedIn();
  return googlePlacesAutocomplete(query);
}

// Detall d'un recinte triat de l'autocompletat de Google: nom, població,
// carrer i número (buit si aquell lloc no en té, per exemple una plaça) i
// coordenades — per si calgués una geocodificació inversa de reserva.
export async function getPlaceDetailsAction(placeId: string): Promise<{ name: string; city: string; street: string; housenumber: string; lat: number | null; lon: number | null } | null> {
  await requireSignedIn();
  return googlePlaceDetails(placeId);
}

// Cerca de recintes/llocs reals (sales, places, pavellons...) via Photon,
// la mateixa API gratuïta que la de poblacions. Aquí no es filtra per
// type="city" perquè un recinte és un punt d'interès concret, no una
// població — es descarten només els resultats sense nom.
// L'adreça d'un enllaç de Google Maps enganxat al full de ruta.
export async function addressFromMapsLinkAction(link: string) {
  await requireSignedIn();
  return addressFromMapsLink(String(link || "").slice(0, 2000));
}

export async function searchVenuesAction(query: string): Promise<{ description: string; name: string; city: string; street: string; housenumber: string; lat: number | null; lon: number | null; placeId: string }[]> {
  await requireSignedIn();
  return photonSearch(query);
}

// Molts recintes (sales, teatres...) no tenen número de carrer etiquetat a
// OSM tot i tenir-hi el nom — només un punt dins la ciutat. Quan passa,
// es completa amb una geocodificació inversa de les seves coordenades: la
// direcció etiquetada més propera (amb carrer i número de veritat).
export async function reverseGeocodeAction(lat: number, lon: number): Promise<{ street: string; housenumber: string; city: string } | null> {
  await requireSignedIn();
  return photonReverseGeocode(lat, lon);
}

// Geocodifica el recinte per al mini-mapa del pòster del concert (Photon,
// amb Nominatim de reserva si falla o no en troba res — geocodePlace, a
// diferència de geocodeOne a lib/geocode.ts, no es limita a poblacions).
// Es crida des del servidor (i no amb un fetch directe des del navegador,
// com feia abans) perquè es pugui aprofitar el mateix cache permanent de
// geocode_cache que ja fan servir els mapes de poblacions: un cop es
// resol un recinte, mai més cal tornar a demanar-lo a cap API externa,
// encara que aquella falli puntualment la propera vegada.
export async function geocodePosterVenueAction(query: string): Promise<{ lat: number; lon: number } | null> {
  await requireSignedIn();
  const q = (query || "").trim();
  if (!q) return null;
  const pool = db();
  try {
    const cached = (await pool.query("select lat, lon from geocode_cache where query=$1", [q])).rows[0];
    if (cached && cached.lat != null && cached.lon != null) return { lat: cached.lat, lon: cached.lon };
  } catch (err) {
    console.error("geocodePosterVenueAction: error llegint la cache", err);
  }
  const geo = await geocodePlace(q);
  if (geo) {
    pool.query(
      `insert into geocode_cache (query, lat, lon) values ($1,$2,$3)
       on conflict (query) do update set lat=excluded.lat, lon=excluded.lon, updated_at=now()`,
      [q, geo.lat, geo.lon]
    ).catch((err) => console.error("geocodePosterVenueAction: error desant la cache", err));
  }
  return geo;
}

// Carrers reals al voltant d'un punt (per al mini-mapa del pòster del
// concert), via Overpass (l'API de consultes d'OpenStreetMap): en comptes
// de descarregar rajoles d'imatge ja renderitzades (que es bloquegen o
// mostren una marca d'aigua si se'n demanen moltes sense compte/clau), aquí
// es demana només la geometria real dels carrers i es dibuixa amb l'estil
// propi de l'app — sense dependre de cap servei de rajoles ni patir el
// mateix límit d'ús. Es crida des del servidor (i no directament des del
// navegador) perquè Overpass no respon amb capçaleres CORS.
export async function getStreetWaysAction(lat: number, lon: number, radiusM = 900): Promise<{
  bbox: [number, number, number, number];
  ways: { highway: string; pts: [number, number][] }[];
}> {
  await requireSignedIn();
  const dLat = radiusM / 111320;
  const dLon = dLat / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const south = lat - dLat, north = lat + dLat, west = lon - dLon, east = lon + dLon;
  const bbox: [number, number, number, number] = [south, west, north, east];

  // Cache permanent per punt (arrodonit) + radi: un cop es resol un lloc no
  // cal tornar-lo a demanar mai més — sobretot útil perquè un grup sol
  // tocar moltes vegades als mateixos recintes, i perquè Overpass falla
  // sovint puntualment (saturat, bloqueig temporal per excés d'ús...).
  const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}@${radiusM}`;
  const pool = db();
  try {
    const cached = (await pool.query("select bbox, ways from street_ways_cache where key=$1", [cacheKey])).rows[0];
    if (cached) return { bbox: cached.bbox, ways: cached.ways };
  } catch (err) {
    console.error("getStreetWaysAction: error llegint la cache", err);
  }

  const query = `[out:json][timeout:15];way["highway"](${south},${west},${north},${east});out geom;`;
  // Diversos punts d'accés públics d'Overpass, per si el principal està
  // saturat o bloqueja temporalment per excés de peticions — es proven en
  // ordre i es queda amb el primer que respongui; si cap dels tres respon
  // a la primera volta (sol ser un problema puntual, no permanent), es
  // torna a provar un cop més abans de rendir-se del tot.
  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1500));
    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json",
            "User-Agent": "Escenari (escenari.app, contacte via l'app)",
          },
          body: "data=" + encodeURIComponent(query),
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) {
          console.error("getStreetWaysAction: Overpass ha respost", url, res.status, await res.text().catch(() => ""));
          continue;
        }
        const data = await res.json();
        const elements: { type: string; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }[] = data.elements || [];
        const ways = elements
          .filter((e) => e.type === "way" && e.geometry && e.geometry.length > 1)
          .map((e) => ({
            highway: e.tags?.highway || "",
            pts: e.geometry!.map((g) => [g.lon, g.lat] as [number, number]),
          }));
        if (ways.length) {
          pool.query(
            "insert into street_ways_cache (key, bbox, ways) values ($1,$2,$3) on conflict (key) do update set bbox=$2, ways=$3, updated_at=now()",
            [cacheKey, JSON.stringify(bbox), JSON.stringify(ways)]
          ).catch((err) => console.error("getStreetWaysAction: error desant la cache", err));
        }
        return { bbox, ways };
      } catch (err) {
        console.error("getStreetWaysAction: error cridant Overpass", url, err);
      }
    }
  }
  return { bbox, ways: [] };
}

// Encadena els trams (way) del contorn "outer" d'una relació administrativa
// pels seus extrems compartits fins a tancar-los en un o més anells — una
// relació pot tenir més d'un tram perquè OSM el parteix per fronteres
// d'edició, però units formen el contorn sencer del municipi.
function assembleRings(members: { role?: string; geometry?: { lat: number; lon: number }[] }[]): [number, number][][] {
  const segments = members
    .filter((m) => m.role === "outer" && m.geometry && m.geometry.length > 1)
    .map((m) => m.geometry!.map((g) => [g.lon, g.lat] as [number, number]));
  const rings: [number, number][][] = [];
  const remaining = segments.slice();
  const key = (p: [number, number]) => p[0].toFixed(6) + "," + p[1].toFixed(6);
  while (remaining.length) {
    let ring = remaining.shift()!;
    let progress = true;
    while (progress && key(ring[0]) !== key(ring[ring.length - 1])) {
      progress = false;
      for (let i = 0; i < remaining.length; i++) {
        const seg = remaining[i];
        if (key(seg[0]) === key(ring[ring.length - 1])) { ring = ring.concat(seg.slice(1)); remaining.splice(i, 1); progress = true; break; }
        if (key(seg[seg.length - 1]) === key(ring[ring.length - 1])) { ring = ring.concat(seg.slice(0, -1).reverse()); remaining.splice(i, 1); progress = true; break; }
        if (key(seg[seg.length - 1]) === key(ring[0])) { ring = seg.slice(0, -1).concat(ring); remaining.splice(i, 1); progress = true; break; }
        if (key(seg[0]) === key(ring[0])) { ring = seg.slice(1).reverse().concat(ring); remaining.splice(i, 1); progress = true; break; }
      }
    }
    if (ring.length > 2) rings.push(ring);
  }
  return rings;
}

export type AdminBoundary = { rings: [number, number][][]; bbox: [number, number, number, number] };

// Contorn administratiu real d'OSM (boundary=administrative) al voltant
// d'un punt, amb els trams encadenats en polígon i desat per sempre a
// municipality_boundary_cache. El fan servir el mapa de "On hem tocat"
// (ConcertPinMap) per als municipis on s'ha tocat i per a les fronteres
// comarcals quan s'hi ha ampliat prou: la geometria d'OSM té més d'un
// ordre de magnitud més de punts que els contorns simplificats que porta
// map-regions.ts, que només serveixen per a la vista general.
//
// `nameOnly` distingeix els dos casos: per a un municipi, si cap relació
// no coincideix de nom, val la de caixa delimitadora més petita (la més
// local); per a una comarca, en canvi, o coincideix el nom o res — al
// voltant hi ha sempre comarques veïnes i agafar-ne una a l'atzar seria
// pitjor que no dibuixar-ne cap.
async function fetchAdminBoundary(opts: {
  cacheKey: string; name: string; query: string; nameOnly: boolean; label: string;
}): Promise<AdminBoundary | null> {
  const { cacheKey, name, query, nameOnly, label } = opts;
  const pool = db();
  try {
    const cached = (await pool.query("select bbox, rings from municipality_boundary_cache where key=$1", [cacheKey])).rows[0];
    if (cached) return { bbox: cached.bbox, rings: cached.rings };
  } catch (err) {
    console.error(`${label}: error llegint la cache`, err);
  }

  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];
  // Aquí (a diferència de getStreetWaysAction, que és una petició sola per
  // pòster) se'n disparen unes quantes alhora mentre algú es mou pel mapa:
  // una sola volta pels tres mirralls, i prou. Si cap respon, es dibuixa el
  // que ja hi hagi i es tornarà a provar més endavant — molt millor que
  // tenir la petició oberta un minut sencer.
  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Accept": "application/json",
          "User-Agent": "Escenari (escenari.app, contacte via l'app)",
        },
        body: "data=" + encodeURIComponent(query),
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) {
        console.error(`${label}: Overpass ha respost`, url, res.status, await res.text().catch(() => ""));
        continue;
      }
      const data = await res.json();
      const rels: { type: string; tags?: Record<string, string>; members?: { role?: string; geometry?: { lat: number; lon: number }[] }[] }[] = data.elements || [];
      const candidates = rels.filter((r) => r.type === "relation" && r.members?.length);
      if (!candidates.length) return null;

      const wanted = normalizeForMatch(name);
      let best = candidates.find((r) => normalizeForMatch(r.tags?.name || "") === wanted) || null;
      function bboxArea(r: (typeof candidates)[number]): number {
        let minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
        (r.members || []).forEach((m) => (m.geometry || []).forEach((g) => {
          minLat = Math.min(minLat, g.lat); maxLat = Math.max(maxLat, g.lat);
          minLon = Math.min(minLon, g.lon); maxLon = Math.max(maxLon, g.lon);
        }));
        return (maxLat - minLat) * (maxLon - minLon);
      }
      if (!best && !nameOnly) best = candidates.slice().sort((a, b) => bboxArea(a) - bboxArea(b))[0] || null;
      if (!best) return null;

      const rings = assembleRings(best.members || []);
      if (!rings.length) return null;
      let minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
      rings.forEach((ring) => ring.forEach(([lo, la]) => {
        minLat = Math.min(minLat, la); maxLat = Math.max(maxLat, la);
        minLon = Math.min(minLon, lo); maxLon = Math.max(maxLon, lo);
      }));
      const bbox: [number, number, number, number] = [minLat, minLon, maxLat, maxLon];
      pool.query(
        "insert into municipality_boundary_cache (key, bbox, rings) values ($1,$2,$3) on conflict (key) do update set bbox=$2, rings=$3, updated_at=now()",
        [cacheKey, JSON.stringify(bbox), JSON.stringify(rings)]
      ).catch((err) => console.error(`${label}: error desant la cache`, err));
      return { bbox, rings };
    } catch (err) {
      console.error(`${label}: error cridant Overpass`, url, err);
    }
  }
  return null;
}

// Límit municipal d'una població on s'ha tocat. admin_level 6-8 cobreix el
// municipi a la majoria de països (a Espanya, 8); si n'hi ha diverses que
// hi coincideixen (comarca i municipi alhora, per exemple), es tria la del
// nom exacte i, si cap no hi coincideix, la més petita de totes.
export async function getMunicipalityBoundaryAction(city: string, lat: number, lon: number): Promise<AdminBoundary | null> {
  await requireSignedIn();
  const name = (city || "").trim();
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return fetchAdminBoundary({
    cacheKey: `${normalizeForMatch(name)}@${lat.toFixed(2)},${lon.toFixed(2)}`,
    name,
    query: `[out:json][timeout:20];rel(around:8000,${lat},${lon})["boundary"="administrative"]["admin_level"~"^(6|7|8)$"]["name"];out geom;`,
    nameOnly: false,
    label: "getMunicipalityBoundaryAction",
  });
}

// Frontera comarcal de veritat (admin_level 7 a Catalunya), per substituir
// el contorn simplificat de MAP_COMARQUES quan s'ha ampliat prou el mapa
// perquè es noti la diferència. El cache va per nom (no pel punt): una
// comarca és sempre la mateixa, la demani qui la demani.
export async function getComarcaBoundaryAction(comarca: string, lat: number, lon: number): Promise<AdminBoundary | null> {
  await requireSignedIn();
  const name = (comarca || "").trim();
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return fetchAdminBoundary({
    cacheKey: `comarca:${normalizeForMatch(name)}`,
    name,
    query: `[out:json][timeout:25];rel(around:30000,${lat},${lon})["boundary"="administrative"]["admin_level"="7"]["name"];out geom;`,
    nameOnly: true,
    label: "getComarcaBoundaryAction",
  });
}

// Geocodifica poblacions (per posar-hi xinxetes en un mapa) amb un cache
// permanent a la base de dades — la lògica viu a src/lib/geocode.ts,
// compartida amb la borsa de suplències (distància des de casa del músic).
export async function geocodeCitiesAction(cities: string[]): Promise<Record<string, { lat: number; lon: number } | null>> {
  await requireSignedIn();
  return geocodeCitiesCached(cities);
}

// Nom de l'agència pel peu del PDF del full de ruta — es demana des del
// component client (gestor o artista, tots dos el poden obrir) en comptes
// de fer-lo baixar per props des de totes les pàgines que hi donen accés.
export async function getAgencyNameAction(): Promise<string> {
  const profile = await getProfile();
  if (!profile?.workspaceId) return "";
  const info = await getCompanyInfo(profile.workspaceId);
  return info.nom || "";
}

// Edita assistència i substituts des de la vista "dia de bolo" (botó de
// llapis a "Qui ve") sense passar per la fitxa completa del concert.
// Actualitza NOMÉS aquestes tres columnes (mai la resta del concert, a
// diferència de saveConcertAction, que les reescriu totes de cop) — cap
// risc d'esborrar per accident data/lloc/import si qui truca no en té
// l'instantània sencera i correcta (com la pàgina pública /confirma/[token],
// que mai hi arriba perquè és manager-only).
export async function setConvocatoriaAction(
  concertId: string,
  attendance: Record<string, "yes" | "no">,
  substitutes: Record<string, string>,
  substituteConfirmed?: Record<string, boolean>
): Promise<void> {
  const { workspaceId } = await requireConcertAccess(concertId, "admin");
  await db().query(
    "update concerts set attendance=$1, substitutes=$2, substitute_confirmed=$3 where id=$4 and workspace_id=$5",
    [JSON.stringify(attendance), JSON.stringify(substitutes), JSON.stringify(substituteConfirmed || {}), concertId, workspaceId]
  );
  appChanged();
}

// La resposta d'una persona i qui la cobreix. Ho pot fer qui edita els
// esdeveniments del grup i només toca aquesta persona: si dues persones
// responen alhora, cap no esborra el que ha dit l'altra.
export async function setPersonCallupAction(
  concertId: string, name: string,
  change: { answer?: "yes" | "no" | "potser" | null; substitute?: string; confirmed?: boolean }
): Promise<void> {
  const { workspaceId, bandId } = await requireConcertAccess(concertId, "events"), pool = db();
  const band = (await pool.query("select members, crew from bands where id=$1", [bandId])).rows[0];
  const person = bandRoster(band).find((p) => normalize(p.name) === normalize(name || ""))?.name;
  if (!person) throw new Error("Aquesta persona no és del grup");
  const { answer, confirmed } = change, sub = change.substitute?.trim();
  if (answer != null && !["yes", "no", "potser"].includes(answer)) throw new Error("Resposta no vàlida");
  if (answer === "yes" && sub) throw new Error("Qui està disponible no porta suplent");
  const set: string[] = [], args: unknown[] = [person, concertId, workspaceId], arg = (v: unknown) => "$" + args.push(v);
  if (answer === null) set.push("attendance = attendance - $1::text");
  else if (answer) set.push(`attendance = attendance || jsonb_build_object($1::text, ${arg(answer)}::text)`);
  if (answer === "yes" || sub === "") {
    set.push("substitutes = substitutes - $1::text", "substitute_confirmed = substitute_confirmed - $1::text");
    if (answer === "yes") set.push("no_substitute = no_substitute - $1::text");
  } else {
    const other = sub ? `${arg(sub)}::text` : "";
    if (other) set.push(`substitutes = substitutes || jsonb_build_object($1::text, ${other})`, "no_substitute = no_substitute - $1::text");
    // Un suplent nou comença sense confirmar; i només se'n pot confirmar un si n'hi ha.
    if (typeof confirmed === "boolean") set.push(`substitute_confirmed = case when coalesce(${other || "substitutes->>$1::text"}, '') = '' then substitute_confirmed else substitute_confirmed || jsonb_build_object($1::text, ${arg(confirmed)}::boolean) end`);
    else if (other) set.push(`substitute_confirmed = case when substitutes->>$1::text = ${other} then substitute_confirmed else substitute_confirmed - $1::text end`);
  }
  if (!set.length) return;
  await pool.query(`update concerts set ${set.join(", ")} where id=$2 and workspace_id=$3`, args);
  appChanged();
}

// Qui ocupa les places, quina formació hi ha i qui queda fora. També ho pot fer
// qui edita els esdeveniments del grup. Es calcula sobre el que hi ha desat ara
// mateix: si algú altre ho canvia alhora, es torna a mirar i no es perd res.
export async function changeCallupAction(concertId: string, change: CallupChange): Promise<{ error?: string }> {
  const { workspaceId, bandId } = await requireConcertAccess(concertId, "events"), pool = db();
  const band = (await pool.query("select members, crew from bands where id=$1", [bandId])).rows[0];
  const formations: { id: string; slots: { id: string; instrument: string }[] }[] = (await pool.query("select id, slots from formations where band_id=$1", [bandId])).rows;
  const who = "out" in change ? change.out : "back" in change ? change.back : null, person = who === null ? null : bandRoster(band).find((p) => normalize(p.name) === normalize(who || ""))?.name;
  if (person === undefined) return { error: "Aquesta persona ja no és del grup." };
  const wanted: CallupChange = person === null ? ("formation" in change ? { formation: change.formation } : change) : "out" in change ? { out: person } : { back: person };
  if ("places" in wanted && wanted.places.some((p) => typeof p.name !== "string" || p.name.length > 120)) return { error: "Aquest nom no val." };
  for (let i = 0; i < 4; i++) {
    const c = (await pool.query("select formation_id, formation_assignments, convocatoria_excluded from concerts where id=$1 and workspace_id=$2", [concertId, workspaceId])).rows[0];
    if (!c) return { error: "Aquest esdeveniment ja no hi és." };
    const now = { formationId: c.formation_id || null, assignments: c.formation_assignments || {}, excluded: c.convocatoria_excluded || {} };
    const next = applyCallup(band, (id) => formations.find((f) => f.id === id)?.slots, now, wanted);
    if ("error" in next) return next;
    // Als assajos i les reunions amb gent triada, tornar-hi algú també és convidar-l'hi.
    const saved = await pool.query(
      `update concerts set formation_id=$1, formation_assignments=$2, convocatoria_excluded=$3,
         invited = case when $4::text is not null and jsonb_array_length(coalesce(invited, '[]'::jsonb)) > 0 and not invited ? $4 then invited || to_jsonb($4::text) else invited end
       where id=$5 and workspace_id=$6 and formation_id is not distinct from $7
         and coalesce(formation_assignments, '{}'::jsonb) = $8::jsonb and coalesce(convocatoria_excluded, '{}'::jsonb) = $9::jsonb`,
      [next.formationId, JSON.stringify(next.assignments), JSON.stringify(next.excluded), "back" in wanted ? wanted.back : null, concertId, workspaceId,
        now.formationId, JSON.stringify(now.assignments), JSON.stringify(now.excluded)]
    );
    if (saved.rowCount) { appChanged(); return {}; }
  }
  return { error: "S'està canviant ara mateix. Torna-ho a provar." };
}

// Cançons destacades de la setlist assignada, per a aquest assaig en
// concret (vegeu Concert.setlistHighlights) — la mateixa setlist pot
// repetir-se a diversos assaigs amb destacades diferents a cada un.
export async function setSetlistHighlightsAction(concertId: string, highlights: Record<string, boolean>): Promise<void> {
  const { workspaceId } = await requireConcertAccess(concertId, "admin");
  await db().query(
    "update concerts set setlist_highlights=$1 where id=$2 and workspace_id=$3",
    [JSON.stringify(highlights), concertId, workspaceId]
  );
  appChanged();
}

// Factura del client adjuntada a mà (PDF) — bloc "Client" de Despeses i
// facturació: no es genera, només es penja i es pot tornar a treure.
export async function uploadClientInvoiceAction(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  const concertId = String(formData.get("concertId") || "");
  const file = formData.get("file") as File | null;
  if (!concertId || !file) return { ok: false, error: "Falta el fitxer" };
  const { workspaceId, profile } = await requireConcertAccess(concertId, "admin");
  if (file.size > 15 * 1024 * 1024) return { ok: false, error: "Màxim 15 MB" };
  const full = await spaceProblem(file.size);
  if (full) return { ok: false, error: full };
  const buf = Buffer.from(await file.arrayBuffer());
  const id = "fl" + Date.now() + Math.floor(Math.random() * 1000);
  const mime = file.type || "application/pdf";
  const blobUrl = await uploadFileBlob("files/" + id, buf, mime);
  await db().query(
    "insert into files (id, workspace_id, band_id, song_id, name, mime, size, data, uploaded_by, blob_url) values ($1,$2,null,null,$3,$4,$5,null,$6,$7)",
    [id, workspaceId, file.name || "factura.pdf", mime, file.size, profile.name || "", blobUrl]
  );
  await db().query("update concerts set client_invoice_file_id=$1 where id=$2 and workspace_id=$3", [id, concertId, workspaceId]);
  appChanged();
  return { ok: true };
}

export async function removeClientInvoiceAction(concertId: string): Promise<void> {
  const { workspaceId } = await requireConcertAccess(concertId, "admin");
  await db().query("update concerts set client_invoice_file_id=null where id=$1 and workspace_id=$2", [concertId, workspaceId]);
  appChanged();
}
