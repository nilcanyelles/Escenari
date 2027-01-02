"use server";

import { db } from "@/lib/db";
import { appChanged } from "@/lib/fresh";
import { requireManagerAction, runsBand, visibleBandIds } from "@/lib/current-user";
import { requireConcertAccess } from "@/lib/band-access";
import { normalize } from "@/lib/text";
import { syncClientToContacts } from "@/app/(app)/contactes/actions";

/** Els grups que porta qui ho demana; null, tots els de l'agència. */
async function mine(): Promise<string[] | null> {
  const only = await visibleBandIds();
  return only && [...only];
}

export async function updateConcertFieldAction(id: string, field: "bandName" | "city" | "venue" | "amount" | "date" | "status", value: string | number) {
  const { workspaceId } = await requireManagerAction(), only = await mine();
  const pool = db();
  const columns: Record<string, string> = { bandName: "band_name", city: "city", venue: "venue", amount: "amount", date: "date", status: "status" };
  const col = columns[field];
  if (!col) return;
  await pool.query(`update concerts set ${col} = $1 where id = $2 and workspace_id = $3 and ($4::text[] is null or band_id = any($4))`, [value, id, workspaceId, only]);
  appChanged();
}

export async function cycleConcertStatusAction(id: string) {
  const { workspaceId } = await requireManagerAction();
  const pool = db();
  const order = ["confirmat", "pendent", "cancel·lat"];
  const row = (await pool.query("select status from concerts where id=$1 and workspace_id=$2 and ($3::text[] is null or band_id = any($3))", [id, workspaceId, await mine()])).rows[0];
  if (!row) return;
  const next = order[(order.indexOf(row.status) + 1) % order.length];
  await pool.query("update concerts set status=$1 where id=$2 and workspace_id=$3", [next, id, workspaceId]);
  appChanged();
}

export async function updateBandFieldAction(id: string, field: "name" | "rate", value: string | number) {
  const profile = await requireManagerAction(), { workspaceId } = profile;
  if (!runsBand(profile, id, workspaceId)) return;
  const pool = db();
  const col = field === "name" ? "name" : "rate";
  await pool.query(`update bands set ${col} = $1 where id = $2 and workspace_id = $3`, [value, id, workspaceId]);
  if (field === "name") {
    await pool.query("update concerts set band_name = $1 where band_id = $2 and workspace_id = $3", [value, id, workspaceId]);
  }
  appChanged();
}

// "concertId": quan ve de la fitxa d'un concert (l'admin del grup omplint
// les dades fiscals del client per generar-ne la factura) — es comprova que
// el client sigui realment el d'aquell concert abans de deixar-lo editar;
// sense concertId (des de la Base de dades), només el gestor.
export async function upsertClientDetailsAction(clientName: string, field: "cif" | "nom" | "address", value: string, concertId?: string) {
  let workspaceId: string;
  if (concertId) {
    const access = await requireConcertAccess(concertId, "admin");
    const c = (await db().query("select venue from concerts where id=$1", [concertId])).rows[0];
    if (!c || normalize(c.venue) !== normalize(clientName)) throw new Error("Aquest client no correspon a aquest concert");
    workspaceId = access.workspaceId;
  } else {
    ({ workspaceId } = await requireManagerAction());
  }
  const pool = db();
  await pool.query(
    `insert into client_details (client_name, cif, nom, address, workspace_id) values ($1, '', '', '', $2)
     on conflict (workspace_id, client_name) do nothing`,
    [clientName, workspaceId]
  );
  await pool.query(`update client_details set ${field} = $1 where client_name = $2 and workspace_id = $3`, [value, clientName, workspaceId]);
  const cd = (await pool.query("select cif, nom, address from client_details where client_name=$1 and workspace_id=$2", [clientName, workspaceId])).rows[0];
  await syncClientToContacts(workspaceId, clientName, cd);
  appChanged();
}

