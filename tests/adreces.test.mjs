// Les adreces d'Escenari surten totes de src/lib/paths.ts: cap fitxer no n'escriu cap a mà, i cadascuna obre una pantalla.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { load } from "./support/app.mjs";

const { paths, PUBLIC, ALWAYS_DARK, eventIn, folderAt, isIn, isStage, moved, placeIn, sameScreen, slug, withParams } = await load("lib/paths.ts");
const { titleOf, windowTitle } = await load("lib/titles.ts");
const PLACES = ["inici", "cancons", "equip", "recursos", "documents", "cotxes", "contactes", "config", "dades", "permisos", "valors", "diners"];
const files = readdirSync("src", { recursive: true }).map((f) => f.replaceAll("\\", "/")).filter((f) => !/prova-tmp/.test(f));
// Les pantalles que hi ha: la carpeta de cada page.tsx o route.ts, sense els grups «(app)» ni les finestres «@modal».
const screens = files.filter((f) => /^app\/(?!.*@modal)(.*\/)?(page\.tsx|route\.ts)$/.test(f))
  .map((f) => "/" + f.split("/").slice(1, -1).filter((p) => !/^\(.*\)$/.test(p)).join("/"));
const pattern = (s) => new RegExp("^" + s.replaceAll(".", "\\.").replace(/\/\[\[[^\]]+\]\]/g, "(/.*)?").replace(/\[[\w-]+\]/g, "[^/]+") + "$");

// Totes les adreces del fitxer, amb dades inventades.
function all(o, name = "") {
  return Object.entries(o).flatMap(([k, v]) => {
    const n = name + k;
    if (typeof v === "string") return [[n, v]];
    if (typeof v === "object") return all(v, n + ".");
    if (k === "home") return PLACES.map((p) => [n + " " + p, v(p)]);
    return [[n, k === "stageSongs" ? v(["x", "y"]) : v("x1", "Nom")]];
  });
}

test("cada adreça del fitxer obre una pantalla que existeix", () => {
  for (const [name, address] of all(paths)) {
    const path = address.split(/[?#]/)[0];
    assert.ok(path === "/" || screens.some((s) => pattern(s).test(path)), `${name}: ${address}`);
  }
});

test("cap altre fitxer no escriu una adreça a mà", () => {
  const first = [...new Set(screens.map((s) => s.split("/")[1]))].filter((s) => s && !["api", ".well-known", "sw.js"].includes(s));
  const written = new RegExp(`(?<![@\\w.)\\]\\-:])/(?:${first.join("|")})(?=[/?#"'\`$]|\\\\/)`);
  const found = [];
  for (const f of files.filter((x) => /\.tsx?$/.test(x) && x !== "lib/paths.ts")) {
    const code = readFileSync("src/" + f, "utf8").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, "")).split("\n");
    code.forEach((l, i) => {
      const line = l.replace(/(^|\s)\/\/.*$/, "");
      // Tampoc muntada a trossos: «${list}/${id}» o list + "/".
      const pieces = /\$\{(?:list|base|here|path|pathname|href|paths\.[^{}]+)\}\/|\bpaths\.[\w.]+(?:\([^()]*\))? \+ "\/|\b(?:list|base|href) \+ "\//;
      if (!/^\s*(import|export) .*from |^\} from |import\(/.test(line) && (written.test(line) || (pieces.test(line) && !/^lib\/social/.test(f)))) found.push(`${f}:${i + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.deepEqual(found, [], "demana-les a src/lib/paths.ts");
});

test("sense compte només s'obre el que toca", () => {
  const open = (path) => PUBLIC.some((p) => new RegExp("^" + p.replaceAll(".", "\\.").replaceAll("(\\.*)", "(.*)") + "$").test(path));
  for (const make of Object.values(paths.links)) assert.ok(open(make("codi")), make("codi"));
  for (const p of [paths.landing, paths.signIn(), paths.signUp(), paths.onboarding(), paths.ai, paths.offline, "/api/mcp", "/api/ics/x"]) assert.ok(open(p), p);
  const closed = [...PLACES.map((p) => paths.home(p)), paths.folder("dc_x", "Fotos"), paths.events, paths.event("x"), paths.eventForm("x"), paths.trips, paths.stats, paths.contacts(), paths.subs, paths.material("x"), paths.socials,
    paths.song("x"), paths.rider("x"), paths.stage("x"), paths.agency(), paths.invoices(), paths.people, paths.profile, paths.library, paths.practice, paths.availability, paths.subJobs,
    paths.joinGroup(), paths.account, paths.help(), paths.entry, paths.newAgency, "/api/trips/x", "/api/cerca", "/artista", "/grup", "/concerts/x"];
  for (const p of closed) assert.ok(!open(p), p);
});

test("les adreces porten bé el que va al darrere", () => {
  assert.equal(withParams("/a?x=1", { y: "ñ &", z: "", w: null }), "/a?x=1&y=%C3%B1%20%26");
  assert.equal(paths.stage("s", { back: "/canco/x?a=1", song: "0" }), "/mode-escenari/s?back=%2Fcanco%2Fx%3Fa%3D1&song=0");
  assert.equal(paths.signIn("/conf/x?sel=Ona"), "/sign-in?redirect_url=%2Fconf%2Fx%3Fsel%3DOna");
});

test("d'una adreça se'n sap què hi ha obert", () => {
  assert.equal(eventIn(paths.event("b 1")), "b 1");
  assert.equal(eventIn(paths.eventForm("b1")), "b1");
  for (const old of ["/concerts/b1", "/artista/concerts/b1", "/artista/concerts/b1/editar", "/concerts/b1/dia"]) assert.equal(eventIn(old), "b1", old);
  for (const p of [paths.events, "/concerts", paths.home(), "/", "/artista"]) assert.equal(eventIn(p), "", p);
  assert.ok(isIn(paths.event("b1"), paths.events) && !isIn("/esdevenimentsx", paths.events));
  assert.equal(eventIn("/esdeveniments/%E0%A4%A"), "%E0%A4%A", "una adreça mal escrita no peta");
  assert.ok(isStage(paths.stageSong("x")) && !isStage(paths.song("x")));
  assert.ok(ALWAYS_DARK.test(paths.stage("x")) && ALWAYS_DARK.test(paths.signIn()) && !ALWAYS_DARK.test(paths.home()));
});

test("les pantalles del grup són una de sola, i cadascuna té la seva adreça", () => {
  assert.equal(new Set(PLACES.map((p) => paths.home(p))).size, PLACES.length);
  for (const p of PLACES) assert.equal(placeIn(paths.home(p)), p);
  for (const p of [paths.subs, paths.contacts(), paths.events, paths.socials, paths.profile, "/documents/a/b", "/configuracio/x", "/inici/x", "/"]) assert.equal(placeIn(p), null, p);
  assert.ok(sameScreen(paths.home(), paths.home("valors")) && sameScreen(paths.events, paths.events) && !sameScreen(paths.home(), paths.events) && !sameScreen(paths.events, paths.trips));
});

test("una carpeta de Documents es diu pel seu nom, i la que mana és la marca del final", () => {
  const folders = [{ id: "dc_11aa22", name: "Fotos · Estiu '27" }, { id: "dc_33bb44", name: "Fotos" }, { id: "dc_55cc66", name: "🎺" }];
  const at = folders.map((f) => paths.folder(f.id, f.name));
  assert.deepEqual(at, ["/documents/fotos-estiu-27-11aa22", "/documents/fotos-33bb44", "/documents/55cc66"]);
  at.forEach((a, i) => { assert.equal(folderAt(a, folders), folders[i]); assert.equal(placeIn(a), "recursos"); });
  assert.equal(folderAt("/documents/un-altre-nom-33bb44", folders), folders[1], "amb el nom d'abans també s'obre");
  assert.equal(folderAt("/documents/dc_33bb44", folders), folders[1], "i amb l'identificador sencer, com els enllaços vells");
  assert.equal(folderAt("/documents/fotos-999999", folders), null);
  for (const p of ["/documents", "/documents/riders", "/documents/vehicles", "/documents/contactes", "/cancons"]) assert.equal(folderAt(p, folders), undefined, p);
  assert.equal(slug("  L'Hospitalet — Nit d'Òpera, 2a col·la! "), "l-hospitalet-nit-d-opera-2a-colla");
});

test("cap adreça d'abans no es trenca: totes porten a la d'ara, amb el que duien al darrere", () => {
  const was = {
    "/artista": "/resum", "/artista?ajuda=x": "/resum?ajuda=x",
    "/grup": "/inici", "/artista/grup": "/inici", "/grups": "/inici", "/grup?grup=g1": "/inici?grup=g1", "/grup?tab=inici": "/inici",
    "/grup?tab=cancons": "/cancons", "/artista/grup?tab=cancons&grup=g1": "/cancons?grup=g1", "/grup?tab=equip&persona=p1": "/equip?persona=p1",
    "/grup?tab=recursos": "/documents", "/artista/grup?tab=recursos&carpeta=dc_1": "/documents/dc_1", "/grup?tab=documents": "/documents/riders", "/grup?tab=cotxes": "/documents/vehicles", "/grup?tab=contactes": "/documents/contactes",
    "/grup?tab=config": "/configuracio", "/grup?tab=dades": "/configuracio/dades", "/grup?tab=permisos": "/configuracio/permisos", "/grup?tab=valors&ajuda=y": "/configuracio/valors?ajuda=y", "/grup?tab=diners": "/configuracio/diners", "/grup?tab=perill": "/configuracio",
    "/grup?tab=constructor": "/inici", "/grup?tab=res": "/inici",
    "/concerts": "/esdeveniments", "/artista/concerts?vista=calendari&dia=2031-05-10": "/esdeveniments?vista=calendari&dia=2031-05-10", "/concerts?full=1": "/esdeveniments?full=1",
    "/agenda": "/esdeveniments", "/calendari": "/esdeveniments", "/artista/agenda": "/esdeveniments", "/artista/calendari?dia=2031-05-10": "/esdeveniments?dia=2031-05-10",
    "/concerts/c1": "/esdeveniments/c1", "/artista/concerts/c1?ajuda=z": "/esdeveniments/c1?ajuda=z", "/concerts/c1/dia": "/esdeveniments/c1", "/artista/concerts/c1/dia": "/esdeveniments/c1", "/concerts/c1/editar": "/esdeveniments/c1/editar", "/artista/concerts/c%201": "/esdeveniments/c%201",
    "/artista/rutes": "/rutes", "/artista/estadistiques": "/estadistiques", "/artista/perfil": "/perfil", "/artista/biblioteca?x=1": "/biblioteca?x=1",
    "/contactes?contacte=k": "/documents/contactes/tots?contacte=k", "/artista/contactes": "/documents/contactes/tots", "/grup/xarxes?connected=instagram": "/xarxes?connected=instagram", "/suplents": "/equip/suplents",
    "/els-meus-grups?code=ABC": "/crea-grup?code=ABC", "/escenari-mode/s1?back=%2Fcanco%2Fx&song=2": "/mode-escenari/s1?back=%2Fcanco%2Fx&song=2", "/escenari-mode/song/x": "/mode-escenari/song/x", "/escenari-mode/multi?ids=a,b": "/mode-escenari/multi?ids=a,b",
  };
  for (const [from, to] of Object.entries(was)) {
    const url = new URL(from, "https://x.test"), now = moved(url.pathname, url.search);
    assert.equal(now, to, from);
    const end = new URL(now, "https://x.test");
    assert.equal(moved(end.pathname, end.search), null, "d'un sol salt: " + from);
    assert.ok(screens.some((s) => pattern(s).test(end.pathname)), "existeix: " + now);
  }
  // Les d'ara no es mouen: tampoc les que no han canviat mai, ni les d'altres serveis.
  for (const [name, a] of all(paths)) assert.equal(moved(a.split("?")[0], "?x=1"), null, name);
  for (const p of ["/api/ics/x", "/api/mcp", "/.well-known/x", "/sign-in", "/sign-up", "/resum", "/manifest.webmanifest", "/artistax", "/grupx", "/concertsx"]) assert.equal(moved(p), null, p);
});

test("cada pantalla del menú i del compte diu on ets al títol de la finestra", () => {
  const inside = files.filter((f) => /^app\/\(app\)\/(?!@modal).*page\.tsx$/.test(f) && !/material|\[id\]/.test(f));
  assert.ok(inside.length > 15);
  for (const f of inside) assert.match(readFileSync("src/" + f, "utf8"), /export const metadata = \{ title: titleOf\(|generateMetadata[^\n]*titleOf\(/, f);
  for (const [name, a] of all(paths)) {
    const path = a.split("?")[0];
    if (inside.some((f) => pattern("/" + f.split("/").slice(1, -1).filter((p) => !/^\(.*\)$/.test(p)).join("/")).test(path))) assert.ok(titleOf(path), name);
  }
  assert.equal(windowTitle(titleOf(paths.home("cancons"))), "Cançons · Escenari");
  assert.equal(titleOf(paths.folder("dc_11aa22", "Fotos")), "Documents");
  assert.equal(titleOf(paths.contacts()), "Contactes");
  assert.equal(windowTitle(titleOf(paths.event("x"))), "Escenari", "un esdeveniment porta el seu nom, que ve del servidor");
});

test("tornar enrere després de desar no deixa la pantalla encallada a la pestanya d'abans", () => {
  // Les pestanyes canvien d'adreça amb history.pushState: Next hi guarda l'arbre de la pantalla on s'era. Després de
  // desar ja no té aquella pàgina, i si la pantalla del grup l'hagués d'esperar, no canviaria mai (PageSlot).
  const dir = "src/app/(app)/(grup)/", layout = readFileSync(dir + "layout.tsx", "utf8"), slot = readFileSync(dir + "PageSlot.tsx", "utf8");
  assert.match(layout, /<PageSlot>\{children\}<\/PageSlot>/);
  assert.match(slot, /<Suspense key=\{usePathname\(\)\} fallback=\{null\}>/);
});
