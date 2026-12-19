import "server-only";
import { db } from "../db";
import { dayStartUtc, hourAgo } from "./core";

// El comptador del connector (taula mcp_usage, migrations/0072): lectures per
// hora, canvis per dia i les claus d'idempotència dels canvis confirmats.
// Sense la taula (migració encara no aplicada), les lectures funcionen igual
// i els canvis es refusen (usageCounts torna null).

function isMissingTable(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === "42P01";
}

export type UsageCounts = { dayWrites: number; hourReads: number };

export async function usageCounts(userId: string, now = new Date()): Promise<UsageCounts | null> {
  try {
    const day = dayStartUtc(now).toISOString();
    const hour = hourAgo(now).toISOString();
    const { rows } = await db().query(
      `select count(*) filter (where kind = 'write' and created_at >= $2::timestamptz)::int as day_writes,
              count(*) filter (where kind = 'read' and created_at >= $3::timestamptz)::int as hour_reads
       from mcp_usage
       where user_id = $1 and created_at >= least($2::timestamptz, $3::timestamptz)`,
      [userId, day, hour],
    );
    return { dayWrites: Number(rows[0]?.day_writes ?? 0), hourReads: Number(rows[0]?.hour_reads ?? 0) };
  } catch (err) {
    if (isMissingTable(err)) return null;
    throw err;
  }
}

export async function recordRead(userId: string, tool: string, ref: string | null): Promise<void> {
  try {
    await db().query("insert into mcp_usage (user_id, tool, kind, ref) values ($1, $2, 'read', $3)", [userId, tool, ref]);
  } catch (err) {
    if (!isMissingTable(err)) console.error("mcp recordRead failed", err);
  }
}

export async function findIdempotent(userId: string, key: string): Promise<{ tool: string; result: unknown } | null> {
  try {
    const { rows } = await db().query("select tool, result from mcp_usage where user_id = $1 and idempotency_key = $2", [userId, key]);
    return rows[0] ? { tool: String(rows[0].tool), result: rows[0].result ?? null } : null;
  } catch (err) {
    if (isMissingTable(err)) return null;
    throw err;
  }
}

// Reserva la fila d'un canvi (amb la seva clau). null = la clau ja hi era.
export async function reserveWrite(userId: string, tool: string, ref: string | null, key: string | null): Promise<number | null> {
  const { rows } = await db().query(
    `insert into mcp_usage (user_id, tool, kind, ref, idempotency_key)
     values ($1, $2, 'write', $3, $4)
     on conflict (user_id, idempotency_key) where idempotency_key is not null do nothing
     returning id`,
    [userId, tool, ref, key],
  );
  return rows[0] ? Number(rows[0].id) : null;
}

export async function finishWrite(userId: string, id: number, result: unknown): Promise<void> {
  await db().query("update mcp_usage set result = $3::jsonb where id = $1 and user_id = $2", [id, userId, JSON.stringify(result)]);
}

// Un canvi que ha fallat torna la seva fila: ni compta ni queda encallat.
export async function releaseWrite(userId: string, id: number): Promise<void> {
  await db().query("delete from mcp_usage where id = $1 and user_id = $2 and result is null", [id, userId]);
}
