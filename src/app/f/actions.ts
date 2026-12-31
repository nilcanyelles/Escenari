"use server";

import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { cleanVenuePoint, keepHotelStay, normalizeRouteSheet, type RouteSheet, type RouteSheetDefaults, type VenuePoint } from "@/lib/route-sheet";
import { cleanAnswers, nextAnswers, shareFields, type ShareGig } from "@/lib/share-answers";
import { mergePromoterSheet } from "@/lib/share-merge";
import { ALL_SHARE_SECTIONS } from "@/lib/share-sections";
import { syncRouteSheetContactsToContacts } from "@/app/(app)/contactes/actions";
import { validShareLink } from "@/lib/share-link";
import { googlePlacesAutocomplete, googlePlaceDetails, photonSearch, photonReverseGeocode } from "@/lib/geo-search";
import { addressFromMapsLink } from "@/lib/maps-link";

export type ShareInfoPayload = {
  date: string;
  time: string;
  city: string;
  venue: string;
  festaEntitat: string;
  // Només per a bolos (vegeu "Informació general" a ConcertDetailView) —
  // l'import no hi és, expressament: és una dada sensible que qui omple el
  // formulari des de fora no ha de poder veure ni tocar.
  canAnnounce?: "" | "yes" | "no";
  announceAfter?: string;
  ticketType?: "" | "gratuit" | "pagament";
};

type LinkRow = { id: string; concert_id: string; workspace_id: string; sections?: unknown };

// El bolo tal com el veu el formulari, per saber què hi ha canviat el promotor.
async function gigOf(link: LinkRow, ref?: ShareGig): Promise<ShareGig | null> {
  const c = (await db().query(
    `select c.date::text as date, c.kind, c.time, c.venue, c.city, c.festa_entitat, c.can_announce, c.announce_after, c.ticket_type, c.address, c.exact_time, c.route_sheet, b.default_route_sheet
     from concerts c left join bands b on b.id=c.band_id where c.id=$1 and c.workspace_id=$2`, [link.concert_id, link.workspace_id])).rows[0];
  if (!c) return null;
  // Els camps per defecte, amb el recinte i l'hora d'abans: que canviïn no és cap resposta.
  const at = { venue: ref ? ref.venue : c.venue, time: ref ? ref.time : c.time };
  return {
    kind: c.kind || "bolo", date: (c.date || "").slice(0, 10), time: c.time || "", venue: c.venue || "", city: c.city || "", festaEntitat: c.festa_entitat || "",
    canAnnounce: c.can_announce || "", announceAfter: c.announce_after || "", ticketType: c.ticket_type || "", address: c.address || "", exactTime: c.exact_time || "",
    routeSheet: normalizeRouteSheet(c.route_sheet as RouteSheet | null, at, c.default_route_sheet as RouteSheetDefaults | null),
  };
}

// Apunta quins camps ha omplert ara el promotor (vegeu share-answers). Si dues
// persones desen alhora amb el mateix enllaç, no es perd el de cap de les dues.
async function noteAnswers(link: LinkRow, before: ShareGig | null) {
  const after = before && await gigOf(link, before);
  if (!before || !after) return;
  const sections = Array.isArray(link.sections) ? link.sections as string[] : ALL_SHARE_SECTIONS;
  const was = shareFields(before, sections), is = shareFields(after, sections);
  for (let go = 0; go < 4; go++) {
    const row = (await db().query("select answers from share_links where id=$1", [link.id])).rows[0];
    if (!row) return;
    const prev = cleanAnswers(row.answers), { answers, added } = nextAnswers(prev, was, is, new Date().toISOString());
    if (!added && answers.length === prev.length) return;
    const done = await db().query(
      `update share_links set answers=$2::jsonb, submitted_at=${added ? "now()" : answers.length ? "submitted_at" : "null"} where id=$1 and answers=$3::jsonb`,
      [link.id, JSON.stringify(answers), JSON.stringify(row.answers)]);
    if (done.rowCount) return;
  }
}

// Desa el que ha omplert el destinatari del formulari públic. L'enllaç es pot
// reutilitzar (editable fins que caduqui), però només toca els camps del seu
// àmbit — mai l'import ni l'estat.
export async function submitShareFormAction(token: string, payload: {
  info?: ShareInfoPayload;
  // Només les seccions que han canviat (vegeu mergePromoterSheet).
  routeSheet?: Partial<RouteSheet>;
  // L'"Hora exacta" (Informació general) i l'"Adreça" (Lloc, dins el full
  // de ruta) són el mateix camp que concerts.exact_time/concerts.address —
  // igual que a RouteSheetEditor, cal desar-los també a la columna en
  // directe, si no withLiveAddress/withLiveConcertStart poden tornar a
  // mostrar el valor vell la propera vegada que es carregui la pàgina
  // (vegeu route-sheet.ts).
  exactTime?: string;
  address?: string;
  venuePoint?: VenuePoint | null;
}): Promise<{ ok: boolean; error?: string }> {
  const link = await validShareLink(token);
  if (!link) return { ok: false, error: "Aquest enllaç ja no és vàlid." };

  const pool = db(), before = await gigOf(link);
  if (payload.info && (link.scope === "info" || link.scope === "both")) {
    const p = payload.info;
    await pool.query(
      `update concerts set date=$1, time=$2, city=$3, venue=$4, festa_entitat=$5, can_announce=$6, announce_after=$7, ticket_type=$8
       where id=$9 and workspace_id=$10`,
      [p.date, p.time, (p.city || "").trim(), (p.venue || "").trim(), (p.festaEntitat || "").trim(),
        p.canAnnounce || "", p.announceAfter || "", p.ticketType || "", link.concert_id, link.workspace_id]
    );
  }
  if (payload.routeSheet && (link.scope === "ruta" || link.scope === "both")) {
    const c = (await pool.query(
      "select c.route_sheet, c.venue, c.time, b.default_route_sheet from concerts c left join bands b on b.id=c.band_id where c.id=$1 and c.workspace_id=$2",
      [link.concert_id, link.workspace_id])).rows[0];
    if (!c) return { ok: false, error: "Aquesta actuació ja no existeix." };
    const current = normalizeRouteSheet(c.route_sheet as RouteSheet | null, { venue: c.venue, time: c.time }, c.default_route_sheet as RouteSheetDefaults | null);
    const next = mergePromoterSheet(current, payload.routeSheet, Array.isArray(link.sections) ? link.sections : ALL_SHARE_SECTIONS);
    await pool.query(
      "update concerts set route_sheet=$1 where id=$2 and workspace_id=$3",
      [JSON.stringify(keepHotelStay(next, c.route_sheet)), link.concert_id, link.workspace_id]
    );
    // Qui omple el formulari extern no veu ni tria entre els contactes ja
    // desats de l'agència (seria una fuita de dades cap a fora), però el
    // que hi escriu sí que s'hi incorpora — igual que quan es desa el full
    // de ruta des de dins de l'app.
    const contacts = payload.routeSheet.contacts;
    if (contacts && contacts.length) {
      await syncRouteSheetContactsToContacts(link.workspace_id, contacts);
      revalidatePath("/contactes");
    }
  }
  // "Adreça" i l'hora exacta són camps compartits (Informació general ↔
  // Full de ruta) — es poden editar des de qualsevol de les dues seccions
  // que hi hagi al formulari, per això no van lligats a l'àmbit ("info" o
  // "ruta") d'un dels dos blocs de més amunt.
  if (payload.exactTime != null) {
    await pool.query("update concerts set exact_time=$1 where id=$2 and workspace_id=$3", [payload.exactTime, link.concert_id, link.workspace_id]);
  }
  if (payload.address != null) {
    await pool.query("update concerts set address=$1 where id=$2 and workspace_id=$3", [payload.address, link.concert_id, link.workspace_id]);
  }
  const venuePoint = cleanVenuePoint(payload.venuePoint);
  if (venuePoint) {
    await pool.query("update concerts set route_sheet = coalesce(route_sheet, '{}'::jsonb) || jsonb_build_object('venuePoint', $1::jsonb) where id=$2 and workspace_id=$3", [JSON.stringify(venuePoint), link.concert_id, link.workspace_id]);
  }
  // El que ha escrit ja és desat: si l'apunt fallés, que no li digui que no.
  try { await noteAnswers(link, before); } catch (err) { console.error("noteAnswers:", err); }
  revalidatePath(`/concerts/${link.concert_id}`);
  return { ok: true };
}

export async function markLinkOpenedAction(token: string) {
  await db().query("update share_links set last_opened_at=now() where id=$1 and revoked=false and expires_at > now()", [token]);
}

// ---------- Cerca de recintes/adreces des del formulari públic ----------
// Mateixa API que fa servir l'app (src/lib/geo-search.ts), però validada
// per l'enllaç compartit en comptes de requireManagerAction — qui omple el
// formulari no té sessió ni és necessàriament gestor.

export async function searchVenuesGooglePublicAction(token: string, query: string): Promise<{ description: string; placeId: string }[]> {
  if (!(await validShareLink(token))) return [];
  return googlePlacesAutocomplete(query);
}

export async function getPlaceDetailsPublicAction(token: string, placeId: string): Promise<{ name: string; city: string; street: string; housenumber: string; lat: number | null; lon: number | null } | null> {
  if (!(await validShareLink(token))) return null;
  return googlePlaceDetails(placeId);
}

export async function searchVenuesPublicAction(token: string, query: string): Promise<{ description: string; name: string; city: string; street: string; housenumber: string; lat: number | null; lon: number | null; placeId: string }[]> {
  if (!(await validShareLink(token))) return [];
  return photonSearch(query);
}

export async function addressFromMapsLinkPublicAction(token: string, link: string) {
  if (!(await validShareLink(token))) return null;
  return addressFromMapsLink(String(link || "").slice(0, 2000));
}

export async function reverseGeocodePublicAction(token: string, lat: number, lon: number): Promise<{ street: string; housenumber: string; city: string } | null> {
  if (!(await validShareLink(token))) return null;
  return photonReverseGeocode(lat, lon);
}
