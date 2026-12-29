"use server";

import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import type { Person } from "@/lib/types";
import { requireManagerAction } from "@/lib/current-user";
import { requireBandAccess } from "@/lib/band-access";
import { syncBandPeopleToContacts } from "@/app/(app)/contactes/actions";
import { getOrCreatePersonProfile } from "@/lib/person-profile";
import { inTransaction, renameInBand, renameProfile } from "@/lib/rename-person";

// Els músics/crew viuen dins dels grups (sense identitat pròpia): la mateixa
// persona pot aparèixer a diversos grups com a entrades independents amb el
// mateix nom. Editar el seu contacte actualitza totes les entrades que
// coincideixin de nom a tots els grups, perquè es vegi com una sola persona.
// Els instruments ja NO es toquen aquí: són propis de la persona
// (updatePersonInstrumentsAction) i, dins de cada grup, un subconjunt propi
// (updateMembershipInstrumentsAction) — vegeu els comentaris de sota.
// En canviar el nom, tot el que en penja (assistència, places, viatges...) hi va darrere.
export async function updatePersonContactAction(data: { name: string; newName?: string; phone: string; email: string }): Promise<{ ok: boolean; error?: string }> {
  const { workspaceId } = await requireManagerAction();
  const name = (data.name || "").trim();
  if (!name) return { ok: true };
  const newName = (data.newName || "").trim() || name;
  const phone = (data.phone || "").trim();
  const email = (data.email || "").trim();

  const res = await inTransaction(() => db().connect(), async (q) => {
    const { rows } = await q("select id, members, crew from bands where workspace_id=$1 order by id for update", [workspaceId]);
    for (const row of rows) {
      const patch = (list: Person[]) => list.map((p) => (p.name === name ? { ...p, phone, email } : p));
      const members: Person[] = row.members || [], crew: Person[] = row.crew || [];
      if (![...members, ...crew].some((p) => p.name === name)) continue;
      await q("update bands set members=$1, crew=$2 where id=$3", [JSON.stringify(patch(members)), JSON.stringify(patch(crew)), row.id]);
      await renameInBand(q, row.id, name, newName);
    }
    const profile = (await q("select id from person_profiles where workspace_id=$1 and lower(person_name)=lower($2)", [workspaceId, name])).rows[0];
    if (profile) await renameProfile(q, profile.id, workspaceId, newName);
  });
  if (!res.ok) return res;

  await syncBandPeopleToContacts(workspaceId, [{ name: newName, role: "", phone, email }]);

  revalidatePath("/grups");
  revalidatePath("/contactes");
  return { ok: true };
}

// Instrument/funció d'una persona dins d'UN grup concret (a diferència del
// contacte i els instruments propis, el rol pot variar de grup a grup).
export async function updateMembershipRoleAction(data: { bandId: string; listType: "members" | "crew"; name: string; role: string }) {
  const { workspaceId } = await requireManagerAction();
  const pool = db();
  const name = (data.name || "").trim();
  if (!name || !data.bandId) return;
  const role = (data.role || "").trim();
  const column = data.listType === "crew" ? "crew" : "members";

  const { rows } = await pool.query(`select ${column} as list from bands where id=$1 and workspace_id=$2`, [data.bandId, workspaceId]);
  if (!rows.length) return;
  const list: Person[] = rows[0].list || [];
  const next = list.map((p) => (p.name === name ? { ...p, role } : p));
  await pool.query(`update bands set ${column}=$1 where id=$2 and workspace_id=$3`, [JSON.stringify(next), data.bandId, workspaceId]);

  revalidatePath("/grups");
}

// Instruments PROPIS d'una persona (person_profiles.instruments) —
// independents de cap grup: és "tot el que sap tocar", i a cada grup se'n
// tria un subconjunt (updateMembershipInstrumentsAction). Es poden editar
// en qualsevol moment, com el telèfon o el correu.
export async function getPersonInstrumentsAction(name: string): Promise<string[]> {
  const { workspaceId } = await requireManagerAction();
  const trimmed = (name || "").trim();
  if (!trimmed) return [];
  const row = (await db().query(
    "select instruments from person_profiles where workspace_id=$1 and lower(person_name)=lower($2)",
    [workspaceId, trimmed]
  )).rows[0];
  return row?.instruments || [];
}

export async function updatePersonInstrumentsAction(name: string, instruments: string[]) {
  const { workspaceId } = await requireManagerAction();
  const trimmed = (name || "").trim();
  if (!trimmed) return;
  const clean = (instruments || []).filter((i) => i && i.trim());
  const pool = db();
  const token = await getOrCreatePersonProfile(workspaceId, trimmed);
  await pool.query("update person_profiles set instruments=$1 where id=$2", [JSON.stringify(clean), token]);

  // Neteja: si un instrument surt de la llista pròpia, tampoc té sentit que
  // es quedi marcat com a tocat a cap grup.
  const allowed = new Set(clean.map((i) => i.toLowerCase()));
  const { rows } = await pool.query("select id, members, crew from bands where workspace_id=$1", [workspaceId]);
  for (const row of rows) {
    let changed = false;
    const prune = (list: Person[]) => list.map((p) => {
      if (p.name !== trimmed || !p.instruments?.length) return p;
      const kept = p.instruments.filter((i) => allowed.has(i.toLowerCase()));
      if (kept.length === p.instruments.length) return p;
      changed = true;
      return { ...p, instruments: kept };
    });
    const members = prune(row.members || []);
    const crew = prune(row.crew || []);
    if (changed) {
      await pool.query("update bands set members=$1, crew=$2 where id=$3", [JSON.stringify(members), JSON.stringify(crew), row.id]);
    }
  }

  revalidatePath("/grups");
  revalidatePath("/contactes");
}

// Quins dels instruments propis d'una persona toca en UN grup concret —
// sempre un subconjunt del que torna getPersonInstrumentsAction, però cada
// grup en pot triar un de diferent (p. ex. a un grup només hi toca la
// gralla, a un altre també el baix).
export async function updateMembershipInstrumentsAction(data: { bandId: string; listType: "members" | "crew"; name: string; instruments: string[] }) {
  const { workspaceId } = await requireManagerAction();
  const pool = db();
  const name = (data.name || "").trim();
  if (!name || !data.bandId) return;
  const instruments = (data.instruments || []).filter((i) => i && i.trim());
  const column = data.listType === "crew" ? "crew" : "members";

  const { rows } = await pool.query(`select ${column} as list from bands where id=$1 and workspace_id=$2`, [data.bandId, workspaceId]);
  if (!rows.length) return;
  const list: Person[] = rows[0].list || [];
  const next = list.map((p) => (p.name === name ? { ...p, instruments } : p));
  await pool.query(`update bands set ${column}=$1 where id=$2 and workspace_id=$3`, [JSON.stringify(next), data.bandId, workspaceId]);

  revalidatePath("/grups");
}

// Sense caràcters ambigus (0/O, 1/I/L).
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function generateJoinCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}

export async function generateJoinCodeAction(bandId: string): Promise<string | null> {
  // Gestor, o membre amb el permís "Admin" en aquest grup.
  const { workspaceId } = await requireBandAccess(bandId, "admin");
  const pool = db();
  let joinCode = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    joinCode = generateJoinCode();
    const clash = (await pool.query("select 1 from bands where join_code=$1", [joinCode])).rows[0];
    if (!clash) break;
  }
  const { rowCount } = await pool.query("update bands set join_code=$1, join_code_active=true where id=$2 and workspace_id=$3", [joinCode, bandId, workspaceId]);
  if (!rowCount) return null;
  revalidatePath("/grups");
  revalidatePath("/grup");
  revalidatePath("/artista/grup");
  return joinCode;
}
