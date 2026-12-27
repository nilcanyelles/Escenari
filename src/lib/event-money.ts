import { db } from "./db";
import type { ExpenseClaim } from "./event-screen";

// Si la base de dades ja té les migracions 0079 (cèntims i qui ha apuntat cada
// despesa) i 0080 («He pagat jo»). Mentre no hi són, el Balanç funciona igual
// amb euros sencers i sense «He pagat jo».
export async function moneyReady(): Promise<{ cents: boolean; author: boolean; claims: boolean }> {
  const { rows } = await db().query(`select to_regclass('expense_claims') is not null as claims,
    (select data_type from information_schema.columns where table_schema=current_schema() and table_name='transactions' and column_name='amount') = 'double precision' as cents,
    exists(select 1 from information_schema.columns where table_schema=current_schema() and table_name='transactions' and column_name='created_by') as author`);
  return { cents: !!rows[0]?.cents, author: !!rows[0]?.author, claims: !!rows[0]?.claims };
}

// Un import tal com es pot desar. Mai menys de zero ni cap cosa que no sigui un número.
export const storable = (amount: number, cents: boolean): number => Math.max(0, cents ? Math.round(amount * 100) / 100 : Math.round(amount)) || 0;

// Les despeses que algú ha avançat. Sense «Dades econòmiques», només les seves.
export async function getClaims(concertId: string, clerkUserId: string, all: boolean): Promise<ExpenseClaim[]> {
  const { rows } = await db().query("select * from expense_claims where concert_id=$1 and ($2 or clerk_user_id=$3) order by created_at, id", [concertId, all, clerkUserId]);
  return rows.map((r) => ({
    id: r.id, member: r.member, title: r.concept, amount: Number(r.amount), mine: r.clerk_user_id === clerkUserId,
    // Acceptada, però després se n'ha eliminat la despesa.
    status: r.status === "acceptada" && !r.transaction_id ? "treta" : r.status,
  }));
}
