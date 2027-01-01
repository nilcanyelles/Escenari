import "server-only";

// Esdeveniments: list_events, get_event (lectures); create_gig, create_event,
// update_event, delete_event (canvis). Cada canvi passa per la server action
// de l'app que fa el mateix des de la web (concerts/actions.ts).

import * as z from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { db } from "../../db";
import { dietesIndex, shownMeals } from "../../meals";
import { formatCurrency } from "../../format";
import { rsItemHasContent, type RouteSheet } from "../../route-sheet";
import {
  createEventAction, deleteConcertAction, saveConcertAction, setConcertPaidAction, setConcertStatusAction, type SaveConcertInput,
} from "@/app/(app)/concerts/actions";
import {
  addDays, eventTimes, isHhMm, isIsoDate, localToday, matchName, slotOf, TIME_SLOTS,
} from "../core";
import {
  answerOf, can, convokedPeople, eventFor, eventLine, groupFor, isConvoked, listEvents, myGroups, requireProfile, sameDayEvents,
  unavailableOn, type EventKind, type EventRow, type GroupAccess,
} from "../access";
import { bandRoster } from "../../roster";
import {
  READ, ToolMessage, WRITE_ADD, WRITE_DELETE, WRITE_SET, callAction, confirm, eventId, groupId, guard, idempotencyKey, meterRead, ok,
  writeFlow, type Issue, type ToolDomain,
} from "./shared";
import { liveSchedule, shownHour } from "../../event-hour";

// ── Esquemes ────────────────────────────────────────────────────────────────

export const isoDate = z.string().refine(isIsoDate, "Use a real date as YYYY-MM-DD.");
const hhmm = z.string().refine(isHhMm, "Use a 24-hour time as HH:MM.");
const timeSlot = z.enum(Object.keys(TIME_SLOTS) as [string, ...string[]]).describe(
  'Rough time of day when there is no exact time: "Matí" (morning), "Migdia" (midday), "Tarda" (afternoon), "Vespre" (evening), "Matinada" (small hours).',
);
const statusText = z.string().max(20).describe(
  'Gig status: "confirmat" (confirmed), "pendent" (pending), "reservat" (on hold) or "cancel·lat" (cancelled).',
);
const contactSchema = z.object({
  name: z.string().max(120).optional(),
  phone: z.string().max(40).optional(),
  email: z.string().max(160).optional(),
  company: z.string().max(160).optional().describe("Their organisation, e.g. the comissió de festes."),
}).describe("The organiser's contact for this gig.");

const STATUS_ALIASES: Record<string, EventRow["status"]> = {
  confirmat: "confirmat", confirmed: "confirmat", confirmado: "confirmat",
  pendent: "pendent", pending: "pendent", pendiente: "pendent",
  reservat: "reservat", reserved: "reservat", hold: "reservat", reservado: "reservat",
  "cancel·lat": "cancel·lat", "cancel.lat": "cancel·lat", cancelat: "cancel·lat", cancelled: "cancel·lat", canceled: "cancel·lat", cancelado: "cancel·lat",
};
// L'estat tal com el desa l'app, a partir del que escrigui l'assistent
// ("cancelled", "cancel.lat", "Confirmat"…); null si no se'n reconeix cap.
export function cleanStatus(s: string | undefined): EventRow["status"] | null {
  if (!s) return null;
  const k = s.trim().toLowerCase();
  return STATUS_ALIASES[k] ?? STATUS_ALIASES[k.replace(/[.∙•⋅]/g, "·")] ?? null;
}

// Igualtat de valors (els objectes, sense importar l'ordre de les claus).
function sameValue(a: unknown, b: unknown): boolean {
  const canon = (v: unknown): unknown => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([x], [y]) => x.localeCompare(y)))
    : v;
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
}

const KIND_LABEL: Record<EventKind, string> = { bolo: "gig", assaig: "rehearsal", reunio: "meeting", altre: "event", premsa: "press" };

// ── Com es mostren ──────────────────────────────────────────────────────────

function nonEmpty(o: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) continue;
    if (typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0) continue;
    out[k] = v;
  }
  return out;
}

// El full de ruta, només amb el que té contingut (sense enllaços a fitxers).
function routeSheetOf(e: EventRow, g: GroupAccess): Record<string, unknown> | undefined {
  const own = e.routeSheet as Partial<RouteSheet> | null;
  if (!own || typeof own !== "object") return undefined;
  const rs = { ...own, schedule: liveSchedule(own.schedule, e) };
  const live = e;
  const pick = <K extends keyof RouteSheet>(section: K) =>
    ((rs[section] || []) as unknown[]).filter((it) => rsItemHasContent(section, it, live)) as Record<string, unknown>[];
  const dietes = rs.hospitalitat?.[dietesIndex(rs.hospitalitat)] as unknown;
  const out = nonEmpty({
    place: pick("lloc").map((i) => nonEmpty({ label: i.label, value: i.value, plates: i.plates, link: i.link })),
    schedule: pick("schedule").map((i) => nonEmpty({ phase: i.phase, start: i.start, end: i.end, highlighted: i.highlight ? true : undefined })),
    contacts: can.contacts(g) ? pick("contacts").map((i) => nonEmpty({ role: i.role, name: i.name, phone: i.phone, company: i.company })) : undefined,
    hospitality: pick("hospitalitat").map((i) => nonEmpty({
      label: i.label, value: i.value, included: i.included, phone: i.phone, location: i.location, check_in: i.checkIn, check_out: i.checkOut,
      arranged_by: i.arrangedBy, restaurants: i === dietes ? shownMeals(rs).map((m) => nonEmpty({ meal: m.name, time: m.time, place: m.value, map: m.href })) : undefined,
    })),
    technical: pick("tecnic").map((i) => nonEmpty({ label: i.label, value: i.value, included: i.included, status: i.status })),
  });
  return Object.keys(out).length ? out : undefined;
}

function eventDetail(e: EventRow, g: GroupAccess): Record<string, unknown> {
  const people = convokedPeople(g, e).map((p) => nonEmpty({
    name: p.name,
    role: p.role !== (p.instruments || []).join(", ") ? p.role : undefined,
    instruments: p.instruments,
    answer: answerOf(e, p.name),
    substitute: e.substitutes[p.name],
    substitute_confirmed: e.substitutes[p.name] ? !!e.substituteConfirmed[p.name] : undefined,
    no_substitute: e.noSubstitute[p.name] || undefined,
  }));
  const notConvoked = g.access === "manager" || g.perms.seeAllEvents
    ? bandRoster({ members: g.members, crew: g.crew }).filter((p) => !isConvoked(p.name, e)).map((p) => p.name)
    : [];
  return nonEmpty({
    ...eventLine(e, g),
    address: e.address,
    ticket_type: e.ticketType,
    can_announce: e.canAnnounce,
    announce_after: e.announceAfter,
    contact: can.contacts(g) ? nonEmpty(e.contact) : undefined,
    people,
    not_convoked: notConvoked,
    route_sheet: routeSheetOf(e, g),
  });
}

// Avisos comuns d'una data: passada, altres esdeveniments del grup aquell
// dia, i qui s'ha marcat "no disponible".
async function dateWarnings(g: GroupAccess, date: string, excludeId: string | null): Promise<{ warnings: string[]; same_day: unknown[]; unavailable: unknown[] }> {
  const warnings: string[] = [];
  if (date < localToday(new Date())) warnings.push(`${date} is in the past.`);
  const [same, away] = await Promise.all([sameDayEvents(g.id, date, excludeId), unavailableOn(g.id, date)]);
  if (same.length) warnings.push(`${g.name} already has ${same.length} event${same.length === 1 ? "" : "s"} on ${date} (see same_day_events).`);
  if (away.length) warnings.push(`${away.length} member${away.length === 1 ? " is" : "s are"} marked unavailable on ${date} (see unavailable_members).`);
  return {
    warnings,
    same_day: same.map((e) => nonEmpty({ id: e.id, kind: e.kind, time_slot: slotOf(e.time), exact_time: shownHour(e), title: e.title, venue: e.venue, city: e.city, status: e.status })),
    unavailable: away,
  };
}

// ── Lectures ────────────────────────────────────────────────────────────────

const listArgs = z.object({
  group_id: groupId.optional().describe("Only this group; left out, every group the account can see."),
  from: isoDate.optional().describe("First date, YYYY-MM-DD. Left out: today (upcoming events), unless only `to` is given."),
  to: isoDate.optional().describe("Last date, YYYY-MM-DD. For past events give `to` (e.g. yesterday) and leave `from` out: newest first."),
  kind: z.enum(["bolo", "assaig", "reunio", "altre", "premsa"]).optional().describe('"bolo" (gig), "assaig" (rehearsal), "reunio" (meeting), "altre" (other), "premsa" (press: interviews, press conferences, photo shoots).'),
  include_cancelled: z.boolean().default(false),
  search: z.string().max(80).optional().describe("Text in the title/organiser, venue, address or city."),
  limit: z.number().int().min(1).max(200).default(50),
});
type ListArgs = z.infer<typeof listArgs>;

const getArgs = z.object({ event_id: eventId });

// ── Canvis ──────────────────────────────────────────────────────────────────

const createGigArgs = z.object({
  group_id: groupId,
  date: isoDate.describe("The gig's date, YYYY-MM-DD."),
  exact_time: hhmm.optional().describe("Start time of the concert itself, HH:MM (24h), if known: it goes to the «Concert» phase of the schedule."),
  time_slot: timeSlot.optional(),
  title: z.string().max(200).optional().describe('Who books it: the festival, comissió de festes, venue or client, e.g. "Festa Major de Gràcia".'),
  venue: z.string().max(200).optional().describe("The stage or venue; left out, \"Sala per determinar\"."),
  address: z.string().max(300).optional(),
  city: z.string().max(120).optional().describe("Town; left out, the group's own town."),
  fee: z.number().min(0).max(10_000_000).optional().describe("The fee (caixet) in euros; left out, the group's default fee."),
  status: statusText.optional().describe('Left out: "pendent". "confirmat" (confirmed), "pendent", "reservat" (on hold), "cancel·lat".'),
  ticket_type: z.enum(["gratuit", "pagament"]).optional().describe('"gratuit" (free entry) or "pagament" (paid tickets).'),
  can_announce: z.enum(["yes", "no"]).optional().describe("Whether it may be announced publicly yet."),
  announce_after: isoDate.optional().describe("When can_announce is no: from which date it may be announced."),
  contact: contactSchema.optional(),
  confirm,
  idempotency_key: idempotencyKey,
});
type CreateGigArgs = z.infer<typeof createGigArgs>;

const createEventArgs = z.object({
  group_id: groupId,
  kind: z.enum(["assaig", "reunio", "altre", "premsa"]).describe('"assaig" (rehearsal), "reunio" (meeting), "premsa" (press: interviews, press conferences, photo shoots) or "altre" (anything else). For a gig use create_gig.'),
  title: z.string().max(200).optional(),
  date: isoDate.describe("The (first) date, YYYY-MM-DD."),
  exact_time: hhmm.optional().describe("Start time, HH:MM (24h)."),
  time_slot: timeSlot.optional(),
  venue: z.string().max(200).optional(),
  address: z.string().max(300).optional(),
  city: z.string().max(120).optional(),
  invited: z.array(z.string().min(1).max(120)).max(100).optional().describe("Names of the people called to it; left out, the whole group."),
  repeat: z.object({
    every: z.enum(["week", "two_weeks", "month"]),
    times: z.number().int().min(2).max(30).describe("How many events in all, the first included."),
  }).optional().describe("Repeat it, e.g. a weekly rehearsal: {\"every\":\"week\",\"times\":8}."),
  confirm,
  idempotency_key: idempotencyKey,
});
type CreateEventArgs = z.infer<typeof createEventArgs>;

const updateArgs = z.object({
  event_id: eventId,
  date: isoDate.optional(),
  exact_time: z.union([hhmm, z.literal("")]).optional().describe('Start time HH:MM of the concert (or rehearsal, meeting…) itself; "" clears it. Events show the first highlighted phase of the schedule instead, if there is one.'),
  time_slot: timeSlot.optional(),
  title: z.string().max(200).optional().describe("The organiser (for a gig) or the title (rehearsal, meeting)."),
  venue: z.string().max(200).optional(),
  address: z.string().max(300).optional(),
  city: z.string().max(120).optional(),
  fee: z.number().min(0).max(10_000_000).optional().describe("The fee (caixet) in euros."),
  status: statusText.optional(),
  paid: z.boolean().optional().describe("Whether the gig has been paid (cobrat)."),
  ticket_type: z.enum(["gratuit", "pagament", ""]).optional(),
  can_announce: z.enum(["yes", "no", ""]).optional(),
  announce_after: z.union([isoDate, z.literal("")]).optional(),
  contact: contactSchema.optional().describe("Fields given replace those of the gig's contact; the rest stay."),
  confirm,
  idempotency_key: idempotencyKey,
});
type UpdateArgs = z.infer<typeof updateArgs>;

const deleteArgs = z.object({ event_id: eventId, confirm, idempotency_key: idempotencyKey });
type DeleteArgs = z.infer<typeof deleteArgs>;

// Les dates d'una sèrie, com les calcula createEventAction.
function seriesDates(first: string, repeat: CreateEventArgs["repeat"]): string[] {
  if (!repeat) return [first];
  const [y, m, d] = first.split("-").map(Number);
  const out: string[] = [];
  for (let i = 0; i < repeat.times; i++) {
    if (repeat.every === "month") {
      const dt = new Date(Date.UTC(y, m - 1 + i, d));
      out.push(dt.toISOString().slice(0, 10));
    } else {
      out.push(addDays(first, i * (repeat.every === "two_weeks" ? 14 : 7)));
    }
  }
  return out;
}

function register(server: McpServer): void {
  server.registerTool("list_events", {
    title: "List events",
    description: "Events (gigs, rehearsals, meetings, other) of the user's groups in a date range, upcoming by default: id, group, " +
      "kind, date, time, title/organiser, venue, city, status, the fee and whether it was paid (when the user may see money), the " +
      "user's own answer and the attendance counts. A musician sees only the events they are called to, unless the manager lets them see all.",
    inputSchema: listArgs,
    annotations: READ,
  }, guard<ListArgs>("list_events", async (a, userId) => {
    await meterRead(userId, "list_events", a.group_id ?? null);
    const profile = await requireProfile();
    const all = await myGroups(profile);
    const groups = a.group_id ? all.filter((g) => g.id === a.group_id) : all;
    if (a.group_id && !groups.length) throw new ToolMessage(`No group with id "${a.group_id}" on this account. Call list_groups.`);
    const today = localToday(new Date());
    const pastOnly = !a.from && !!a.to && a.to < today;
    const from = a.from ?? (pastOnly ? null : today);
    const { rows, more } = await listEvents(groups, {
      from, to: a.to ?? null, kinds: a.kind ? [a.kind] : null, includeCancelled: a.include_cancelled,
      search: a.search ?? null, order: pastOnly ? "desc" : "asc", limit: a.limit,
    });
    const range = `${from ?? "the start"} to ${a.to ?? "the end"}`;
    return ok(
      rows.length ? `${rows.length}${more ? "+" : ""} event${rows.length === 1 ? "" : "s"} from ${range}.` : `No events from ${range}.`,
      { from, to: a.to ?? null, events: rows.map(({ event, group }) => eventLine(event, group)), ...(more ? { more: true } : {}) },
    );
  }));

  server.registerTool("get_event", {
    title: "Get an event",
    description: "One event in full: its details, the organiser's contact (when allowed), everyone called up with their role, " +
      "instruments, answer (yes / no / maybe / pending) and substitute, who is not called up, and the route sheet (full de ruta: place, " +
      "schedule, contacts, hospitality, technical).",
    inputSchema: getArgs,
    annotations: READ,
  }, guard<z.infer<typeof getArgs>>("get_event", async ({ event_id }, userId) => {
    await meterRead(userId, "get_event", event_id);
    const profile = await requireProfile();
    const { event, group } = await eventFor(profile, event_id);
    return ok(`${KIND_LABEL[event.kind]} of ${group.name} on ${event.date}${event.title ? ` — ${event.title}` : ""}.`, { event: eventDetail(event, group) });
  }));

  server.registerTool("create_gig", {
    title: "Create a gig",
    description: "Add a gig (bolo) to a group: date, time, organiser, venue, town, fee, status, ticketing and the organiser's contact. " +
      "The preview warns about other events of the group that day and members marked unavailable. Needs the manager or the group's Admin permission.",
    inputSchema: createGigArgs,
    annotations: WRITE_ADD,
  }, guard<CreateGigArgs>("create_gig", async (args, userId) => writeFlow({
    tool: "create_gig", args, userId, ref: args.group_id,
    plan: async (a) => {
      const profile = await requireProfile();
      const g = await groupFor(profile, a.group_id);
      // Sense permís, la previsualització s'atura aquí: no ensenya caixets ni la disponibilitat dels altres.
      if (!can.createGig(g)) {
        return { preview: { group: g.name }, payload: null as unknown as SaveConcertInput, errors: [`Creating gigs in ${g.name} needs the manager or the group's Admin permission.`] };
      }
      const errors: string[] = [];
      const status = a.status ? cleanStatus(a.status) : "pendent";
      if (!status) errors.push(`Unknown status "${a.status}": use confirmat, pendent, reservat or cancel·lat.`);
      const { time, exactTime } = eventTimes(a.time_slot, a.exact_time, "21:00");
      const fee = a.fee ?? g.rate;
      // Qui no pot veure els caixets del grup no en veu ni el predeterminat a la previsualització.
      const showFee = can.seeMoney(g) || a.fee != null;
      const venue = (a.venue || "").trim() || "Sala per determinar";
      const city = (a.city || "").trim() || g.city;
      const checks = await dateWarnings(g, a.date, null);
      const warnings = [...checks.warnings];
      if (a.fee == null && can.seeMoney(g)) warnings.push(`No fee given: the group's default fee (${formatCurrency(g.rate, g.currency)}) will be used.`);
      if (!a.venue) warnings.push('No venue given: it will say "Sala per determinar".');
      const contact = { name: a.contact?.name?.trim() || "", phone: a.contact?.phone?.trim() || "", email: a.contact?.email?.trim() || "", company: a.contact?.company?.trim() || "" };
      const payload: SaveConcertInput = {
        id: null, bandId: g.id, bandName: g.name, date: a.date, time, exactTime, venue, city, address: (a.address || "").trim(),
        festaEntitat: (a.title || "").trim(), amount: fee, status: status || "pendent",
        attendance: {}, substitutes: {}, substituteConfirmed: {}, noSubstitute: {}, convocatoriaExcluded: {},
        formationId: null, formationAssignments: {}, contact,
        canAnnounce: a.can_announce ?? "", announceAfter: a.announce_after ?? "", ticketType: a.ticket_type ?? "",
      };
      return {
        preview: {
          gig: nonEmpty({
            group: g.name, group_id: g.id, date: a.date, time_slot: slotOf(time), exact_time: exactTime, title: payload.festaEntitat,
            venue, address: payload.address, city, fee: showFee ? fee : undefined, status: payload.status, ticket_type: payload.ticketType,
            can_announce: payload.canAnnounce, announce_after: payload.announceAfter, contact: nonEmpty(contact),
          }),
          same_day_events: checks.same_day,
          unavailable_members: checks.unavailable,
        },
        payload, errors, warnings,
      };
    },
    commit: async (payload) => {
      const saved = await callAction(() => saveConcertAction(payload));
      if (!saved) throw new ToolMessage("Escenari did not save the gig. Nothing was created.");
      return {
        sentence: `Gig created for ${payload.bandName} on ${saved.date}${saved.festaEntitat ? ` — ${saved.festaEntitat}` : ""}.`,
        data: { status: "created", event_id: saved.id, group_id: saved.bandId, date: saved.date },
      };
    },
  })));

  server.registerTool("create_event", {
    title: "Create a rehearsal, meeting or other event",
    description: "Add a rehearsal (assaig), meeting (reunió) or other event to a group, for the whole group or only the people " +
      "invited, once or repeated (weekly, every two weeks, monthly). For gigs use create_gig. Needs the manager or the group's " +
      "\"Editar esdeveniments\" permission.",
    inputSchema: createEventArgs,
    annotations: WRITE_ADD,
  }, guard<CreateEventArgs>("create_event", async (args, userId) => writeFlow({
    tool: "create_event", args, userId, ref: args.group_id,
    plan: async (a) => {
      const profile = await requireProfile();
      const g = await groupFor(profile, a.group_id);
      if (!can.editEvents(g)) {
        return {
          preview: { group: g.name }, payload: null as unknown as { g: GroupAccess; time: string; exactTime: string; invited: string[] },
          errors: [`Creating events in ${g.name} needs the manager or the "Editar esdeveniments" permission.`],
        };
      }
      const errors: string[] = [];
      const roster = bandRoster({ members: g.members, crew: g.crew }).map((p) => p.name);
      const unresolved: Issue[] = [];
      const ambiguous: Issue[] = [];
      const invited: string[] = [];
      for (const name of a.invited ?? []) {
        const m = matchName(name, roster);
        if (m.status === "ok") { if (!invited.includes(m.name)) invited.push(m.name); }
        else if (m.status === "ambiguous") ambiguous.push({ field: "invited", as_given: name, candidates: m.candidates });
        else unresolved.push({ field: "invited", as_given: name, candidates: m.candidates, note: `Not in ${g.name}'s team.` });
      }
      const { time, exactTime } = eventTimes(a.time_slot, a.exact_time, "20:00");
      const dates = seriesDates(a.date, a.repeat);
      const checks = await dateWarnings(g, a.date, null);
      return {
        preview: {
          event: nonEmpty({
            group: g.name, group_id: g.id, kind: a.kind, title: a.title, time_slot: slotOf(time), exact_time: exactTime,
            venue: a.venue, address: a.address, city: a.city || g.city, invited: invited.length ? invited : "the whole group",
          }),
          dates,
          same_day_events: checks.same_day,
          unavailable_members: checks.unavailable,
        },
        payload: { g, time, exactTime, invited },
        unresolved, ambiguous, errors, warnings: checks.warnings,
      };
    },
    commit: async ({ g, time, exactTime, invited }, a) => {
      const freq = !a.repeat ? "cap" : a.repeat.every === "week" ? "setmanal" : a.repeat.every === "two_weeks" ? "quinzenal" : "mensual";
      const res = await callAction(() => createEventAction({
        bandId: g.id, kind: a.kind, title: (a.title || "").trim(), date: a.date, time, exactTime,
        city: a.city || "", venue: a.venue || "", address: a.address || "", invited,
        repeat: { freq, count: a.repeat?.times ?? 1 },
      }));
      if (!res.created) throw new ToolMessage("Escenari did not create the event.");
      return {
        sentence: res.created === 1 ? `${KIND_LABEL[a.kind]} created for ${g.name} on ${a.date}.` : `${res.created} ${KIND_LABEL[a.kind]}s created for ${g.name}, from ${a.date}.`,
        data: { status: "created", created: res.created, first_event_id: res.firstId, group_id: g.id },
      };
    },
  })));

  server.registerTool("update_event", {
    title: "Update an event",
    description: "Change an event's details (date, time, title/organiser, venue, address, town, fee, ticketing, announcing, " +
      "contact), its status (confirmat, pendent, reservat, cancel·lat) or whether it was paid. Give only what changes. Details " +
      "and paid need the manager or the group's Admin permission; the status, \"Editar esdeveniments\".",
    inputSchema: updateArgs,
    annotations: WRITE_SET,
  }, guard<UpdateArgs>("update_event", async (args, userId) => writeFlow({
    tool: "update_event", args, userId, ref: args.event_id,
    plan: async (a) => {
      const profile = await requireProfile();
      const { event: e, group: g } = await eventFor(profile, a.event_id);
      const errors: string[] = [];
      const status = a.status !== undefined ? cleanStatus(a.status) : e.status;
      if (!status) errors.push(`Unknown status "${a.status}": use confirmat, pendent, reservat or cancel·lat.`);

      const times = a.exact_time !== undefined || a.time_slot !== undefined
        ? eventTimes(a.time_slot, a.exact_time || undefined, e.time)
        : { time: e.time, exactTime: e.exactTime };
      const contact = a.contact ? {
        email: (a.contact.email ?? e.contact.email).trim(), name: (a.contact.name ?? e.contact.name).trim(),
        phone: (a.contact.phone ?? e.contact.phone).trim(), company: (a.contact.company ?? e.contact.company).trim(),
      } : e.contact;
      const after: EventRow = {
        ...e,
        date: a.date ?? e.date,
        time: times.time,
        exactTime: times.exactTime,
        title: a.title !== undefined ? a.title.trim() : e.title,
        venue: a.venue !== undefined ? a.venue.trim() : e.venue,
        address: a.address !== undefined ? a.address.trim() : e.address,
        city: a.city !== undefined ? a.city.trim() : e.city,
        amount: a.fee ?? e.amount,
        status: status || e.status,
        paid: a.paid ?? e.paid,
        ticketType: a.ticket_type ?? e.ticketType,
        canAnnounce: a.can_announce ?? e.canAnnounce,
        announceAfter: a.announce_after ?? e.announceAfter,
        contact,
      };
      const changes: { field: string; from: unknown; to: unknown }[] = [];
      const diff = (field: string, from: unknown, to: unknown) => {
        if (!sameValue(from, to)) changes.push({ field, from, to });
      };
      diff("date", e.date, after.date);
      diff("time_slot", slotOf(e.time), slotOf(after.time));
      diff("exact_time", e.exactTime, after.exactTime);
      diff("title", e.title, after.title);
      diff("venue", e.venue, after.venue);
      diff("address", e.address, after.address);
      diff("city", e.city, after.city);
      if (a.fee !== undefined) {
        // Sense permís de diners, ni es compara (el "from" ensenyaria el caixet actual).
        if (!can.money(g)) errors.push("Changing the fee needs the manager or the group's Admin permission.");
        else diff("fee", e.amount, after.amount);
      }
      diff("ticket_type", e.ticketType, after.ticketType);
      diff("can_announce", e.canAnnounce, after.canAnnounce);
      diff("announce_after", e.announceAfter, after.announceAfter);
      diff("contact", e.contact, after.contact);
      const detailsChanged = changes.length > 0;
      diff("status", e.status, after.status);
      const statusChanged = after.status !== e.status;
      if (a.paid !== undefined) diff("paid", e.paid, after.paid);
      const paidChanged = after.paid !== e.paid;

      if (!changes.length) errors.push("Nothing would change: give at least one new value.");
      if (detailsChanged && !can.editGig(g)) errors.push(`Changing an event's details in ${g.name} needs the manager or the group's Admin permission.`);
      if (statusChanged && !detailsChanged && !can.editEvents(g)) errors.push(`Changing the status needs the manager or the "Editar esdeveniments" permission.`);
      if (paidChanged && !can.money(g)) errors.push("Marking it paid needs the manager or the group's Admin permission.");

      const warnings: string[] = [];
      let checks: Awaited<ReturnType<typeof dateWarnings>> | null = null;
      // La disponibilitat dels altres només per a qui pot fer el canvi.
      if (after.date !== e.date && !errors.length) {
        checks = await dateWarnings(g, after.date, e.id);
        warnings.push(...checks.warnings);
      }
      return {
        preview: {
          event: eventLine(e, g),
          changes,
          ...(checks ? { same_day_events: checks.same_day, unavailable_members: checks.unavailable } : {}),
        },
        payload: { e, g, after, detailsChanged, statusChanged, paidChanged },
        errors, warnings,
      };
    },
    commit: async ({ e, g, after, detailsChanged, statusChanged, paidChanged }) => {
      if (detailsChanged) {
        // saveConcertAction ho desa TOT (assistència, suplents, formació…): s'hi
        // envia la fila sencera tal com és ara, amb només els camps canviats.
        await callAction(() => saveConcertAction({
          id: e.id, bandId: e.bandId, bandName: g.name, date: after.date, time: after.time, exactTime: after.exactTime,
          venue: after.venue, city: after.city, address: after.address, festaEntitat: after.title, amount: after.amount,
          status: after.status, attendance: e.attendance, substitutes: e.substitutes, substituteConfirmed: e.substituteConfirmed,
          noSubstitute: e.noSubstitute, convocatoriaExcluded: e.convocatoriaExcluded, formationId: e.formationId,
          formationAssignments: e.formationAssignments, contact: after.contact, canAnnounce: after.canAnnounce,
          announceAfter: after.announceAfter, ticketType: after.ticketType, skipDefaults: true,
        }));
      } else if (statusChanged) {
        await callAction(() => setConcertStatusAction(e.id, after.status));
      }
      if (paidChanged) await callAction(() => setConcertPaidAction(e.id, after.paid));
      return {
        sentence: `${KIND_LABEL[e.kind]} of ${g.name} on ${after.date} updated.`,
        data: { status: "updated", event_id: e.id },
      };
    },
  })));

  server.registerTool("delete_event", {
    title: "Delete an event",
    description: "Delete one event (gig, rehearsal, meeting) for good, with its attendance, route sheet and trips (a trip between " +
      "two events is kept for the other one); a gig's invoice is deleted too. To keep a record of a gig that fell through, set its status to cancel·lat with update_event instead. Needs the " +
      "manager or the \"Editar esdeveniments\" permission.",
    inputSchema: deleteArgs,
    annotations: WRITE_DELETE,
  }, guard<DeleteArgs>("delete_event", async (args, userId) => writeFlow({
    tool: "delete_event", args, userId, ref: args.event_id,
    plan: async (a) => {
      const profile = await requireProfile();
      const { event: e, group: g } = await eventFor(profile, a.event_id);
      const errors: string[] = [];
      if (!can.editEvents(g)) errors.push(`Deleting events in ${g.name} needs the manager or the "Editar esdeveniments" permission.`);
      const [{ rows: inv }, { rows: tx }, { rows: tr }] = await Promise.all([
        db().query("select count(*)::int as n from invoices where concert_id=$1", [e.id]),
        db().query("select count(*)::int as n from transactions where concert_id=$1", [e.id]),
        db().query("select count(*)::int as n from trips where (to_concert_id=$1 or from_concert_id=$1) and coalesce(nullif(from_concert_id, $1), nullif(to_concert_id, $1)) is null", [e.id]),
      ]);
      const warnings = ["Deleting cannot be undone."];
      if (inv[0]?.n) warnings.push("Its invoice will be deleted too.");
      if (tr[0]?.n) warnings.push(`Its ${tr[0].n} trip${tr[0].n === 1 ? "" : "s"} will be deleted too.`);
      if (tx[0]?.n) warnings.push(`Its ${tx[0].n} expense/income line${tx[0].n === 1 ? "" : "s"} will stay in the books without an event.`);
      if (e.kind === "bolo" && e.status !== "cancel·lat") warnings.push("If the gig fell through, setting its status to cancel·lat keeps a record instead.");
      return { preview: { event: eventLine(e, g) }, payload: { e, g }, errors, warnings };
    },
    commit: async ({ e, g }) => {
      await callAction(() => deleteConcertAction(e.id));
      return { sentence: `${KIND_LABEL[e.kind]} of ${g.name} on ${e.date} deleted.`, data: { status: "deleted", event_id: e.id } };
    },
  })));
}

export const events: ToolDomain = {
  name: "events",
  instructions:
    'Event kinds: "bolo" is a gig; "assaig" a rehearsal; "reunio" a meeting; "premsa" a press action (interview, press conference, photo shoot); "altre" anything else. Status: confirmat, pendent, ' +
    "reservat (on hold), cancel·lat. A time is either exact (HH:MM) or a slot of the day (Matí, Migdia, Tarda, Vespre, Matinada). " +
    "title is the gig's organiser (festival, comissió de festes, client) or the rehearsal/meeting's title. Fees are whole euros.",
  register,
};
