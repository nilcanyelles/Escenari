import "server-only";
import * as z from "zod";
import type { CallToolResult, McpServer, ServerContext, StandardSchemaWithJSON, ToolAnnotations } from "@modelcontextprotocol/server";
import { portableJsonSchema } from "../portable-schema";
import { fail, ok, READ, type ToolDomain } from "./shared";

// La porta d'entrada del connector. ChatGPT carrega com a molt uns 5.000
// tokens de definicions d'eines per connector i descarta la resta sense dir
// res (CareerMode ho va aprendre amb 47 eines: en veia set). Així que el
// client només veu quatre eines petites, i les accions hi van al darrere:
//
//   list_groups        — on comença qualsevol tasca (l'eina real)
//   escenari_actions   — el menú de totes les accions, i els arguments d'una
//   escenari_read      — executa una lectura
//   escenari_change    — executa un canvi (primer previsualització; confirm=true desa)
//
// Cada domini registra les seves eines igual que si fossin de veritat, aquí
// contra un registre que només les recull: cada acció manté el seu esquema
// zod, les seves anotacions i el seu callback amb guard. El router valida
// els arguments amb l'esquema de l'acció i crida aquell callback amb el
// context de la petició: res no canvia de qui pot fer què.

export interface Action {
  name: string;
  domain: string;
  title: string;
  description: string;
  schema: z.ZodType;
  annotations: ToolAnnotations;
  readOnly: boolean;
  run: (args: unknown, ctx: ServerContext) => Promise<CallToolResult>;
}

// Les eines que el client veu com a tals.
export const DIRECT = new Set(["list_groups"]);

// Totes les accions que registren els dominis, en ordre de registre.
export function collectActions(domains: ToolDomain[]): Action[] {
  const actions: Action[] = [];
  for (const d of domains) {
    const registrar = {
      registerTool: (name: string, config: { title?: string; description?: string; inputSchema: z.ZodType; annotations?: ToolAnnotations },
        cb: (args: unknown, ctx: ServerContext) => Promise<CallToolResult>) => {
        const annotations = config.annotations ?? READ;
        actions.push({
          name, domain: d.name, title: config.title ?? name, description: config.description ?? "",
          schema: config.inputSchema, annotations, readOnly: annotations.readOnlyHint === true, run: cb,
        });
        return undefined;
      },
    };
    d.register(registrar as unknown as McpServer);
  }
  return actions;
}

// La primera frase d'una descripció, per al menú.
export function summaryOf(description: string): string {
  const s = description.replace(/\s+/g, " ").trim();
  const end = s.search(/\.(\s|$)/);
  const first = end > 0 ? s.slice(0, end + 1) : s;
  return first.length > 170 ? `${first.slice(0, 167)}…` : first;
}

// L'esquema JSON d'una acció tal com el veuria el client, sense soroll que només costa tokens.
export function argumentsSchema(schema: z.ZodType): unknown {
  const std = (schema as unknown as { "~standard"?: { jsonSchema?: { input: (o: { target: string }) => unknown } } })["~standard"];
  const raw = std?.jsonSchema?.input({ target: "draft-2020-12" }) ?? z.toJSONSchema(schema);
  return portableJsonSchema(raw);
}

// L'esquema d'una eina pública tal com el serveix tools/list: es valida amb
// el seu zod igual, però es llista "portable" (vegeu ../portable-schema.ts)
// perquè també el prenguin els clients que passen per l'OpenAPI de Gemini.
export function portable<S extends z.ZodType>(schema: S): StandardSchemaWithJSON<z.input<S>, z.output<S>> {
  const std = schema["~standard"];
  return {
    "~standard": {
      version: 1,
      vendor: std.vendor,
      validate: (value: unknown) => std.validate(value),
      jsonSchema: {
        input: (options) => portableJsonSchema(std.jsonSchema.input(options)),
        output: (options) => portableJsonSchema(std.jsonSchema.output(options)),
      },
    },
  };
}

// Cerca del menú: totes les paraules (sense majúscules) al nom, títol o descripció de l'acció.
export function matchesSearch(a: Pick<Action, "name" | "title" | "description">, search: string | undefined): boolean {
  const words = (search ?? "").toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = `${a.name} ${a.title} ${a.description}`.toLowerCase();
  return words.every((w) => text.includes(w));
}

// "Acció desconeguda" amb els noms més propers, perquè l'assistent se'n surti.
function unknownAction(name: string, pool: Action[], kind: "read" | "change" | "any"): CallToolResult {
  const stem = name.split("_")[1] ?? "\u0000";
  const close = pool.map((a) => a.name).filter((n) => n.includes(name) || name.includes(n) || n.includes(stem)).slice(0, 5);
  return fail(
    `No ${kind === "any" ? "" : `${kind} `}action called "${name}". Call escenari_actions to see them all.`,
    close.length ? { did_you_mean: close } : undefined,
  );
}

// Valida amb l'esquema de l'acció i executa el seu callback (amb guard) amb el context d'aquesta petició.
async function runAction(action: Action, args: unknown, ctx: ServerContext): Promise<CallToolResult> {
  const parsed = action.schema.safeParse(args ?? {});
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 12).map((i) => ({ path: i.path.join(".") || "(args)", problem: i.message }));
    return fail(
      `The arguments for ${action.name} don't fit. Fix them (escenari_actions with action="${action.name}" shows every argument) and call again.`,
      { issues },
    );
  }
  return action.run(parsed.data, ctx);
}

export const ROUTER_INSTRUCTIONS =
  "Escenari runs live music groups (bands, colles, choirs) in Catalonia: their gigs (\"bolos\"), rehearsals (\"assajos\"), meetings and " +
  "other events, who is called up and who confirmed attending, fees, expenses and the members' unavailable days. The app and its " +
  "data are in Catalan: keep names, places and titles as the user writes them. Start with list_groups: it says who the user is, " +
  "today's date and the groups they can see, with what they may do in each. Then call escenari_actions to find the action for " +
  "the task, and escenari_actions with action=<name> for its arguments — never tell the user something can't be done without " +
  "checking. Run reads with escenari_read and changes with escenari_change. Every change: first call with confirm=false and show " +
  "the user the preview, including anything unresolved, ambiguous or warned about (e.g. another event the same day, or members " +
  "marked unavailable); only after the user agrees, call again with confirm=true, the same args and an idempotency_key. Never " +
  "guess a person's or group's name: ask. A gig offer pasted from WhatsApp or an email, or a screenshot of one, can be turned " +
  "into create_gig; read dates carefully (Catalan/Spanish: day before month). When the user asks how to do something in the app " +
  "(or for something no action does: passwords, users, the plan, the profile), read ajuda: steps and a link with a guided tour.";

// Registra la porta d'entrada: les eines directes, el menú i els dos executors.
export function registerRouter(server: McpServer, domains: ToolDomain[]): void {
  const actions = collectActions(domains);
  const reads = actions.filter((a) => a.readOnly && !DIRECT.has(a.name));
  const changes = actions.filter((a) => !a.readOnly && !DIRECT.has(a.name));
  const byName = new Map(actions.map((a) => [a.name, a]));
  const domainOf = new Map(domains.map((d) => [d.name, d]));

  for (const a of actions.filter((x) => DIRECT.has(x.name))) {
    server.registerTool(a.name, {
      title: a.title, description: a.description, inputSchema: portable(a.schema as z.ZodObject), annotations: a.annotations,
    }, (args: unknown, ctx: ServerContext) => a.run(args, ctx));
  }

  server.registerTool("escenari_actions", {
    title: "Escenari actions",
    description: "The menu of everything Escenari can do (events: gigs, rehearsals, meetings; attendance; availability; groups; " +
      "fees and expenses; how-to help), each marked read or change. With `action`, that action's full description and its arguments (JSON " +
      "Schema). With `search`, only actions whose name or description mention every word of it.",
    inputSchema: portable(z.object({
      action: z.string().max(60).optional().describe("One action name, to get its arguments."),
      search: z.string().max(60).optional().describe('Words to filter the menu, e.g. "attendance", "expense".'),
    })),
    annotations: READ,
  }, async ({ action, search }: { action?: string; search?: string }) => {
    if (action) {
      const a = byName.get(action);
      if (!a) return unknownAction(action, actions, "any");
      const via = DIRECT.has(a.name) ? a.name : a.readOnly ? "escenari_read" : "escenari_change";
      return ok(`${a.name}: ${summaryOf(a.description)}`, {
        action: a.name, kind: a.readOnly ? "read" : "change", call_with: via,
        how: DIRECT.has(a.name) ? `Call ${a.name} directly.` : `Call ${via} with {"action":"${a.name}","args":{…}}.`,
        description: a.description,
        notes: domainOf.get(a.domain)?.instructions?.trim() || undefined,
        arguments: argumentsSchema(a.schema),
      });
    }
    const q = search?.trim().toLowerCase();
    const shown = actions.filter((a) => matchesSearch(a, q));
    const menu: Record<string, { action: string; kind: "read" | "change"; does: string; call_directly?: true }[]> = {};
    for (const a of shown) {
      (menu[a.domain] ??= []).push({
        action: a.name, kind: a.readOnly ? "read" : "change", does: summaryOf(a.description),
        ...(DIRECT.has(a.name) ? { call_directly: true as const } : {}),
      });
    }
    return ok(
      `${shown.length} action${shown.length === 1 ? "" : "s"}${q ? ` matching "${q}"` : ""}. Get one's arguments with escenari_actions(action=…), ` +
      "then run it with escenari_read (reads) or escenari_change (changes); call_directly ones are tools of their own.",
      { domains: menu },
    );
  });

  server.registerTool("escenari_read", {
    title: "Run an Escenari read",
    description: "Run one read-only action from escenari_actions (kind \"read\") with its arguments, e.g. " +
      "{\"action\":\"list_events\",\"args\":{\"group_id\":\"b123\"}}. Never changes anything.",
    inputSchema: portable(z.object({
      // Un nom lliure, comprovat aquí en comptes d'un enum: els clients guarden
      // la llista d'eines de quan es va afegir el connector (ChatGPT no la torna
      // a demanar), i un enum deixaria fora les accions noves.
      action: z.string().min(1).max(60).describe('A read action name from escenari_actions (kind "read"), e.g. "list_events".'),
      args: z.looseObject({}).optional().describe("The action's arguments (escenari_actions with action=<name> lists them)."),
    })),
    annotations: READ,
  }, async ({ action, args }: { action: string; args?: Record<string, unknown> }, ctx: ServerContext) => {
    const a = byName.get(action);
    if (a && !a.readOnly) return fail(`${a.name} is a change, not a read: run it with escenari_change (preview first, confirm=false).`);
    // list_groups també hi passa (és una lectura): un assistent que el crida per aquí no s'equivoca.
    if (!a) return unknownAction(action, reads, "read");
    return runAction(a, args, ctx);
  });

  server.registerTool("escenari_change", {
    title: "Run an Escenari change",
    description: "Run one change from escenari_actions (kind \"change\"), e.g. {\"action\":\"create_gig\",\"args\":{…}}. " +
      "Always first with confirm=false: it returns a preview and saves nothing. Show it; only after the user agrees, call again " +
      "with confirm=true, the same args and an idempotency_key.",
    inputSchema: portable(z.object({
      action: z.string().min(1).max(60).describe('A change action name from escenari_actions (kind "change"), e.g. "create_gig".'),
      args: z.looseObject({}).describe("The action's arguments, including confirm and idempotency_key (escenari_actions lists them)."),
    })),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async ({ action, args }: { action: string; args: Record<string, unknown> }, ctx: ServerContext) => {
    const a = byName.get(action);
    if (a && a.readOnly) return fail(`${a.name} is a read, not a change: run it with ${DIRECT.has(a.name) ? `${a.name} directly` : "escenari_read"}.`);
    if (!a) return unknownAction(action, changes, "change");
    return runAction(a, args, ctx);
  });
}
