"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getArtistConcertsFull } from "@/lib/artist-data";
import { requireConcertAccess } from "@/lib/band-access";
import { calledPeople } from "@/lib/callup";
import { getBands, getConcertById } from "@/lib/data";
import { db } from "@/lib/db";
import { moneyReady, storable } from "@/lib/event-money";
import { EXPENSE_PAYER_LABELS, rowToTransaction, type ExpensePayer } from "@/lib/finance";
import { getFormations } from "@/lib/formation-data";
import { computePayouts, rescale } from "@/lib/payouts";
import type { MemberPerms } from "@/lib/types";
import { attempt, No, type Result } from "@/lib/refusal";

// Les despeses des de la pestanya Balanç: «Afegeix una despesa» i «He pagat jo».
// Quan canvien, un repartiment ja desat es torna a quadrar amb el que queda, amb
// les mateixes proporcions, com fa el formulari. Els canvis d'un mateix bolo van
// en fila (amb el bolo bloquejat).

export type ExpenseInput = { title: string; amount: number; payer: ExpensePayer; third?: string };

const MAX = 1_000_000;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const newId = (prefix: string) => prefix + randomUUID().replace(/-/g, "").slice(0, 20);

async function enter(concertId: string, perm?: keyof MemberPerms) {
  const access = await requireConcertAccess(concertId, perm);
  const row = (await db().query("select to_char(date, 'YYYY-MM-DD') as date, coalesce(kind, 'bolo') as kind from concerts where id=$1", [concertId])).rows[0];
  if (row?.kind !== "bolo") throw new No("Només els bolos tenen despeses.");
  return { ...access, id: concertId, date: row.date as string, userId: access.profile.clerkUserId, ready: await moneyReady() };
}
type Ctx = Awaited<ReturnType<typeof enter>>;

function money(c: Ctx, title: unknown, amount: unknown): { title: string; amount: number } {
  const concept = text(title, 80), n = Number(amount), value = Number.isFinite(n) ? storable(n, c.ready.cents) : 0;
  if (!concept) throw new No("Falta el concepte.");
  if (!(value > 0)) throw new No("Falta l'import.");
  if (value > MAX) throw new No("L'import és massa gran. Repassa'l.");
  return { title: concept, amount: value };
}
function payerOf(v: unknown): ExpensePayer {
  if (typeof v !== "string" || !Object.hasOwn(EXPENSE_PAYER_LABELS, v)) throw new No("Falta dir qui la paga.");
  return v as ExpensePayer;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Query = (sql: string, args?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>;
async function change(c: Ctx, run: (query: Query) => Promise<void>) {
  // A qui s'ha de tornar a repartir: els que hi van.
  const [concert, bands, formations] = await Promise.all([getConcertById(c.workspaceId, c.id), getBands(c.workspaceId), getFormations(c.bandId)]);
  const slots = formations.find((f) => f.id === concert?.formationId)?.slots;
  const names = concert ? calledPeople(bands.find((b) => b.id === c.bandId), concert, slots, concert.formationAssignments).map((p) => p.name) : [];
  const client = await db().connect(), query: Query = (sql, args) => client.query(sql, args);
  try {
    await query("begin");
    const r = (await query("select amount, agency_pct, agency_assumes_expenses, payouts from concerts where id=$1 for update", [c.id])).rows[0];
    const count = async () => computePayouts({
      attendance: {}, substitutes: {}, amount: Number(r.amount) || 0, payouts: r.payouts || {}, agencyPct: r.agency_pct == null ? undefined : Number(r.agency_pct), agencyAssumesExpenses: r.agency_assumes_expenses !== false,
    }, null, (await query("select * from transactions where concert_id=$1 and kind='despesa'", [c.id])).rows.map(rowToTransaction));
    const before = await count();
    await run(query);
    const after = await count();
    if (before.saved && names.length && before.bandPool !== after.bandPool) await query("update concerts set payouts=$2 where id=$1", [c.id, JSON.stringify(rescale(after, names))]);
    await query("commit");
  } catch (err) { await query("rollback").catch(() => {}); throw err; } finally { client.release(); }
}

async function insert(c: Ctx, query: Query, x: { title: string; amount: number; payer: ExpensePayer; third?: string; notes?: string; author: string }): Promise<string> {
  const id = newId("tx");
  await query(
    `insert into transactions (id, workspace_id, kind, category, amount, tdate, concert_id, notes, paid_by, payer_third_party) values ($1,$2,'despesa',$3,$4,$5,$6,$7,$8,$9)`,
    [id, c.workspaceId, x.title, x.amount, c.date, c.id, x.notes || "", x.payer, x.payer === "altre" ? text(x.third, 80) : ""]);
  if (c.ready.author) await query("update transactions set created_by=$2 where id=$1", [id, x.author]);
  return id;
}

async function act(run: () => Promise<void>): Promise<Result> {
  const r = await attempt(run);
  if (!r.error) for (const p of ["/concerts", "/estadistiques", "/artista"]) revalidatePath(p);
  return r;
}

export async function addExpenseAction(concertId: string, input: ExpenseInput): Promise<Result> {
  return act(async () => {
    const c = await enter(concertId, "finances"), x = money(c, input?.title, input?.amount), payer = payerOf(input?.payer);
    await change(c, async (query) => { await insert(c, query, { ...x, payer, third: input.third, author: c.userId }); });
  });
}

// La pot treure un admin o qui l'ha apuntada.
export async function removeExpenseAction(concertId: string, id: string): Promise<Result> {
  return act(async () => {
    const c = await enter(concertId, "finances");
    await change(c, async (query) => {
      const row = (await query("select * from transactions where id=$1 and concert_id=$2 and kind='despesa'", [id, c.id])).rows[0];
      if (!row) return; // ja no hi és
      if (!c.perms.admin && !(row.created_by && row.created_by === c.userId)) throw new No("Aquesta despesa només la pot treure un admin o qui l'ha apuntada.");
      await query("delete from transactions where id=$1", [id]);
    });
  });
}

// ---- «He pagat jo» ----

const LATER = "«He pagat jo» encara no està disponible.";

export async function sendClaimAction(concertId: string, input: { title: string; amount: number }): Promise<Result> {
  return act(async () => {
    const c = await enter(concertId);
    if (!c.ready.claims) throw new No(LATER);
    // Només qui és del grup i ja veu aquest bolo a la seva llista.
    const row = (await db().query("select member_name from band_members where band_id=$1 and clerk_user_id=$2", [c.bandId, c.userId])).rows[0];
    if (!row || !(await getArtistConcertsFull(c.userId, { id: c.id })).length) throw new No("Només ho pot enviar qui hi està convocat.");
    const x = money(c, input?.title, input?.amount);
    const { rowCount } = await db().query(
      `insert into expense_claims (id, workspace_id, concert_id, clerk_user_id, member, concept, amount)
       select $1,$2,$3,$4,$5,$6,$7 where (select count(*) from expense_claims where concert_id=$3 and clerk_user_id=$4 and status='pendent') < 20`,
      [newId("ec"), c.workspaceId, c.id, c.userId, row.member_name, x.title, x.amount]);
    if (!rowCount) throw new No("Ja en tens moltes per acceptar. Espera que un admin les revisi.");
  });
}

// Qui l'ha enviat la pot treure mentre no l'hagin acceptada.
export async function withdrawClaimAction(concertId: string, id: string): Promise<Result> {
  return act(async () => {
    const c = await enter(concertId);
    if (!c.ready.claims) throw new No(LATER);
    const { rowCount } = await db().query("delete from expense_claims where id=$1 and concert_id=$2 and clerk_user_id=$3 and (status<>'acceptada' or transaction_id is null)", [id, c.id, c.userId]);
    if (!rowCount) throw new No("Aquesta despesa ja està acceptada.");
  });
}

export async function acceptClaimAction(concertId: string, id: string, input: { payer: ExpensePayer; third?: string }): Promise<Result> {
  return act(async () => {
    const c = await enter(concertId, "admin"), payer = payerOf(input?.payer);
    if (!c.ready.claims) throw new No(LATER);
    await change(c, async (query) => {
      const row = await waiting(c, query, id);
      const tx = await insert(c, query, { title: row.concept, amount: storable(Number(row.amount), c.ready.cents), payer, third: input.third, notes: `Avançada per ${row.member}`, author: row.clerk_user_id });
      await query("update expense_claims set status='acceptada', transaction_id=$2, decided_by=$3, decided_at=now() where id=$1", [id, tx, c.userId]);
    });
  });
}

export async function rejectClaimAction(concertId: string, id: string): Promise<Result> {
  return act(async () => {
    const c = await enter(concertId, "admin");
    if (!c.ready.claims) throw new No(LATER);
    await change(c, async (query) => {
      await waiting(c, query, id);
      await query("update expense_claims set status='rebutjada', decided_by=$2, decided_at=now() where id=$1", [id, c.userId]);
    });
  });
}

async function waiting(c: Ctx, query: Query, id: string) {
  const row = (await query("select * from expense_claims where id=$1 and concert_id=$2 for update", [id, c.id])).rows[0];
  if (!row) throw new No("Qui l'havia enviada l'ha tret.");
  if (row.status !== "pendent") throw new No(row.status === "acceptada" ? "Aquesta despesa ja estava acceptada." : "Aquesta despesa ja estava rebutjada.");
  return row;
}
