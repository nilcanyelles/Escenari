import { riderIdsOf } from "@/lib/rider-ids";
import { db } from "./db";
import { promoterView } from "./meals";
import { normalizeRouteSheet, type RouteSheet, type RouteSheetDefaults } from "./route-sheet";
import type { Vehicle } from "./types";
import { ALL_SHARE_SECTIONS } from "./share-sections";
import { recipientOf } from "./share-recipient";

function toDateStr(d: Date | string): string {
  if (typeof d === "string") return d.slice(0, 10);
  // Un Date d'una columna "date" de Postgres representa mitjanit LOCAL
  // d'aquell dia — amb toISOString() (que sempre passa a UTC) es podia
  // desplaçar un dia enrere segons la zona horària del servidor.
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

export type PublicShareFormData = {
  sections: string[];
  recipientName: string;
  alreadySubmitted: boolean;
  concert: {
    id: string;
    date: string;
    time: string;
    venue: string;
    city: string;
    festaEntitat: string;
    bandName: string;
    kind: "bolo" | "assaig" | "reunio" | "altre" | "premsa";
    canAnnounce: "" | "yes" | "no";
    announceAfter: string;
    ticketType: "" | "gratuit" | "pagament";
    address: string;
    exactTime: string;
  };
  routeSheet: RouteSheet;
  vehicles: Vehicle[];
  assignedRiders: { name: string; publicToken: string }[];
  agency: { name: string; logo: string } | null;
};

// Munta tot el que necessita PublicShareForm a partir d'una fila de
// share_links ja validada (existeix, no revocada, no caducada, i si té
// codi d'accés, ja s'ha comprovat) — compartit entre la ruta sense codi
// (page.tsx la crida directament) i verifyShareLinkAccessCodeAction (la
// crida un cop el codi és correcte).
export async function assemblePublicShareData(link: { id: string; concert_id: string; workspace_id: string; sections?: unknown; recipient_name: string; recipient_email?: string; submitted_at: unknown }): Promise<PublicShareFormData | null> {
  const pool = db();
  const c = (await pool.query("select * from concerts where id=$1 and workspace_id=$2", [link.concert_id, link.workspace_id])).rows[0];
  if (!c) return null;
  const band = (await pool.query("select vehicles, default_route_sheet from bands where id=$1", [c.band_id])).rows[0];
  // Riders assignats a aquest concert (només per veure'ls — s'editen a la
  // pestanya Documents del formulari normal, mai des d'aquí).
  const riderIds = riderIdsOf(c);
  const riders: { name: string; public_token: string }[] = riderIds.length
    ? (await pool.query("select name, public_token from riders where id = any($1) order by array_position($1, id)", [riderIds])).rows
    : [];
  const ws = (await pool.query("select name, logo from workspaces where id=$1", [link.workspace_id])).rows[0];

  await pool.query("update share_links set last_opened_at=now(), open_count = open_count + 1 where id=$1", [link.id]);

  return {
    sections: Array.isArray(link.sections) ? link.sections as string[] : ALL_SHARE_SECTIONS,
    recipientName: recipientOf({ recipientName: link.recipient_name || "", recipientEmail: link.recipient_email || "" }, c.contact).name,
    alreadySubmitted: !!link.submitted_at,
    concert: {
      id: c.id,
      date: toDateStr(c.date),
      time: c.time,
      venue: c.venue,
      city: c.city,
      festaEntitat: c.festa_entitat,
      bandName: c.band_name,
      kind: (c.kind || "bolo") as "bolo" | "assaig" | "reunio" | "altre" | "premsa",
      canAnnounce: (c.can_announce || "") as "" | "yes" | "no",
      announceAfter: c.announce_after || "",
      ticketType: (c.ticket_type || "") as "" | "gratuit" | "pagament",
      // "Adreça" (Lloc) i l'hora d'inici de la fase "Concert" (Horaris) són
      // el mateix camp que aquestes columnes — vegeu RouteSheetEditor i el
      // comentari de submitShareFormAction.
      address: c.address || "",
      exactTime: c.exact_time || "",
    },
    routeSheet: promoterView(normalizeRouteSheet(c.route_sheet as RouteSheet | null, { venue: c.venue, time: c.time }, band?.default_route_sheet as RouteSheetDefaults | null)),
    vehicles: band?.vehicles || [],
    assignedRiders: riders.map((r) => ({ name: r.name, publicToken: r.public_token })),
    agency: ws ? { name: ws.name || "", logo: ws.logo || "" } : null,
  };
}
