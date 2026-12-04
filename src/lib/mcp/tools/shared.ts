import "server-only";

// El que comparteixen totes les eines del connector (un domini = un fitxer
// al costat d'aquest, registrat a ./index.ts):
//
//   guard          — l'usuari surt del token VERIFICAT, l'eina s'executa com
//                    a ell (lib/acting-user) i els errors es tornen missatges
//   ok / fail      — les dues formes de resultat
//   meterRead      — lectures i previsualitzacions: límit per hora
//   writeFlow      — previsualitza → confirm=true → canvi comptat, amb clau
//                    d'idempotència, al voltant d'una server action de l'app
//   callAction     — crida una server action i en tradueix els errors
//   schemas        — confirm, idempotency_key, group_id, event_id
//   anotacions     — READ, WRITE_ADD, WRITE_SET, WRITE_DELETE
//   ToolDomain     — el que exporta cada domini

import * as z from "zod";
import type { CallToolResult, McpServer, ServerContext, ToolAnnotations } from "@modelcontextprotocol/server";
import { runAsActingUser } from "../../acting-user";
import { ToolMessage, cleanIdempotencyKey, commitGate, idempotencyDecision, readAllowed, writeAllowed, WRITES_PER_DAY } from "../core";
import { finishWrite, findIdempotent, recordRead, releaseWrite, reserveWrite, usageCounts } from "../usage";

export { ToolMessage };

// ── Resultats ───────────────────────────────────────────────────────────────

export const ok = (sentence: string, data: Record<string, unknown>): CallToolResult => ({
  content: [{ type: "text", text: `${sentence}\n\n${JSON.stringify(data)}` }],
  structuredContent: { message: sentence, ...data },
});

export const fail = (message: string, data?: Record<string, unknown>): CallToolResult => ({
  content: [{ type: "text", text: data ? `${message}\n\n${JSON.stringify(data)}` : message }],
  structuredContent: { error: message, ...(data ?? {}) },
  isError: true,
});

// ── Qui crida ───────────────────────────────────────────────────────────────

// L'id de Clerk que withMcpAuth ha verificat per a aquesta petició (src/app/api/mcp/route.ts).
function userOf(ctx: ServerContext): string {
  const id = ctx.http?.authInfo?.extra?.userId;
  if (typeof id !== "string" || !id) throw new ToolMessage("Not signed in to Escenari. Reconnect the Escenari connector.");
  return id;
}

// Embolcall de cada eina: l'usuari surt del token verificat (mai dels
// arguments) i l'eina s'executa com a ell, de manera que les server actions
// que crida hi veuen el mateix usuari a getProfile que amb una sessió del
// navegador. És l'únic lloc on es fixa l'usuari que actua.
export function guard<A>(tool: string, run: (args: A, userId: string) => Promise<CallToolResult>) {
  return async (args: A, ctx: ServerContext): Promise<CallToolResult> => {
    try {
      const userId = userOf(ctx);
      return await runAsActingUser(userId, () => run(args, userId));
    } catch (err) {
      const e = toToolError(err);
      if (e instanceof ToolMessage) return fail(e.message);
      console.error(`mcp ${tool} failed`, err);
      return fail("Something went wrong on Escenari. Nothing was saved. Please try again.");
    }
  };
}

// Lectures i previsualitzacions: una fila comptada; refusada passat el límit per hora.
export async function meterRead(userId: string, tool: string, ref: string | null): Promise<void> {
  const counts = await usageCounts(userId);
  if (counts && !readAllowed(counts.hourReads)) {
    throw new ToolMessage("Too many Escenari requests in the last hour. Please wait a little and try again.");
  }
  await recordRead(userId, tool, ref);
}

// ── Anotacions i esquemes comuns ────────────────────────────────────────────

export const READ: ToolAnnotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
// Afegeix (un esdeveniment, una despesa): mai esborra res.
export const WRITE_ADD: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
// Fixa valors: sobreescriu, i dues crides iguals deixen el mateix estat.
export const WRITE_SET: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };
// Esborra: el client hauria de preguntar abans.
export const WRITE_DELETE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };

export const groupId = z.string().min(1).max(80).describe("The group id, from list_groups.");
export const eventId = z.string().min(1).max(80).describe("The event id, from list_events.");
export const confirm = z.boolean().default(false).describe(
  "false (default): check everything and return a preview; nothing is saved. Show the preview to the user, and only after " +
  "they agree call again with confirm=true and the same arguments.",
);
export const idempotencyKey = z.string().min(1).max(200).optional().describe(
  "Any unique string for this change (e.g. a UUID). Retrying with the same key returns the first result instead of saving twice.",
);

// ── Cridar les server actions de l'app ──────────────────────────────────────

// Errors que les accions de l'app llancen expressament, com els ha de dir l'assistent.
const ACTION_ERRORS: Record<string, string> = {
  "Sessió no vàlida": "Not signed in to Escenari. Reconnect the Escenari connector.",
  "Sessió d'artista no vàlida": "Not signed in to Escenari. Reconnect the Escenari connector.",
  "Sessió de gestor no vàlida": "Only the group's manager can do that.",
  "Grup no trobat": "That group no longer exists. Call list_groups.",
  "Sense accés a aquest grup": "This account has no access to that group. Call list_groups.",
  "El gestor no t'ha donat aquest permís": "The group's manager has not given this account permission to do that.",
  "Concert no trobat": "That event no longer exists. Call list_events.",
  "Aquest concert no és d'aquest grup": "That event belongs to another group.",
  "Moviment no trobat": "That expense or income no longer exists.",
};

function nextDigest(err: unknown): string | null {
  const d = (err as { digest?: unknown } | null)?.digest;
  return typeof d === "string" ? d : null;
}

const UNSAFE_MESSAGE = /relation|column|syntax|constraint|violates|duplicate key|null value|neon|fetch failed|ECONN|timeout|undefined|TypeError|\bsql\b/i;

// L'error d'una acció de l'app, com a ToolMessage si és un dels expressos
// (coneguts, o curts i en text pla); si no, l'error tal qual (→ el missatge
// genèric del guard).
export function toToolError(err: unknown): unknown {
  if (err instanceof ToolMessage) return err;
  const digest = nextDigest(err);
  if (digest?.startsWith("NEXT_HTTP_ERROR_FALLBACK;404") || digest === "NEXT_NOT_FOUND") {
    return new ToolMessage("Escenari could not find that. Nothing was changed.");
  }
  if (digest?.startsWith("NEXT_REDIRECT")) {
    return new ToolMessage("Escenari answered with a page redirect; check the change in the app.");
  }
  if (!(err instanceof Error) || err.constructor !== Error) return err;
  const msg = err.message.trim();
  if (ACTION_ERRORS[msg]) return new ToolMessage(ACTION_ERRORS[msg]);
  if (msg && msg.length <= 160 && !UNSAFE_MESSAGE.test(msg)) return new ToolMessage(`Escenari could not do that: ${msg}`);
  return err;
}

// Crida una server action de l'app tal qual (mateixa validació, mateixos
// permisos, mateix revalidatePath) com a l'usuari que el guard ha fixat.
export async function callAction<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    throw toToolError(err);
  }
}

// ── Canvis: previsualitza, confirma, compta ─────────────────────────────────

export type WriteOutcome = { sentence: string; data: Record<string, unknown> };

export interface Issue { field: string; as_given: string; candidates: string[]; note?: string }

// El que torna el `plan` d'un canvi: què canviarà, què el bloqueja i què necessita `commit`.
export interface WritePlan<P> {
  preview: Record<string, unknown>;
  payload: P;
  unresolved?: Issue[];
  ambiguous?: Issue[];
  // Qualsevol error bloqueja confirm=true.
  errors?: string[];
  warnings?: string[];
}

export interface WriteFlow<A, P> {
  tool: string;
  args: A & { confirm: boolean; idempotency_key?: string };
  userId: string;
  // El grup o l'esdeveniment que toca (per al comptador).
  ref: string | null;
  // Valida i descriu el canvi. Només llegeix: no escriu mai. S'executa a la previsualització I abans de desar.
  plan: (args: A) => Promise<WritePlan<P>>;
  // Ho fa, cridant la server action de l'app (amb callAction), que torna a
  // comprovar l'usuari i els permisos.
  commit: (payload: P, args: A) => Promise<WriteOutcome>;
}

// La resposta per a un confirm amb una clau ja feta servir: el resultat
// desat ("ja fet"), espera si encara s'executa, o refús si és d'una altra
// acció. null per a una clau nova. Es mira ABANS de tornar a planificar,
// perquè un reintent després d'un èxit digui "ja fet" en comptes de fallar
// la validació d'un canvi que ja hi és.
async function idempotentReplay(userId: string, tool: string, rawKey: string | undefined): Promise<CallToolResult | null> {
  const key = cleanIdempotencyKey(rawKey);
  if (!key) return null;
  const existing = await findIdempotent(userId, key);
  const decision = idempotencyDecision(existing, tool);
  if (decision === "replay") {
    const prior = existing!.result as WriteOutcome;
    return ok(`Already done with this idempotency_key — nothing saved again. ${prior.sentence}`, { ...prior.data, replayed: true });
  }
  if (decision === "in_progress") return fail("A call with this idempotency_key is still running. Wait a moment, then retry with the same key.");
  if (decision === "conflict") return fail("This idempotency_key was already used for a different action. Use a new key.");
  return null;
}

async function meteredWrite(userId: string, tool: string, ref: string | null, rawKey: string | undefined, write: () => Promise<WriteOutcome>): Promise<CallToolResult> {
  const key = cleanIdempotencyKey(rawKey);
  const counts = await usageCounts(userId);
  if (!counts) return fail("Changes from ChatGPT and Claude are not switched on yet on Escenari. Nothing was saved.");
  if (!writeAllowed(counts.dayWrites)) {
    return fail(`This account reached today's limit of ${WRITES_PER_DAY} changes from ChatGPT/Claude. Nothing was saved; it resets at 00:00 UTC.`);
  }
  const id = await reserveWrite(userId, tool, ref, key);
  if (id == null) {
    return (await idempotentReplay(userId, tool, rawKey)) ?? fail("This idempotency_key is already in use. Retry with the same key in a moment.");
  }
  try {
    const outcome = await write();
    await finishWrite(userId, id, outcome);
    return ok(outcome.sentence, outcome.data);
  } catch (err) {
    await releaseWrite(userId, id).catch(() => {});
    throw err;
  }
}

// El canvi estàndard. Amb confirm=false (o amb res per resoldre) planifica i
// torna la previsualització, comptada com a lectura; amb confirm=true i tot
// resolt, desa dins de meteredWrite: clau d'idempotència, límit diari, una
// fila reservada (que es torna si el commit falla).
export async function writeFlow<A, P>(o: WriteFlow<A, P>): Promise<CallToolResult> {
  const { args, userId, tool } = o;
  if (args.confirm) {
    const done = await idempotentReplay(userId, tool, args.idempotency_key);
    if (done) return done;
  }
  const plan = await o.plan(args);
  const unresolved = plan.unresolved ?? [];
  const ambiguous = plan.ambiguous ?? [];
  const errors = plan.errors ?? [];
  const body = { ...plan.preview, unresolved, ambiguous, errors, warnings: plan.warnings ?? [] };
  const gate = commitGate({ confirm: args.confirm, unresolved: unresolved.length, ambiguous: ambiguous.length, errors: errors.length });
  if (gate !== "commit") {
    await meterRead(userId, tool, o.ref);
    const settled = unresolved.length + ambiguous.length + errors.length === 0;
    return gate === "preview"
      ? ok(settled
          ? "Preview only — nothing saved. Show it to the user; call again with confirm=true to save."
          : "Preview only — nothing saved. Some details need settling first (see unresolved / ambiguous / errors).",
        { status: "preview", ...body })
      : fail("Not saved: some details are not settled (see unresolved / ambiguous / errors).", { status: "blocked", ...body });
  }
  return meteredWrite(userId, tool, o.ref, args.idempotency_key, async () => {
    try {
      return await o.commit(plan.payload, args);
    } catch (err) {
      throw toToolError(err);
    }
  });
}

// ── Dominis ─────────────────────────────────────────────────────────────────

// Un mòdul de domini (./groups, ./events, …): les seves eines i el que
// l'assistent n'ha de saber (surt amb escenari_actions action=<nom>).
export interface ToolDomain {
  name: string;
  instructions?: string;
  register: (server: McpServer) => void;
}
