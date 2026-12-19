import "server-only";

// Grups: list_groups (on comença tot) i get_group.

import * as z from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { localToday } from "../core";
import { can, groupFor, myGroups, requireProfile, type GroupAccess } from "../access";
import { READ, groupId, guard, meterRead, ok, type ToolDomain } from "./shared";

function whatCan(g: GroupAccess): string[] {
  // El gestor i un admin del grup ho poden tot: una paraula en comptes de la llista (24 grups × llista = molts tokens).
  if (g.perms.admin) return g.memberName ? ["everything", "answer own attendance"] : ["everything"];
  const out: string[] = ["see events", "answer own attendance"];
  if (g.access === "manager" || g.perms.seeAllEvents) out[0] = "see all events";
  if (can.createGig(g)) out.push("create and edit gigs", "set anyone's attendance");
  if (can.editEvents(g)) out.push("create rehearsals and meetings", "change status", "delete events");
  if (can.money(g)) out.push("fees, paid and expenses");
  else if (can.seeFees(g)) out.push("see fees");
  if (!g.memberName) out.splice(out.indexOf("answer own attendance"), 1);
  return out;
}

function register(server: McpServer): void {
  server.registerTool("list_groups", {
    title: "List groups",
    description: "Start here: who the user is on Escenari, today's date, and the groups (bands, colles, choirs) they can see, with " +
      "id, name, town, whether they are its manager or a member (with their name in the group) and what they may do in it " +
      '("everything" for the manager and group Admins).',
    inputSchema: z.object({}),
    annotations: READ,
  }, guard<Record<string, never>>("list_groups", async (_args, userId) => {
    await meterRead(userId, "list_groups", null);
    const profile = await requireProfile();
    const groups = await myGroups(profile);
    const today = localToday(new Date());
    return ok(
      groups.length
        ? `${groups.length} group${groups.length === 1 ? "" : "s"}. Today is ${today}. Next: escenari_actions for what can be done, e.g. list_events.`
        : "This account has no groups yet: create one or join one in Escenari first.",
      {
        me: { name: profile.name, username: profile.username || undefined, account: profile.role === "manager" ? "manager" : "musician" },
        today,
        groups: groups.map((g) => ({
          id: g.id, name: g.name, city: g.city || undefined, access: g.access,
          ...(g.memberName ? { my_name_in_group: g.memberName } : {}),
          can: whatCan(g),
        })),
      },
    );
  }));

  server.registerTool("get_group", {
    title: "Get a group",
    description: "A group's team, with musicians and crew (role, instruments), the trusted substitutes (suplents), its town and, " +
      "for whoever handles money, its default fee. Phone and email only for whoever may see contacts.",
    inputSchema: z.object({ group_id: groupId }),
    annotations: READ,
  }, guard<{ group_id: string }>("get_group", async ({ group_id }, userId) => {
    await meterRead(userId, "get_group", group_id);
    const profile = await requireProfile();
    const g = await groupFor(profile, group_id);
    const contacts = can.contacts(g);
    const person = (p: { name: string; role?: string; instruments?: string[]; phone?: string; email?: string }) => ({
      name: p.name,
      // El "role" d'un músic sovint és la llista d'instruments: només si diu una altra cosa.
      ...(p.role && p.role !== (p.instruments || []).join(", ") ? { role: p.role } : {}),
      ...(p.instruments?.length ? { instruments: p.instruments } : {}),
      ...(contacts && p.phone ? { phone: p.phone } : {}),
      ...(contacts && p.email ? { email: p.email } : {}),
    });
    return ok(`${g.name}: ${g.members.length} musician${g.members.length === 1 ? "" : "s"}, ${g.crew.length} crew.`, {
      group: {
        id: g.id, name: g.name, city: g.city || undefined, access: g.access,
        ...(can.money(g) ? { default_fee: g.rate } : {}),
      },
      musicians: g.members.map(person),
      crew: g.crew.map(person),
      substitutes: g.backups.map(person),
    });
  }));
}

export const groups: ToolDomain = { name: "groups", register };
