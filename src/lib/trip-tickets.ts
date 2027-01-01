import { randomUUID } from "node:crypto";
import { db } from "./db";
import { deleteFileBlob, spaceProblem, uploadFileBlob } from "./blob-storage";
import type { TripTicket, TripTransport } from "./trips";

// Bitllets (PDF) dels transports públics d'un viatge. Són files normals de
// "files", amb un id que comença per "tk": així no surten barrejats amb els
// fitxers generals del grup, i l'id no es pot endevinar.
const PREFIX = "tk";
const MAX_TICKET_BYTES = 20 * 1024 * 1024;

export async function saveTicket(bandId: string, workspaceId: string, who: string, file: File): Promise<{ ticket?: TripTicket; error?: string }> {
  if (file.size > MAX_TICKET_BYTES) return { error: "pesa més de 20 MB" };
  const buf = Buffer.from(await file.arrayBuffer());
  // Pel contingut i no pel nom: un PDF comença sempre per "%PDF-".
  if (!buf.subarray(0, 1024).includes("%PDF-")) return { error: "no és un PDF" };
  const full = await spaceProblem(buf.length);
  if (full) return { error: full.charAt(0).toLowerCase() + full.slice(1).replace(/\.$/, "") };
  const id = PREFIX + randomUUID().replace(/-/g, "");
  const name = (file.name || "bitllet.pdf").trim().slice(0, 200);
  const url = await uploadFileBlob("files/" + id, buf, "application/pdf");
  await db().query(
    `insert into files (id, workspace_id, band_id, song_id, name, mime, size, data, uploaded_by, blob_url)
     values ($1,$2,$3,null,$4,'application/pdf',$5,null,$6,$7)`, [id, workspaceId, bandId, name, buf.length, who, url]);
  return { ticket: { id, name } };
}

export const ticketIds = (transports: TripTransport[]) => transports.flatMap((x) => (x.tickets || []).map((k) => k.id));

// Només els bitllets que són de veritat d'aquest grup.
export async function ownTickets(bandId: string, transports: TripTransport[]): Promise<TripTransport[]> {
  const ids = ticketIds(transports);
  if (!ids.length) return transports;
  const { rows } = await db().query("select id, name from files where band_id=$1 and id = any($2) and id like 'tk%'", [bandId, ids]);
  const names = new Map<string, string>(rows.map((r) => [r.id, r.name]));
  return transports.map((x) => ({ ...x, tickets: (x.tickets || []).filter((k) => names.has(k.id)).map((k) => ({ id: k.id, name: names.get(k.id)! })) }));
}

// Esborra, d'aquests bitllets, els que cap viatge del grup ja no fa servir.
export async function deleteUnusedTickets(bandId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { rows } = await db().query(
    `delete from files f where f.band_id=$1 and f.id = any($2) and f.id like 'tk%'
       and not exists (select 1 from trips t where t.band_id=$1 and t.transports::text like '%' || f.id || '%')
     returning f.blob_url`, [bandId, ids]);
  await Promise.all(rows.map((r) => r.blob_url && deleteFileBlob(r.blob_url).catch(() => { /* orfe al magatzem: no ha de bloquejar res */ })));
}
