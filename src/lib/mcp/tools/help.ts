import "server-only";

// L'ajuda «?» al connector: l'acció `ajuda` respon «com es fa X a Escenari?»
// amb les mateixes tasques que el botó «?» de la web (src/lib/help-tasks.ts),
// les mateixes regles de cerca i de qui veu cada cosa (src/lib/help.ts), i un
// enllaç a la mateixa adreça on parla el connector que obre la pantalla i hi
// comença la guia pas a pas. Només llegeix el perfil de qui pregunta.

import * as z from "zod";
import type { McpServer, ServerContext } from "@modelcontextprotocol/server";
import { helpLink, searchTasks, taskVisible, type HelpAccess, type HelpTask } from "../../help";
import { TASKS } from "../../help-tasks";
import { hasBandMembership } from "../../current-user";
import { requireProfile } from "../access";
import { READ, guard, meterRead, ok, type ToolDomain } from "./shared";

const MUSICIAN: HelpAccess = { view: "artist", owner: false, createGroups: false };

/** Qui pregunta: la vista on treballa i, si és un gestor que també toca, que pot passar a la de músic. */
export type HelpAsker = { access: HelpAccess; alsoMusician: boolean };

/** La resposta de l'acció, pura: es prova sense base de dades (scripts/test-mcp.mjs). */
export function answerHelp(question: string, who: HelpAsker, origin: string): { sentence: string; data: Record<string, unknown> } {
  const own = TASKS.filter((t) => taskVisible(t, who.access));
  // Les de la vista de músic que no tenen bessona (mateix títol) a la seva.
  const musician = who.alsoMusician && who.access.view !== "artist"
    ? TASKS.filter((t) => taskVisible(t, MUSICIAN) && !own.some((o) => o.title === t.title))
    : [];
  const pool = [...own, ...musician];
  const found = searchTasks(pool, question).slice(0, 3);
  // Si el que millor hi casa és d'un altre rol (i no la bessona d'una que veu), es diu primer.
  const best = searchTasks(TASKS, question)[0];
  const other: HelpTask | null = best && !pool.includes(best) && !pool.some((t) => t.title === best.title) ? best : null;

  const tasks = found.map((t) => ({
    task: t.title,
    what_it_is: t.summary,
    ...(t.steps.length ? { steps: t.steps.map((p, i) => `${i + 1}. ${p.text}`) } : {}),
    link: origin + helpLink(t),
    ...(musician.includes(t) ? { view: "musician: switch to «Vista de músic» in the profile menu (top right) first" } : {}),
  }));
  const note = other
    ? `«${other.title}» is done by another role on Escenari: this account can't. Ask whoever runs the group or the agency. `
    : "";
  const sentence = found.length
    ? `${note}${found.length} help task${found.length === 1 ? "" : "s"} for "${question}". Give the user the steps in their language but keep ` +
      "the on-screen labels in «» as they are (the app is in Catalan), and the link: it opens that screen and starts the guided tour."
    : `${note}No help task matches "${question}". Try other words (e.g. "bolo", "grup", "factura"), or check escenari_actions: ` +
      "the connector may do it directly.";
  return { sentence, data: { tasks, ...(other ? { another_role: other.title } : {}) } };
}

const first = (v: string | null | undefined) => v?.split(",")[0]?.trim() || undefined;

/** L'adreça on parla el connector (la de la petició, com /ia), perquè l'enllaç obri el mateix domini; si no, NEXT_PUBLIC_APP_URL. */
export function originOf(ctx: ServerContext): string {
  const req = ctx.http?.req;
  const host = first(req?.headers.get("x-forwarded-host")) || first(req?.headers.get("host"));
  if (host) {
    const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
    return `${first(req?.headers.get("x-forwarded-proto")) || (local ? "http" : "https")}://${host}`;
  }
  try {
    if (req?.url) return new URL(req.url).origin;
  } catch {
    // Una adreça que no s'entén: la de l'app.
  }
  return process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "";
}

function register(server: McpServer): void {
  server.registerTool("ajuda", {
    title: "How to do it in Escenari",
    description: "How to do something in the Escenari web app, from its «?» help: the 3 tasks that best match the question among " +
      "those this account's role can do, each with what it is, the steps (with the on-screen labels) and a link that opens the " +
      "screen and starts a guided tour. Use it for how-to questions, and for what the connector doesn't do itself (passwords, " +
      "users and permissions, the plan, the profile, setlists, riders, route sheets…).",
    inputSchema: z.object({
      question: z.string().trim().min(1).max(200).describe('The question in any language, e.g. "com creo un bolo?" or "how do I change my password".'),
    }),
    annotations: READ,
  }, (args: { question: string }, ctx: ServerContext) => guard<{ question: string }>("ajuda", async ({ question }, userId) => {
    await meterRead(userId, "ajuda", null);
    const profile = await requireProfile();
    const manager = profile.role === "manager" && !!profile.workspaceId;
    const who: HelpAsker = manager
      ? { access: { view: "manager", owner: profile.agencyOwner, createGroups: profile.canCreateGroups }, alsoMusician: await hasBandMembership(profile.clerkUserId) }
      : { access: MUSICIAN, alsoMusician: false };
    const { sentence, data } = answerHelp(question, who, originOf(ctx));
    return ok(sentence, data);
  })(args, ctx));
}

export const help: ToolDomain = {
  name: "help",
  instructions: "ajuda answers from the app's own «?» help, filtered by this account's role. Pass the user's question as they wrote it.",
  register,
};
