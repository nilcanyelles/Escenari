"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireBandAccess } from "@/lib/band-access";
import { requireManagerAction } from "@/lib/current-user";
import { groupPctReady } from "@/lib/event-money";
import { CURRENCIES } from "@/lib/format";

// El que es desa des de la configuració del grup i no tenia cap altre lloc. Qui
// ho pot canviar és qui ja podia: la descripció, el caixet i la moneda, només qui gestiona el
// grup des de l'agència; la comissió, també els admins (com a cada bolo).
type Saved = { ok: boolean; error?: string };

function revalidateBand() {
  for (const p of ["/grup", "/artista/grup", "/concerts", "/base-de-dades"]) revalidatePath(p);
}

export async function saveBandAboutAction(bandId: string, input: { bio: string; activeSince: string }): Promise<Saved> {
  const { isManager, workspaceId } = await requireBandAccess(bandId, "admin");
  if (!isManager) return { ok: false, error: "Només ho pot canviar qui gestiona el grup" };
  const since = (input.activeSince || "").trim();
  if (since && !/^\d{4}$/.test(since)) return { ok: false, error: "L'any ha de tenir quatre xifres" };
  await db().query("update bands set bio=$1, active_since=$2 where id=$3 and workspace_id=$4", [(input.bio || "").trim().slice(0, 2000), since, bandId, workspaceId]);
  revalidateBand();
  return { ok: true };
}

export async function saveBandRateAction(bandId: string, rate: number): Promise<Saved> {
  const { isManager, workspaceId } = await requireBandAccess(bandId, "admin");
  if (!isManager) return { ok: false, error: "Només ho pot canviar qui gestiona el grup" };
  if (!Number.isFinite(rate) || rate < 0 || rate > 10_000_000) return { ok: false, error: "Aquest import no val" };
  await db().query("update bands set rate=$1 where id=$2 and workspace_id=$3", [Math.round(rate), bandId, workspaceId]);
  revalidateBand();
  return { ok: true };
}

// La moneda dels bolos nous. Els que ja hi ha es queden amb la que tenien.
export async function saveBandCurrencyAction(bandId: string, currency: string): Promise<Saved> {
  const { isManager, workspaceId } = await requireBandAccess(bandId, "admin");
  if (!isManager) return { ok: false, error: "Només ho pot canviar qui gestiona el grup" };
  if (!Object.hasOwn(CURRENCIES, currency)) return { ok: false, error: "Aquesta moneda no val" };
  await db().query("update bands set default_route_sheet = coalesce(default_route_sheet, '{}'::jsonb) || jsonb_build_object('currency', $1::text) where id=$2 and workspace_id=$3", [currency, bandId, workspaceId]);
  revalidateBand();
  return { ok: true };
}

export async function saveBandPctAction(bandId: string, pct: number): Promise<Saved> {
  const { workspaceId } = await requireBandAccess(bandId, "admin");
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { ok: false, error: "Ha de ser un percentatge entre 0 i 100" };
  if (!(await groupPctReady())) return { ok: false, error: "Encara no es pot desar la comissió del grup" };
  await db().query("update bands set agency_pct=$1 where id=$2 and workspace_id=$3", [pct, bandId, workspaceId]);
  revalidateBand();
  return { ok: true };
}

export type BandContents = { events: number; invoices: number; songs: number; setlists: number; riders: number };
/** El que es perdria en eliminar el grup. Només per a qui el pot eliminar. */
export async function bandContentsAction(bandId: string): Promise<BandContents | null> {
  const { workspaceId, agencyOwner } = await requireManagerAction();
  if (!agencyOwner) return null;
  const { rows } = await db().query(
    `select (select count(*)::int from concerts where band_id=b.id) as events,
            (select count(*)::int from invoices where concert_id in (select id from concerts where band_id=b.id)) as invoices,
            (select count(*)::int from songs where band_id=b.id) as songs,
            (select count(*)::int from setlists where band_id=b.id) as setlists,
            (select count(*)::int from riders where band_id=b.id) as riders
     from bands b where b.id=$1 and b.workspace_id=$2`,
    [bandId, workspaceId]
  );
  return rows[0] || null;
}
