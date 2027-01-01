// Proves del connector de ChatGPT / Claude (src/lib/mcp, src/app/api/mcp),
// sense base de dades, xarxa ni servidor:
//   1. les regles pures de src/lib/mcp/core.ts (Node el carrega tal qual);
//   2. el router amb els dominis de veritat (zod i tot), amb la base de
//      dades, Clerk, Next i les server actions substituïts: quines eines veu
//      el client, quant pesen (ChatGPT en llegeix uns 5.000 tokens i descarta
//      la resta en silenci), que sense token no s'executa res
//      i l'acció ajuda (l'ajuda «?» per rol, amb enllaços al mateix domini);
//   3. el codi font: només el guard fixa l'usuari que actua, getProfile el fa
//      servir primer, i el middleware deixa passar /api/mcp i /.well-known.
// Execució: node scripts/test-mcp.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");
const read = (p) => readFileSync(path.join(root, p), "utf8").replace(/\r\n/g, "\n");
const SRC = pathToFileURL(path.join(root, "src")).href + "/";
const stub = (src) => "data:text/javascript," + encodeURIComponent(src);
const failing = (names) => stub(names.map((n) => `export async function ${n}() { throw new Error("stubbed: ${n}"); }`).join("\n"));
const STUBS = {
  "server-only": stub("export {};"),
  "next/cache": stub("export const revalidatePath = () => {}; export const revalidateTag = () => {};"),
  "next/headers": stub("export const cookies = async () => ({ get: () => undefined }); export const headers = async () => new Headers();"),
  "next/navigation": stub("export const redirect = () => { throw new Error('redirect'); }; export const notFound = () => { throw new Error('notFound'); };"),
  "@clerk/nextjs/server": stub("export const auth = async () => ({ userId: null }); export const currentUser = async () => null; export const clerkClient = async () => ({ users: { getUser: async () => null } });"),
  "@/app/(app)/concerts/actions": failing(["saveConcertAction", "createEventAction", "setConcertStatusAction", "setConcertPaidAction", "deleteConcertAction", "setPersonCallupAction"]),
  "@/app/(artist)/actions": failing(["setMyAttendanceAction", "createUnavailabilityAction", "deleteUnavailabilityAction"]),
  "@/app/(app)/estadistiques/finance-actions": failing(["saveTransactionAction"]),
};
const DB = SRC + "lib/db.ts";
register("data:text/javascript," + encodeURIComponent(`
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const STUBS = ${JSON.stringify(STUBS)};
const SRC = ${JSON.stringify(SRC)};
const DB = ${JSON.stringify(DB)};
const DB_STUB = ${JSON.stringify(stub("export function db() { throw new Error('no database in tests'); }"))};
export async function resolve(spec, ctx, next) {
  if (STUBS[spec]) return { url: STUBS[spec], shortCircuit: true };
  const s = spec.startsWith("@/") ? SRC + spec.slice(2) : spec;
  const local = s.startsWith("file:") || ((s.startsWith("./") || s.startsWith("../")) && ctx.parentURL && ctx.parentURL.startsWith(SRC));
  if (!local) return next(s, ctx);
  const base = new URL(s, ctx.parentURL);
  let url = base.href;
  if (!/\\.(m?js|ts|tsx|json)$/.test(base.pathname)) {
    for (const ext of [".ts", "/index.ts"]) {
      if (existsSync(fileURLToPath(new URL(base.href + ext)))) { url = base.href + ext; break; }
    }
  }
  if (url === DB) return { url: DB_STUB, shortCircuit: true };
  return next(url, ctx);
}`));

let passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ── 1. Regles pures ─────────────────────────────────────────────────────────

const core = await import("../src/lib/mcp/core.ts");

test("commitGate: preview unless confirmed and settled", () => {
  assert.equal(core.commitGate({ confirm: false, unresolved: 0, ambiguous: 0, errors: 0 }), "preview");
  assert.equal(core.commitGate({ confirm: true, unresolved: 0, ambiguous: 0, errors: 0 }), "commit");
  assert.equal(core.commitGate({ confirm: true, unresolved: 1, ambiguous: 0, errors: 0 }), "blocked");
  assert.equal(core.commitGate({ confirm: true, unresolved: 0, ambiguous: 2, errors: 0 }), "blocked");
  assert.equal(core.commitGate({ confirm: true, unresolved: 0, ambiguous: 0, errors: 1 }), "blocked");
});

test("idempotency: clean keys and decide replay / in progress / conflict", () => {
  assert.equal(core.cleanIdempotencyKey("  abc "), "abc");
  assert.equal(core.cleanIdempotencyKey(""), null);
  assert.equal(core.cleanIdempotencyKey(12), null);
  assert.equal(core.cleanIdempotencyKey("x".repeat(300)).length, 200);
  assert.equal(core.idempotencyDecision(null, "create_gig"), "proceed");
  assert.equal(core.idempotencyDecision({ tool: "create_gig", result: { ok: 1 } }, "create_gig"), "replay");
  assert.equal(core.idempotencyDecision({ tool: "create_gig", result: null }, "create_gig"), "in_progress");
  assert.equal(core.idempotencyDecision({ tool: "delete_event", result: { ok: 1 } }, "create_gig"), "conflict");
});

test("limits", () => {
  assert.equal(core.readAllowed(core.READS_PER_HOUR - 1), true);
  assert.equal(core.readAllowed(core.READS_PER_HOUR), false);
  assert.equal(core.writeAllowed(core.WRITES_PER_DAY - 1), true);
  assert.equal(core.writeAllowed(core.WRITES_PER_DAY), false);
  assert.equal(core.dayStartUtc(new Date("2026-12-04T23:30:00Z")).toISOString(), "2026-12-04T00:00:00.000Z");
});

test("matchName: exact, accents, prefixes, ambiguity, none", () => {
  const team = ["Dídac Guineu", "Helena Leiva", "Nil Canyelles", "Jordi Puig", "Jordi Soler"];
  assert.deepEqual(core.matchName("didac guineu", team), { status: "ok", name: "Dídac Guineu" });
  assert.deepEqual(core.matchName("Dídac", team), { status: "ok", name: "Dídac Guineu" });
  assert.deepEqual(core.matchName("j. puig", team), { status: "ok", name: "Jordi Puig" });
  assert.deepEqual(core.matchName("Jordi", team), { status: "ambiguous", candidates: ["Jordi Puig", "Jordi Soler"] });
  assert.equal(core.matchName("Gralla", team).status, "none");
  assert.equal(core.matchName("", team).status, "none");
  assert.deepEqual(core.matchName("Helen", team), { status: "ok", name: "Helena Leiva" });
});

test("dates and times", () => {
  assert.equal(core.isIsoDate("2026-02-28"), true);
  assert.equal(core.isIsoDate("2026-02-30"), false);
  assert.equal(core.isIsoDate("2028-02-29"), true);
  assert.equal(core.isIsoDate("12/03/2026"), false);
  assert.equal(core.isHhMm("23:59"), true);
  assert.equal(core.isHhMm("24:00"), false);
  assert.equal(core.addDays("2026-12-30", 3), "2027-01-02");
  // A les 23:30 UTC del 4 de desembre ja és dia 5 a Catalunya.
  assert.equal(core.localToday(new Date("2026-12-04T23:30:00Z")), "2026-12-05");
  assert.deepEqual(core.eventTimes(undefined, "22:15", "21:00"), { time: "22:15", exactTime: "22:15" });
  assert.deepEqual(core.eventTimes("Tarda", undefined, "21:00"), { time: "17:00", exactTime: "" });
  assert.deepEqual(core.eventTimes(undefined, undefined, "21:00"), { time: "21:00", exactTime: "" });
  assert.equal(core.slotOf("20:30"), "Vespre");
  assert.equal(core.slotOf("03:00"), "Matinada");
  assert.equal(core.slotOf(""), null);
});

test("the 401 points ChatGPT and Claude at the site's metadata, others at the endpoint's", () => {
  assert.equal(core.usesSiteResource("Claude-User (+https://support.anthropic.com/)"), true);
  assert.equal(core.usesSiteResource("openai-mcp/1.0.0"), true);
  assert.equal(core.usesSiteResource("node"), false);
  assert.equal(core.usesSiteResource(null), false);
});

// ── 2. El router amb els dominis de veritat ─────────────────────────────────

const { registerTools, DOMAINS } = await import("../src/lib/mcp/tools/index.ts");
const { collectActions, argumentsSchema } = await import("../src/lib/mcp/tools/router.ts");
const listed = [];
registerTools({ registerTool: (name, config, cb) => { listed.push({ name, config, cb }); } });
const byName = new Map(listed.map((t) => [t.name, t]));
const actions = collectActions(DOMAINS);

test("the client sees four tools; every action is behind them", () => {
  assert.deepEqual(listed.map((t) => t.name).sort(), ["escenari_actions", "escenari_change", "escenari_read", "list_groups"]);
  const names = actions.map((a) => a.name);
  assert.equal(new Set(names).size, names.length, "action names are unique");
  for (const n of ["list_events", "get_event", "create_gig", "update_event", "set_my_attendance", "add_unavailability", "add_event_money"]) {
    assert.ok(names.includes(n), `${n} is an action`);
  }
});

test("reads are read-only and changes take confirm + idempotency_key", () => {
  for (const a of actions) {
    const schema = argumentsSchema(a.schema);
    const props = Object.keys(schema.properties ?? {});
    if (a.readOnly) {
      assert.ok(!props.includes("confirm"), `${a.name} is a read without confirm`);
    } else {
      assert.ok(props.includes("confirm") && props.includes("idempotency_key"), `${a.name} takes confirm and idempotency_key`);
      assert.equal(a.annotations.readOnlyHint, false);
    }
    assert.ok(a.description.length > 40, `${a.name} has a description`);
  }
});

test("tools/list stays far under ChatGPT's ~5,000-token budget", () => {
  const listing = listed.map((t) => {
    const std = t.config.inputSchema["~standard"];
    return { name: t.name, title: t.config.title, description: t.config.description, inputSchema: std.jsonSchema.input({ target: "draft-2020-12" }), annotations: t.config.annotations };
  });
  const chars = JSON.stringify(listing).length;
  assert.ok(chars < 8000, `tools/list is ${chars} characters (limit 8000)`);
  if (process.env.MCP_VERBOSE) console.log(`tools/list: ${chars} characters`);
  for (const t of listing) assert.ok(!("$schema" in t.inputSchema), `${t.name}'s schema is portable`);
});

test("without a verified user nothing runs", async () => {
  const res = await byName.get("list_groups").cb({}, {});
  assert.equal(res.isError, true);
  assert.match(res.content[0].text, /Not signed in/);
  const res2 = await byName.get("escenari_change").cb({ action: "create_gig", args: { group_id: "b1", date: "2027-01-01" } }, { http: {} });
  assert.equal(res2.isError, true);
  assert.match(res2.content[0].text, /Not signed in/);
});

test("the runners refuse the wrong kind and bad arguments before touching anything", async () => {
  const ctx = { http: { authInfo: { extra: { userId: "user_test" } } } };
  const read = byName.get("escenari_read").cb;
  const change = byName.get("escenari_change").cb;
  assert.match((await read({ action: "create_gig", args: {} }, ctx)).content[0].text, /is a change, not a read/);
  assert.match((await change({ action: "list_events", args: {} }, ctx)).content[0].text, /is a read, not a change/);
  assert.match((await change({ action: "nope", args: {} }, ctx)).content[0].text, /No change action called "nope"/);
  const bad = await change({ action: "create_gig", args: { group_id: "b1", date: "2026-02-30" } }, ctx);
  assert.equal(bad.isError, true);
  assert.deepEqual(bad.structuredContent.issues, [{ path: "date", problem: "Use a real date as YYYY-MM-DD." }]);
  const menu = await byName.get("escenari_actions").cb({ action: "create_gig" }, ctx);
  assert.equal(menu.structuredContent.call_with, "escenari_change");
  assert.ok(menu.structuredContent.arguments.properties.group_id);
});

test("ajuda: the «?» help by role, linked on the connector's own address", async () => {
  const { answerHelp, originOf } = await import("../src/lib/mcp/tools/help.ts");
  const { TASKS } = await import("../src/lib/help-tasks.ts");
  const a = actions.find((x) => x.name === "ajuda");
  assert.ok(a && a.readOnly, "ajuda is a read");
  const owner = { access: { view: "manager", owner: true, createGroups: true }, alsoMusician: false };
  const music = { access: { view: "artist", owner: false, createGroups: false }, alsoMusician: false };
  const pw = answerHelp("canviar contrasenya", owner, "https://x.test");
  assert.ok(pw.data.tasks.length > 0 && pw.data.tasks.length <= 3);
  assert.equal(pw.data.tasks[0].link, "https://x.test/ajuda?tasca=contrasenya-canviar");
  assert.match(pw.data.tasks[0].steps[0], /^1\. /);
  // Un músic no pot crear bolos: es diu primer, i no se li dona cap tasca de gestor.
  const gig = answerHelp("Com creo un bolo?", music, "");
  assert.equal(gig.data.another_role, TASKS.find((t) => t.id === "bolo-crear").title);
  assert.ok(gig.sentence.startsWith("«"));
  assert.ok(gig.data.tasks.every((t) => TASKS.some((x) => x.title === t.task && x.who !== "manager")));
  // La bessona de la seva vista no és «un altre rol».
  const prof = answerHelp("editar perfil", music, "");
  assert.equal(prof.data.another_role, undefined);
  assert.equal(prof.data.tasks[0].link, "/ajuda?tasca=music-perfil-editar");
  // Un gestor que també toca: les de músic hi són, marcades.
  const off = answerHelp("vacances", { ...owner, alsoMusician: true }, "");
  assert.equal(off.data.tasks[0].link, "/disponibilitat?ajuda=no-disponible");
  assert.match(off.data.tasks[0].view, /musician/);
  assert.equal(answerHelp("vacances", owner, "").data.tasks.length, 0);
  // L'adreça: la de la petició (darrere el proxy, la reenviada), mai una de fixa.
  const fwd = new Request("http://internal/api/mcp", { headers: { "x-forwarded-host": "app.example", "x-forwarded-proto": "https" } });
  assert.equal(originOf({ http: { req: fwd } }), "https://app.example");
  assert.equal(originOf({ http: { req: new Request("https://b.example/api/mcp") } }), "https://b.example");
});

// ── 3. El codi font ─────────────────────────────────────────────────────────

function sourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(path.join(root, dir))) {
    const rel = path.join(dir, name);
    if (statSync(path.join(root, rel)).isDirectory()) out.push(...sourceFiles(rel));
    else if (/\.(ts|tsx)$/.test(name)) out.push(rel.replace(/\\/g, "/"));
  }
  return out;
}

test("only the guard sets the acting user", () => {
  const callers = sourceFiles("src").filter((f) => /runAsActingUser\s*\(/.test(read(f)));
  assert.deepEqual(callers.sort(), ["src/lib/acting-user.ts", "src/lib/mcp/tools/shared.ts"]);
  assert.match(read("src/lib/mcp/tools/shared.ts"), /const userId = userOf\(ctx\);\n\s+return await runAsActingUser\(userId,/);
});

test("getProfile prefers the acting user; getViewMode ignores cookies inside it", () => {
  assert.match(read("src/lib/current-user.ts"), /const userId = actingUserId\(\) \?\? \(await auth\(\)\)\.userId;/);
  assert.match(read("src/lib/view-mode.ts"), /if \(isActingUser\(\)\) return null;/);
});

test("the endpoint demands a token, and the middleware lets the connector through", async () => {
  const route = read("src/app/api/mcp/route.ts");
  assert.equal((route.match(/required: true/g) ?? []).length, 2);
  assert.match(route, /acceptsToken: "oauth_token"/);
  // La llista del que s'obre sense compte és a lib/paths.ts.
  const { PUBLIC } = await import("../src/lib/paths.ts");
  assert.match(read("src/middleware.ts"), /createRouteMatcher\(PUBLIC\)/);
  for (const p of ["/api/mcp", "/api/mcp/(.*)", "/.well-known/(.*)"]) assert.ok(PUBLIC.includes(p), `PUBLIC lists ${p}`);
});

for (const [name, fn] of tests) {
  try {
    await fn();
    passed++;
  } catch (err) {
    console.error(`✗ ${name}\n  ${err.message}`);
    process.exitCode = 1;
  }
}
console.log(`${passed}/${tests.length} MCP checks passed.`);
