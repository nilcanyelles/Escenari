import "server-only";

// Assistència i disponibilitat: set_my_attendance, set_attendance (canvis);
// get_my_unavailability (lectura); add_unavailability, delete_unavailability
// (canvis). Passen per les accions de l'app ((artist)/actions.ts,
// concerts/actions.ts).

import * as z from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { db } from "../../db";
import { getUnavailability } from "../../unavailability";
import { saveConcertAction } from "@/app/(app)/concerts/actions";
import { createUnavailabilityAction, deleteUnavailabilityAction, setMyAttendanceAction } from "@/app/(artist)/actions";
import { isHhMm, localToday, matchName } from "../core";
import {
  answerOf, can, eventFor, eventLine, isConvoked, listEvents, myGroups, requireProfile,
} from "../access";
import { bandRoster } from "../../roster";
import { isoDate } from "./events";
import {
  READ, ToolMessage, WRITE_ADD, WRITE_DELETE, WRITE_SET, callAction, confirm, eventId, guard, idempotencyKey, meterRead, ok, writeFlow,
  type Issue, type ToolDomain,
} from "./shared";

const ANSWER_TO_APP = { yes: "yes", no: "no", maybe: "potser" } as const;

const myAttendanceArgs = z.object({
  event_id: eventId,
  answer: z.enum(["yes", "no", "maybe", "clear"]).describe('The user\'s own answer: "yes" (coming), "no", "maybe", or "clear" to take it back.'),
  confirm,
  idempotency_key: idempotencyKey,
});
type MyAttendanceArgs = z.infer<typeof myAttendanceArgs>;

const attendanceArgs = z.object({
  event_id: eventId,
  person: z.string().min(1).max(120).describe("The person's name as in the group (get_event lists everyone called up)."),
  answer: z.enum(["yes", "no", "maybe", "pending"]).optional().describe('"pending" clears their answer.'),
  substitute: z.string().max(120).optional().describe('Who replaces them (often one of the group\'s substitutes); "" removes it.'),
  substitute_confirmed: z.boolean().optional().describe("Whether that substitute has confirmed."),
  confirm,
  idempotency_key: idempotencyKey,
});
type AttendanceArgs = z.infer<typeof attendanceArgs>;

const unavailabilityArgs = z.object({
  start_date: isoDate.describe("First day, YYYY-MM-DD."),
  end_date: isoDate.optional().describe("Last day, YYYY-MM-DD; left out, the same day."),
  title: z.string().max(120).optional().describe('Why, e.g. "Vacances"; left out, "No disponible".'),
  start_time: z.string().refine(isHhMm, "HH:MM").optional().describe("Only for part of a day: from HH:MM."),
  end_time: z.string().refine(isHhMm, "HH:MM").optional().describe("Only for part of a day: until HH:MM."),
  confirm,
  idempotency_key: idempotencyKey,
});
type UnavailabilityArgs = z.infer<typeof unavailabilityArgs>;

const deleteUnavailabilityArgs = z.object({
  id: z.string().min(1).max(80).describe("The unavailability's id, from get_my_unavailability."),
  confirm,
  idempotency_key: idempotencyKey,
});
type DeleteUnavailabilityArgs = z.infer<typeof deleteUnavailabilityArgs>;

function register(server: McpServer): void {
  server.registerTool("set_my_attendance", {
    title: "Answer my attendance",
    description: "The user's own answer to an event they are in: coming (yes), not coming (no), maybe, or clear it. " +
      "Answering yes removes any substitute the manager had put in their place.",
    inputSchema: myAttendanceArgs,
    annotations: WRITE_SET,
  }, guard<MyAttendanceArgs>("set_my_attendance", async (args, userId) => writeFlow({
    tool: "set_my_attendance", args, userId, ref: args.event_id,
    plan: async (a) => {
      const profile = await requireProfile();
      const { event: e, group: g } = await eventFor(profile, a.event_id);
      const errors: string[] = [];
      const warnings: string[] = [];
      if (!g.memberName) {
        errors.push(`This account is ${g.name}'s manager, not one of its members, so it has no attendance of its own there. To set someone's answer use set_attendance.`);
      } else if (!isConvoked(g.memberName, e)) {
        warnings.push(`${g.memberName} is not called up to this event.`);
      }
      if (e.status === "cancel·lat") warnings.push("This event is cancelled.");
      const to = a.answer === "clear" ? "pending" : a.answer;
      const from = g.memberName ? answerOf(e, g.memberName) : "pending";
      if (g.memberName && from === to) errors.push(`${g.memberName}'s answer is already ${to}.`);
      return {
        preview: { event: eventLine(e, g), person: g.memberName || undefined, from, to },
        payload: { e, g, to },
        errors, warnings,
      };
    },
    commit: async ({ e, g, to }, a) => {
      await callAction(() => setMyAttendanceAction(e.id, a.answer === "clear" ? null : ANSWER_TO_APP[a.answer as keyof typeof ANSWER_TO_APP]));
      // L'acció no diu si ha desat res (sense ser membre, torna sense fer res): es comprova.
      const { rows } = await db().query("select attendance->>$2 as v from concerts where id=$1", [e.id, g.memberName]);
      const now = rows[0]?.v ?? null;
      const expected = a.answer === "clear" ? null : ANSWER_TO_APP[a.answer as keyof typeof ANSWER_TO_APP];
      if (now !== expected) throw new ToolMessage("Escenari did not record the answer. Nothing was changed.");
      return { sentence: `${g.memberName}: ${to} for ${g.name} on ${e.date}.`, data: { status: "updated", event_id: e.id, answer: to } };
    },
  })));

  server.registerTool("set_attendance", {
    title: "Set someone's attendance",
    description: "For the manager or a group Admin: set one person's answer to an event (yes, no, maybe, pending) and/or who " +
      "substitutes them and whether that substitute confirmed.",
    inputSchema: attendanceArgs,
    annotations: WRITE_SET,
  }, guard<AttendanceArgs>("set_attendance", async (args, userId) => writeFlow({
    tool: "set_attendance", args, userId, ref: args.event_id,
    plan: async (a) => {
      const profile = await requireProfile();
      const { event: e, group: g } = await eventFor(profile, a.event_id);
      const errors: string[] = [];
      const warnings: string[] = [];
      const unresolved: Issue[] = [];
      const ambiguous: Issue[] = [];
      if (!can.editGig(g)) {
        return {
          preview: { event: eventLine(e, g) }, payload: null as never,
          errors: [`Setting other people's attendance in ${g.name} needs the manager or the group's Admin permission.`],
        };
      }
      if (a.answer === undefined && a.substitute === undefined && a.substitute_confirmed === undefined) {
        errors.push("Give an answer, a substitute or substitute_confirmed.");
      }
      const roster = bandRoster({ members: g.members, crew: g.crew }).map((p) => p.name);
      const m = matchName(a.person, roster);
      let person: string | null = null;
      if (m.status === "ok") person = m.name;
      else if (m.status === "ambiguous") ambiguous.push({ field: "person", as_given: a.person, candidates: m.candidates });
      else unresolved.push({ field: "person", as_given: a.person, candidates: m.candidates, note: `Not in ${g.name}'s team.` });
      if (person && !isConvoked(person, e)) warnings.push(`${person} is not called up to this event.`);

      let substitute: string | undefined = a.substitute?.trim();
      if (substitute) {
        const backups = g.backups.map((b) => b.name);
        const s = matchName(substitute, [...backups, ...roster]);
        if (s.status === "ok") substitute = s.name;
        else warnings.push(`"${substitute}" is not one of ${g.name}'s substitutes or members; it will be saved as written.`);
      }

      const attendance = { ...e.attendance };
      const substitutes = { ...e.substitutes };
      const substituteConfirmed = { ...e.substituteConfirmed };
      const noSubstitute = { ...e.noSubstitute };
      if (person) {
        if (a.answer === "pending") delete attendance[person];
        else if (a.answer) attendance[person] = ANSWER_TO_APP[a.answer];
        // Com setMyAttendanceAction: un "sí" treu el suplent que hi hagués.
        if (a.answer === "yes") { delete substitutes[person]; delete noSubstitute[person]; delete substituteConfirmed[person]; }
        if (substitute !== undefined) {
          if (substitute) { substitutes[person] = substitute; delete noSubstitute[person]; }
          else { delete substitutes[person]; delete substituteConfirmed[person]; }
        }
        if (a.substitute_confirmed !== undefined) {
          if (!substitutes[person]) errors.push(`${person} has no substitute to confirm.`);
          else substituteConfirmed[person] = a.substitute_confirmed;
        }
        if (a.answer === "yes" && substitute) errors.push("Someone coming (yes) has no substitute: leave one of the two out.");
      }
      const before = person ? { answer: answerOf(e, person), substitute: e.substitutes[person] || undefined, substitute_confirmed: e.substitutes[person] ? !!e.substituteConfirmed[person] : undefined } : undefined;
      const after = person ? {
        answer: ({ yes: "yes", no: "no", potser: "maybe" } as Record<string, string>)[attendance[person] || ""] || "pending",
        substitute: substitutes[person] || undefined,
        substitute_confirmed: substitutes[person] ? !!substituteConfirmed[person] : undefined,
      } : undefined;
      if (person && JSON.stringify(before) === JSON.stringify(after)) errors.push(`Nothing would change for ${person}.`);
      return {
        preview: { event: eventLine(e, g), person, before, after },
        payload: { e, g, attendance, substitutes, substituteConfirmed, noSubstitute, person },
        unresolved, ambiguous, errors, warnings,
      };
    },
    commit: async ({ e, g, attendance, substitutes, substituteConfirmed, noSubstitute, person }) => {
      // saveConcertAction ho desa tot: la fila tal com és, amb només l'assistència d'aquesta persona canviada.
      await callAction(() => saveConcertAction({
        id: e.id, bandId: e.bandId, bandName: g.name, date: e.date, time: e.time, exactTime: e.exactTime,
        venue: e.venue, city: e.city, address: e.address, festaEntitat: e.title, amount: e.amount, status: e.status,
        attendance, substitutes, substituteConfirmed, noSubstitute, convocatoriaExcluded: e.convocatoriaExcluded,
        formationId: e.formationId, formationAssignments: e.formationAssignments, contact: e.contact,
        canAnnounce: e.canAnnounce, announceAfter: e.announceAfter, ticketType: e.ticketType, skipDefaults: true,
      }));
      return { sentence: `${person}'s attendance for ${g.name} on ${e.date} updated.`, data: { status: "updated", event_id: e.id, person } };
    },
  })));

  server.registerTool("get_my_unavailability", {
    title: "My unavailable days",
    description: "The days the user marked themselves unavailable (holidays, other commitments) on their personal profile, " +
      "upcoming by default. Managers see these as warnings when calling people up.",
    inputSchema: z.object({ include_past: z.boolean().default(false) }),
    annotations: READ,
  }, guard<{ include_past: boolean }>("get_my_unavailability", async ({ include_past }, userId) => {
    await meterRead(userId, "get_my_unavailability", null);
    const profile = await requireProfile();
    const today = localToday(new Date());
    const all = await getUnavailability(profile.clerkUserId);
    const shown = include_past ? all : all.filter((u) => u.endDate >= today);
    return ok(shown.length ? `${shown.length} unavailable period${shown.length === 1 ? "" : "s"}.` : "No unavailable days marked.", {
      unavailable: shown.map((u) => ({
        id: u.id, title: u.title, start_date: u.startDate, end_date: u.endDate,
        ...(u.allDay ? { all_day: true } : { start_time: u.startTime || undefined, end_time: u.endTime || undefined }),
      })),
    });
  }));

  server.registerTool("add_unavailability", {
    title: "Mark me unavailable",
    description: "Mark the user unavailable for a day or a range of days (holidays, another commitment), all day unless times " +
      "are given. It is personal, for every group they play in. The preview lists the events they are called up to in those days.",
    inputSchema: unavailabilityArgs,
    annotations: WRITE_ADD,
  }, guard<UnavailabilityArgs>("add_unavailability", async (args, userId) => writeFlow({
    tool: "add_unavailability", args, userId, ref: null,
    plan: async (a) => {
      const profile = await requireProfile();
      const end = a.end_date ?? a.start_date;
      const errors: string[] = [];
      if (end < a.start_date) errors.push("end_date is before start_date.");
      const allDay = !a.start_time && !a.end_time;
      const groups = (await myGroups(profile)).filter((g) => g.memberName);
      const { rows } = errors.length ? { rows: [] } : await listEvents(groups, {
        from: a.start_date, to: end, kinds: null, includeCancelled: false, search: null, order: "asc", limit: 50,
      });
      const clashes = rows.filter(({ event, group }) => isConvoked(group.memberName, event));
      const warnings = clashes.length ? [`The user is called up to ${clashes.length} event${clashes.length === 1 ? "" : "s"} in those days (see clashes); marking unavailable does not answer them.`] : [];
      const input = {
        title: (a.title || "").trim() || "No disponible", startDate: a.start_date, endDate: end,
        startTime: allDay ? "" : a.start_time || "", endTime: allDay ? "" : a.end_time || "", allDay,
      };
      return {
        preview: {
          unavailable: { title: input.title, start_date: input.startDate, end_date: input.endDate, ...(allDay ? { all_day: true } : { start_time: input.startTime, end_time: input.endTime }) },
          clashes: clashes.map(({ event, group }) => eventLine(event, group)),
        },
        payload: input, errors, warnings,
      };
    },
    commit: async (input) => {
      const created = await callAction(() => createUnavailabilityAction(input));
      return {
        sentence: `Marked unavailable from ${created.startDate} to ${created.endDate}${created.title ? ` (${created.title})` : ""}.`,
        data: { status: "created", id: created.id },
      };
    },
  })));

  server.registerTool("delete_unavailability", {
    title: "Remove an unavailable period",
    description: "Remove one of the user's unavailable periods (get_my_unavailability gives the ids).",
    inputSchema: deleteUnavailabilityArgs,
    annotations: WRITE_DELETE,
  }, guard<DeleteUnavailabilityArgs>("delete_unavailability", async (args, userId) => writeFlow({
    tool: "delete_unavailability", args, userId, ref: null,
    plan: async (a) => {
      const profile = await requireProfile();
      const u = (await getUnavailability(profile.clerkUserId)).find((x) => x.id === a.id);
      if (!u) throw new ToolMessage(`No unavailable period with id "${a.id}". Call get_my_unavailability.`);
      return { preview: { unavailable: { id: u.id, title: u.title, start_date: u.startDate, end_date: u.endDate } }, payload: u };
    },
    commit: async (u) => {
      await callAction(() => deleteUnavailabilityAction(u.id));
      return { sentence: `Removed "${u.title}" (${u.startDate} to ${u.endDate}).`, data: { status: "deleted", id: u.id } };
    },
  })));
}

export const attendance: ToolDomain = {
  name: "attendance",
  instructions:
    "Answers are yes, no, maybe or pending. A musician answers for themselves with set_my_attendance; the manager or a group " +
    "Admin sets anyone's with set_attendance. Unavailable days are personal (all of the user's groups).",
  register,
};
