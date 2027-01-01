"use server";

import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { requireBandAccess, requireConcertAccess } from "@/lib/band-access";
import { applyCallup, type CallupState } from "@/lib/callup";
import { gigFormationId, gigOf, type FormationDraft } from "@/lib/formations";

function revalidateFormations() {
  revalidatePath("/grup");
  revalidatePath("/concerts");
  revalidatePath("/artista");
}

// «gig»: només per a aquell bolo. Si encara no n'és, se'n fa una còpia i la del grup
// es queda com estava; la que ja era d'un bolo ho continua sent.
export async function saveFormationAction({ gig = "", ...input }: FormationDraft & { bandId: string; gig?: string }): Promise<{ id: string }> {
  const { workspaceId } = await requireBandAccess(input.bandId, "members");
  const pool = db(), own = gigOf(input.id || "");
  if (gig && !(await pool.query("select 1 from concerts where id=$1 and band_id=$2", [gig, input.bandId])).rows[0]) throw new Error("Aquest esdeveniment ja no hi és");
  const id = gig && own !== gig ? gigFormationId(gig) : input.id || "fm" + Date.now();
  if (gigOf(id)) input.preferred = false;
  // Només una formació preferida per grup — en marcar-ne una, es desmarquen
  // les altres (no cal que el client ho gestioni).
  if (input.preferred) await pool.query("update formations set preferred=false where band_id=$1 and id<>$2", [input.bandId, id]);
  await pool.query(
    `insert into formations (id, workspace_id, band_id, name, preferred, slots)
     values ($1,$2,$3,$4,$5,$6)
     on conflict (id) do update set name=$4, preferred=$5, slots=$6
     where formations.band_id = excluded.band_id`,
    [id, workspaceId, input.bandId, (input.name || "Formació").trim(), input.preferred, JSON.stringify(input.slots || [])]
  );
  revalidateFormations();
  return { id };
}

// Desa una formació des de la pantalla d'un bolo, i el bolo es queda amb ella. Qui hi
// tenia una plaça que encara hi és, la conserva; per a la resta es torna a mirar qui hi cap.
export async function saveGigFormationAction(concertId: string, f: FormationDraft, only: boolean): Promise<{ id: string; callup: CallupState } | { id: string; error: string }> {
  const { workspaceId, bandId } = await requireConcertAccess(concertId, "events"), pool = db();
  await requireBandAccess(bandId, "members");
  const band = (await pool.query("select members, crew from bands where id=$1", [bandId])).rows[0];
  const before = new Map<string, FormationDraft["slots"]>((await pool.query("select id, slots from formations where band_id=$1", [bandId])).rows.map((r) => [r.id, r.slots]));
  const { id } = await saveFormationAction({ ...f, bandId, gig: only ? concertId : undefined });
  for (let i = 0; i < 4; i++) {
    const c = (await pool.query("select formation_id, formation_assignments, convocatoria_excluded from concerts where id=$1 and workspace_id=$2", [concertId, workspaceId])).rows[0];
    if (!c) return { id, error: "Aquest esdeveniment ja no hi és." };
    const now = { formationId: c.formation_id || null, assignments: c.formation_assignments || {}, excluded: c.convocatoria_excluded || {} };
    const next = applyCallup(band, (x) => before.get(x), now, { formation: id, slots: f.slots });
    if ("error" in next) return { id, error: next.error };
    const saved = await pool.query(
      `update concerts set formation_id=$1, formation_assignments=$2, convocatoria_excluded=$3
       where id=$4 and workspace_id=$5 and formation_id is not distinct from $6
         and coalesce(formation_assignments, '{}'::jsonb) = $7::jsonb and coalesce(convocatoria_excluded, '{}'::jsonb) = $8::jsonb`,
      [next.formationId, JSON.stringify(next.assignments), JSON.stringify(next.excluded), concertId, workspaceId, now.formationId, JSON.stringify(now.assignments), JSON.stringify(now.excluded)]
    );
    if (saved.rowCount) { revalidateFormations(); revalidatePath("/calendari"); revalidatePath("/inici"); return { id, callup: next }; }
  }
  return { id, error: "La formació s'ha desat, però la convocatòria s'està canviant ara mateix. Torna-la a triar." };
}

export async function deleteFormationAction(bandId: string, formationId: string) {
  await requireBandAccess(bandId, "members");
  await db().query("delete from formations where id=$1 and band_id=$2", [formationId, bandId]);
  revalidateFormations();
}
