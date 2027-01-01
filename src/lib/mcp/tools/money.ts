import "server-only";

// Diners d'un bolo: get_event_money (lectura) i add_event_money (canvi), a
// través de saveTransactionAction (estadistiques/finance-actions.ts). Per al
// gestor, els admins del grup i qui hi té «Dades econòmiques», com a l'app.

import * as z from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { db } from "../../db";
import { moneyReady, storable } from "../../event-money";
import { formatCurrency } from "../../format";
import { currencyOf } from "../../route-sheet";
import { EXPENSE_CATEGORIES, EXPENSE_PAYER_LABELS, INCOME_CATEGORIES } from "../../finance";
import { saveTransactionAction } from "@/app/(app)/estadistiques/finance-actions";
import { normalizeName } from "../core";
import { can, eventFor, eventLine, requireProfile, type EventRow, type GroupAccess } from "../access";
import { isoDate } from "./events";
import {
  READ, ToolMessage, WRITE_ADD, callAction, confirm, eventId, guard, idempotencyKey, meterRead, ok, writeFlow, type ToolDomain,
} from "./shared";

function toDateStr(d: Date | string): string {
  if (typeof d === "string") return d.slice(0, 10);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

async function requireMoney(eventIdValue: string): Promise<{ e: EventRow; g: GroupAccess }> {
  const profile = await requireProfile();
  const { event: e, group: g } = await eventFor(profile, eventIdValue);
  if (!can.seeMoney(g)) throw new ToolMessage(`The money of ${g.name}'s events is only for the manager, the group's Admins and whoever has its «Dades econòmiques» permission.`);
  return { e, g };
}

// La categoria de l'app que correspon al que escriu l'assistent ("transport" → "Transport", "dietes" → "Dietes").
function categoryFor(kind: "expense" | "income", text: string): string | null {
  const list = kind === "expense" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  const q = normalizeName(text);
  return list.find((c) => normalizeName(c) === q) ?? list.find((c) => normalizeName(c).startsWith(q) && q.length >= 3) ?? null;
}

const addArgs = z.object({
  event_id: eventId,
  kind: z.enum(["expense", "income"]),
  category: z.string().min(1).max(60).describe(
    "What it is, a short label in the user's words (the gig page takes free text, e.g. \"benzina\"). The usual ones: expenses " +
    `${EXPENSE_CATEGORIES.join(", ")}; income ${INCOME_CATEGORIES.join(", ")}.`,
  ),
  amount: z.number().positive().max(10_000_000).describe("Euros, with up to two decimals."),
  date: isoDate.optional().describe("Left out: the event's date."),
  paid_by: z.enum(["agencia", "grup", "ambdos", "altre"]).optional().describe(
    'Expenses only — who bears it: "agencia" (the agency), "grup" (the group), "ambdos" (both, from the fee first), "altre" (a third party, e.g. the promoter).',
  ),
  third_party: z.string().max(120).optional().describe('With paid_by "altre": who.'),
  notes: z.string().max(500).optional(),
  member: z.string().max(120).optional().describe("Who it concerns (e.g. the musician paid, or who advanced the money)."),
  confirm,
  idempotency_key: idempotencyKey,
});
type AddArgs = z.infer<typeof addArgs>;

function register(server: McpServer): void {
  server.registerTool("get_event_money", {
    title: "Get a gig's money",
    description: "A gig's fee, whether it was paid, and its expense and income lines (category, amount, date, who bears it, notes), " +
      "with totals. For the manager, the group's Admins and whoever has its «Dades econòmiques» permission.",
    inputSchema: z.object({ event_id: eventId }),
    annotations: READ,
  }, guard<{ event_id: string }>("get_event_money", async ({ event_id }, userId) => {
    await meterRead(userId, "get_event_money", event_id);
    const { e, g } = await requireMoney(event_id);
    const { rows } = await db().query(
      "select * from transactions where concert_id=$1 and workspace_id=$2 order by tdate, id",
      [e.id, e.workspaceId],
    );
    const lines = rows.map((r) => ({
      id: r.id,
      kind: r.kind === "ingres" ? "income" : "expense",
      category: r.category,
      amount: Number(r.amount) || 0,
      date: toDateStr(r.tdate),
      ...(r.paid_by ? { paid_by: r.paid_by, paid_by_label: EXPENSE_PAYER_LABELS[r.paid_by as keyof typeof EXPENSE_PAYER_LABELS] } : {}),
      ...(r.payer_third_party ? { third_party: r.payer_third_party } : {}),
      ...(r.member ? { member: r.member } : {}),
      ...(r.notes ? { notes: r.notes } : {}),
    }));
    const income = lines.filter((l) => l.kind === "income").reduce((s, l) => s + l.amount, 0);
    const expenses = lines.filter((l) => l.kind === "expense").reduce((s, l) => s + l.amount, 0);
    return ok(`${g.name} on ${e.date}: fee ${formatCurrency(e.amount, currencyOf(e))}, ${lines.length} line${lines.length === 1 ? "" : "s"}.`, {
      event: eventLine(e, g),
      fee: e.amount,
      paid: e.paid,
      lines,
      totals: { income, expenses },
    });
  }));

  server.registerTool("add_event_money", {
    title: "Add an expense or income to a gig",
    description: "Record an expense (transport, equipment, food, rehearsal space, a musician's pay, promotion, other) or extra " +
      "income (tips, merch, grant…) against a gig, with who bears an expense. For the manager or the group's Admin; whoever has " +
      "its «Dades econòmiques» permission can add expenses only.",
    inputSchema: addArgs,
    annotations: WRITE_ADD,
  }, guard<AddArgs>("add_event_money", async (args, userId) => writeFlow({
    tool: "add_event_money", args, userId, ref: args.event_id,
    plan: async (a) => {
      const { e, g } = await requireMoney(a.event_id);
      const errors: string[] = [];
      const warnings: string[] = [];
      if (!can.money(g) && a.kind === "income") errors.push("Adding income needs the manager or the group's Admin permission.");
      if (!can.money(g) && a.member) errors.push("Tying an expense to a person needs the manager or the group's Admin permission: say who in notes instead.");
      // Com a la fitxa del bolo, la categoria és text lliure: si coincideix amb una de les habituals, s'escriu com aquella.
      const category = categoryFor(a.kind, a.category) ?? a.category.trim();
      if (a.kind === "income" && a.paid_by) errors.push("paid_by is for expenses only.");
      if (a.kind === "expense" && !a.paid_by) warnings.push("No paid_by given: who bears this expense stays unset (it can be set later in the app).");
      if (a.third_party && a.paid_by !== "altre") errors.push('third_party goes with paid_by "altre".');
      const amount = storable(a.amount, (await moneyReady()).cents);
      if (amount !== a.amount) warnings.push(`The amount is stored as ${formatCurrency(amount, currencyOf(e))}.`);
      const line = {
        kind: a.kind, category, amount, date: a.date ?? e.date,
        ...(a.paid_by ? { paid_by: a.paid_by, paid_by_label: EXPENSE_PAYER_LABELS[a.paid_by] } : {}),
        ...(a.third_party ? { third_party: a.third_party.trim() } : {}),
        ...(a.member ? { member: a.member.trim() } : {}),
        ...(a.notes ? { notes: a.notes.trim() } : {}),
      };
      return { preview: { event: eventLine(e, g), line }, payload: { e, g, category, amount, date: line.date }, errors, warnings };
    },
    commit: async ({ e, g, category, amount, date }, a) => {
      const res = await callAction(() => saveTransactionAction({
        id: null, kind: a.kind === "income" ? "ingres" : "despesa", category, amount, date, concertId: e.id,
        member: (a.member || "").trim(), fund: "", notes: (a.notes || "").trim(),
        paidBy: a.kind === "expense" ? a.paid_by : undefined, payerThirdParty: (a.third_party || "").trim(),
      }));
      return {
        sentence: `${a.kind === "income" ? "Income" : "Expense"} of ${formatCurrency(amount, currencyOf(e))} (${category}) added to ${g.name}'s gig on ${e.date}.`,
        data: { status: "created", id: res.id, event_id: e.id },
      };
    },
  })));
}

export const money: ToolDomain = {
  name: "money",
  instructions: "Amounts are whole euros. Money is for the manager, the group Admins and whoever has «Dades econòmiques», who sees it and adds expenses; others get a refusal.",
  register,
};
