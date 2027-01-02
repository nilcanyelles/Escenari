// Proves de l'ajuda «?» (src/lib/help.ts, src/lib/help-tasks.ts), sense base
// de dades, xarxa ni servidor:
//   1. la cerca: preguntes de veritat (en català, castellà i anglès) donen
//      primer la tasca que toca, i cada vista veu només les seves;
//   2. el catàleg: ids, seccions, rutes i passos ben formats;
//   3. les marques: cada `help` d'un pas és un `data-help` (o un `help="…"`)
//      escrit tal qual en alguna línia d'un .tsx que digui «help». Si una
//      pantalla canvia i perd la marca, la guia ja no la trobaria.
// Execució: node scripts/test-help.mts  (npm run test:help)
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";
import type { HelpAccess, HelpTask } from "../src/lib/help.ts";

// Els fitxers de l'app s'importen entre ells sense extensió («./paths»); Node la vol.
registerHooks({ resolve: (spec, ctx, next) => next(/^\.\/[\w-]+$/.test(spec) ? spec + ".ts" : spec, ctx) });
const { HELP_SECTIONS, helpLink, searchTasks, taskVisible } = await import("../src/lib/help.ts");
const { TASKS } = await import("../src/lib/help-tasks.ts");

const root = path.resolve(import.meta.dirname, "..");

const OWNER: HelpAccess = { view: "manager", owner: true, createGroups: true };
const MANAGER: HelpAccess = { view: "manager", owner: false, createGroups: false };
const MUSIC: HelpAccess = { view: "artist", owner: false, createGroups: false };

const visibleTo = (a: HelpAccess) => TASKS.filter((t) => taskVisible(t, a));
const first = (a: HelpAccess, q: string) => searchTasks(visibleTo(a), q)[0]?.id;
/** El que diu el «?» (i l'eina `ajuda` del connector): la millor tasca és d'un altre rol, i no és la bessona d'una que es veu. */
function otherRole(a: HelpAccess, q: string): HelpTask | null {
  const best = searchTasks(TASKS, q)[0];
  if (!best || taskVisible(best, a)) return null;
  return visibleTo(a).some((t) => t.title === best.title) ? null : best;
}

// [qui pregunta, pregunta, la tasca que ha de sortir primer]
const SEARCH: [HelpAccess, string, string][] = [
  [OWNER, "Com creo un bolo?", "bolo-crear"],
  [OWNER, "how do i add a gig", "bolo-crear"],
  [OWNER, "¿Cómo creo un concierto?", "bolo-crear"],
  [OWNER, "nuevo concierto", "bolo-crear"],
  [OWNER, "Què és el full de ruta?", "que-es-full-de-ruta"],
  [OWNER, "¿Qué es una convocatoria?", "que-es-convocatoria"],
  [OWNER, "crear un assaig", "assaig-crear"],
  [OWNER, "importar excel", "bolo-importar"],
  [OWNER, "canviar contrasenya", "contrasenya-canviar"],
  [OWNER, "cambiar contraseña", "contrasenya-canviar"],
  [OWNER, "change password", "contrasenya-canviar"],
  [OWNER, "com convido un músic", "grup-codi"],
  [OWNER, "afegir un músic al grup", "grup-membre-afegir"],
  [OWNER, "añadir músico", "grup-membre-afegir"],
  [OWNER, "convidar un usuari", "agencia-convidar"],
  [OWNER, "invite a user", "agencia-convidar"],
  [OWNER, "gestionar usuaris", "agencia-convidar"],
  [OWNER, "tancar la sessió", "sessio-tancar"],
  [OWNER, "log out", "sessio-tancar"],
  [OWNER, "connectar claude", "ia-connectar"],
  [OWNER, "connect chatgpt", "ia-connectar"],
  [OWNER, "mode fosc", "tema-canviar"],
  [OWNER, "dark mode", "tema-canviar"],
  [OWNER, "canviar a vista de músic", "vista-canviar"],
  [OWNER, "editar perfil", "perfil-editar"],
  [OWNER, "cambiar foto", "perfil-editar"],
  [OWNER, "com faig el full de ruta", "full-ruta-omplir"],
  [OWNER, "imprimir el full de ruta", "full-ruta-pdf"],
  [OWNER, "afegir una despesa", "bolo-despesa"],
  [OWNER, "repartir el caixet", "bolo-repartiment"],
  [OWNER, "how to split the fee", "bolo-repartiment"],
  [OWNER, "fer una factura", "factura-generar"],
  [OWNER, "create invoice", "factura-generar"],
  [OWNER, "marcar com a cobrat", "bolo-cobrat"],
  [OWNER, "cambiar el estado del concierto", "bolo-estat"],
  [OWNER, "posar un suplent", "bolo-suplent"],
  [OWNER, "buscar suplente", "bolo-suplent"],
  [OWNER, "canviar el pla", "pla-canviar"],
  [OWNER, "cancel subscription", "pla-gestionar"],
  [OWNER, "crear un grup", "grup-crear"],
  [OWNER, "nuevo grupo", "grup-crear"],
  [OWNER, "afegir una cançó", "canco-nova"],
  [OWNER, "fer una setlist", "setlist-nova"],
  [OWNER, "rider tècnic", "rider-nou"],
  [OWNER, "google calendar", "calendari-google"],
  [OWNER, "calendari", "calendari-vista"],
  [OWNER, "veure el mes", "calendari-vista"],
  [OWNER, "formulari promotor", "bolo-promotor"],
  [OWNER, "eliminar un bolo", "bolo-eliminar"],
  [OWNER, "nou contacte", "contacte-nou"],
  [OWNER, "planificar gira", "rutes-planificar"],
  [OWNER, "afegir vehicle", "grup-vehicle"],
  [OWNER, "permisos", "grup-permisos"],
  [OWNER, "què és una suplència", "que-es-suplencia"],
  [MUSIC, "confirmar assistència", "assistencia-confirmar"],
  [MUSIC, "no puc anar al bolo", "assistencia-confirmar"],
  [MUSIC, "how do i confirm a gig", "assistencia-confirmar"],
  [MUSIC, "vacances", "no-disponible"],
  [MUSIC, "unir-me a un grup", "invitacio-acceptar"],
  [MUSIC, "codi del grup", "invitacio-acceptar"],
  [MUSIC, "fer suplències", "suplencies-disponible"],
  [MUSIC, "imprimir partitures", "biblioteca-imprimir"],
  [MUSIC, "canviar contrasenya", "contrasenya-canviar"],
  [MUSIC, "editar perfil", "music-perfil-editar"],
  [MUSIC, "crear un grup", "music-grup-crear"],
  [MUSIC, "google calendar", "music-calendari-google"],
  [MUSIC, "calendari", "calendari-vista"],
  [MUSIC, "compartir el bolo", "music-bolo-compartir"],
  [MUSIC, "apuntar-me a un cotxe", "music-cotxe"],
  [MUSIC, "practicar", "practica-registrar"],
  [MUSIC, "sortir", "sessio-tancar"],
  [MUSIC, "mode escenari", "mode-escenari"],
];

// [qui pregunta, pregunta, la tasca d'un altre rol que s'anuncia (null: cap)]
const OTHER: [HelpAccess, string, string | null][] = [
  [MUSIC, "Com creo un bolo?", "bolo-crear"],
  [MUSIC, "convidar un usuari", "agencia-convidar"],
  [MANAGER, "canviar el pla", "pla-canviar"],
  [MANAGER, "crear un grup", "grup-crear"],
  // Bessones (una per vista, mateix títol): no s'anuncien com d'un altre rol.
  [MUSIC, "editar perfil", null],
  [MUSIC, "google calendar", null],
  [MUSIC, "compartir el bolo", null],
  [OWNER, "afegir una cançó", null],
  [OWNER, "Com creo un bolo?", null],
];

// Les marques de la capçalera (el menú del compte, la lupa i el «?») són a AppShell, ProfileMenu, SearchDialog i Help.
const HEADER = (key: string) => key.startsWith("perfil-menu") || key.startsWith("cerca-") || key === "ajuda-boto";

function markedLines(): string[] {
  const lines: string[] = [];
  for (const f of readdirSync(path.join(root, "src"), { recursive: true }) as string[]) {
    if (!f.endsWith(".tsx")) continue;
    for (const l of readFileSync(path.join(root, "src", f), "utf8").split(/\r?\n/)) if (l.includes("help")) lines.push(l);
  }
  return lines;
}

const tests: [string, () => void][] = [
  ["search: real questions find the right task first", () => {
    const wrong = SEARCH.filter(([a, q, id]) => first(a, q) !== id)
      .map(([a, q, id]) => `${a.view} «${q}»: expected ${id}, got ${first(a, q) ?? "nothing"} (${searchTasks(visibleTo(a), q).slice(0, 3).map((t) => t.id).join(", ")})`);
    assert.deepEqual(wrong, []);
  }],
  ["search: another role's task is announced, a twin is not", () => {
    const wrong = OTHER.filter(([a, q, id]) => (otherRole(a, q)?.id ?? null) !== id)
      .map(([a, q, id]) => `${a.view} «${q}»: expected ${id ?? "no note"}, got ${otherRole(a, q)?.id ?? "no note"}`);
    assert.deepEqual(wrong, []);
  }],
  ["search: empty or empty-worded questions list every visible task", () => {
    assert.equal(searchTasks(visibleTo(OWNER), "").length, visibleTo(OWNER).length);
    assert.equal(searchTasks(visibleTo(OWNER), "com de la?").length, visibleTo(OWNER).length);
    assert.deepEqual(searchTasks(TASKS, "xyzzy plugh"), []);
  }],
  ["roles: the musician view gets no manager task, a plain manager no owner task", () => {
    const music = visibleTo(MUSIC);
    assert.ok(music.length > 10);
    assert.deepEqual(music.filter((t) => t.who === "manager" || t.requires).map((t) => t.id), []);
    for (const [, q] of SEARCH) assert.deepEqual(searchTasks(music, q).filter((t) => t.who === "manager").map((t) => t.id), [], q);
    assert.deepEqual(visibleTo(MANAGER).filter((t) => t.requires).map((t) => t.id), []);
    assert.deepEqual(visibleTo(OWNER).filter((t) => t.who === "artist").map((t) => t.id), []);
    // Un permís d'agència només té sentit a la vista de gestió.
    assert.deepEqual(TASKS.filter((t) => t.requires && t.who !== "manager").map((t) => t.id), []);
  }],
  ["catalogue: ids, sections, routes and texts are well formed", () => {
    const ids = TASKS.map((t) => t.id);
    assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], "duplicate ids");
    for (const t of TASKS) {
      assert.match(t.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, t.id);
      assert.ok(t.section in HELP_SECTIONS, `${t.id}: section ${t.section}`);
      assert.ok(["manager", "artist", "all"].includes(t.who), `${t.id}: who`);
      assert.ok(t.requires === undefined || ["owner", "createGroups"].includes(t.requires), `${t.id}: requires`);
      assert.match(t.route, /^\/[^\s[\]]*$/, `${t.id}: route ${t.route}`);
      assert.ok(t.title.trim() && t.summary.trim(), `${t.id}: title and summary`);
      assert.ok(t.words.length > 0 && t.words.every((w) => w.trim()), `${t.id}: words`);
      const link = helpLink(t);
      // Les tasques de l'inici («/resum», les del menú del compte) passen per /ajuda?tasca=, que no perd el ?ajuda= en redirigir.
      assert.ok(t.route === "/resum" ? link === `/ajuda?tasca=${t.id}` : link.startsWith(t.route) && link.endsWith(`ajuda=${t.id}`), `${t.id}: helpLink`);
      if (t.id.startsWith("que-")) {
        assert.equal(t.steps.length, 0, `${t.id}: a «Què és…?» has no steps`);
        continue;
      }
      assert.ok(t.steps.length > 0, `${t.id}: steps`);
      assert.ok(t.steps.some((p) => p.help), `${t.id}: at least one step points at the screen`);
      for (const p of t.steps) {
        assert.ok(p.text.trim(), `${t.id}: empty step`);
        if (p.help) assert.match(p.help, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${t.id}: help ${p.help}`);
        if (p.route) assert.match(p.route, /^\/[^\s[\]?]*$/, `${t.id}: step route ${p.route}`);
      }
    }
    // Bessones: el mateix títol només per a vistes diferents.
    const byTitle = new Map<string, HelpTask[]>();
    for (const t of TASKS) byTitle.set(t.title, [...(byTitle.get(t.title) ?? []), t]);
    for (const [title, ts] of byTitle) {
      if (ts.length < 2) continue;
      assert.equal(ts.length, 2, title);
      assert.deepEqual(ts.map((t) => t.who).sort(), ["artist", "manager"], title);
    }
  }],
  ["marks: every step's help key is on a screen", () => {
    const lines = markedLines();
    const keys = [...new Set(TASKS.flatMap((t) => t.steps.map((p) => p.help).filter((k): k is string => !!k)))];
    const missing = keys.filter((k) => !lines.some((l) => l.includes(`"${k}"`)));
    const header = missing.filter(HEADER);
    assert.deepEqual(missing.filter((k) => !HEADER(k)), [], "data-help missing on screens");
    assert.deepEqual(header, [], "data-help missing in the header (AppShell, ProfileMenu, SearchDialog, Help)");
  }],
];

let passed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    passed++;
    if (process.env.HELP_VERBOSE) console.log(`ok  ${name}`);
  } catch (e) {
    console.error(`FAIL ${name}\n  ${(e as Error).message.replace(/\n/g, "\n  ")}`);
    process.exitCode = 1;
  }
}
const views = (a: HelpAccess) => visibleTo(a).length;
console.log(`${TASKS.length} tasks (owner sees ${views(OWNER)}, musician ${views(MUSIC)}). ${passed}/${tests.length} help checks passed.`);
