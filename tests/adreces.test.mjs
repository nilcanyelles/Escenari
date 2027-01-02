// Les adreces d'Escenari surten totes de src/lib/paths.ts: cap fitxer no n'escriu cap a mà, i cadascuna obre una pantalla.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { load } from "./support/app.mjs";

const { paths, PUBLIC, ALWAYS_DARK, codeOf, eventAt, eventIn, folderAt, inside, isIn, isStage, moved, onlyAgency, placeIn, readCode, samePage, sameScreen, slug, toAgency, withParams } = await load("lib/paths.ts");
const { eventPath, eventTabs } = await load("lib/event-screen.ts");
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
    if (k === "home" || k === "agency") return PLACES.map((p) => [n + " " + p, v(p)]);
    return [[n, k === "stageSongs" ? v(["x", "y"]) : v("x1", "Nom")]];
  });
}

test("cada adreça del fitxer obre una pantalla que existeix", () => {
  for (const [name, address] of all(paths)) {
    const path = inside(address.split(/[?#]/)[0]);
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
  const closed = [...PLACES.map((p) => paths.home(p)), paths.folder("dc_x", "Fotos"), paths.events, paths.event("x"), paths.event("x", "Nom", "editar"), paths.trips, paths.stats, paths.contacts(), paths.subs, paths.material("x"), paths.socials,
    paths.song("x"), paths.rider("x"), paths.stage("x"), paths.agency(), paths.invoices(), paths.people, paths.profile, paths.library, paths.practice, paths.availability, paths.subJobs,
    paths.newGroup, paths.account, paths.help(), paths.entry, paths.newAgency, "/api/trips/x", "/api/cerca", "/artista", "/grup", "/concerts/x", "/persona", "/pdf", "/invitacio", "/formularis/x"];
  for (const p of closed) assert.ok(!open(p), p);
});

test("les adreces porten bé el que va al darrere", () => {
  assert.equal(withParams("/a?x=1", { y: "ñ &", z: "", w: null }), "/a?x=1&y=%C3%B1%20%26");
  assert.equal(paths.stage("s", { back: "/canco/x?a=1", song: "0" }), "/mode-escenari/s?back=%2Fcanco%2Fx%3Fa%3D1&song=0");
  assert.equal(paths.signIn("/conf/x?sel=Ona"), "/sign-in?redirect_url=%2Fconf%2Fx%3Fsel%3DOna");
});

test("d'una adreça se'n sap què hi ha obert", () => {
  assert.equal(eventIn(paths.event("b 1")), "b 1");
  assert.deepEqual(eventAt(paths.event("b1", "Festa Major", "editar")), { code: "b1", at: "editar" });
  assert.deepEqual(eventAt(paths.event("b1", "", "balanc")), { code: "b1", at: "balanc" });
  for (const old of ["/concerts/b1", "/artista/concerts/b1", "/artista/concerts/b1/editar", "/concerts/b1/dia", "/esdeveniments/un-nom-de-fa-temps-b1"]) assert.equal(eventIn(old), "b1", old);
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

test("un enllaç a l'agència diu que ho és, i dins de l'agència cada pantalla és la seva", () => {
  for (const p of ["inici", "equip", "recursos", "contactes", "config"]) assert.deepEqual([toAgency(paths.agency(p)), toAgency(paths.home(p))], [paths.home(p), null], p);
  assert.deepEqual([toAgency(paths.newGroupHere), toAgency(paths.plan), toAgency("/documents/contactes?contacte=k&grup=tots"), toAgency("/inici?grup=g1")], ["/grups?crea=1", "/configuracio/pla", "/documents/contactes?contacte=k", null]);
  assert.ok(onlyAgency(paths.groups) && onlyAgency(paths.plan) && !onlyAgency(paths.home()) && placeIn(paths.groups) === null && placeIn(paths.plan) === null);
  // En un grup, tot el grup és una sola pantalla; a l'agència, els documents entre ells i la configuració entre ella.
  const same = (a, b) => sameScreen(paths.home(a), paths.home(b), false);
  assert.ok(same("recursos", "documents") && same("documents", "cotxes") && same("config", "dades"));
  assert.ok(!same("inici", "equip") && !same("recursos", "contactes") && !same("config", "inici") && sameScreen(paths.home(), paths.home("equip")));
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
  assert.equal(slug("Cercavila de la colla gran amb tots els convidats de la comarca del Bages"), "cercavila-de-la-colla-gran-amb-tots-els-convidats-de-la", "si no hi cap, es talla per una paraula sencera");
  assert.equal(slug("  L'Hospitalet — Nit d'Òpera, 2a col·la! "), "l-hospitalet-nit-d-opera-2a-colla");
});

test("el codi d'una cosa surt del seu identificador, és curt i no es confon amb cap altre", () => {
  const now = 1798848131088, ids = ["c1", "c999", "sg_demo_4", "rd_prova_dos"];
  for (const p of ["c", "sg", "rd"]) for (let i = 0; i < 400; i++) ids.push(p + (now + i), p + (now + i) + i, p + (now + i * 977) + String(i).padStart(3, "0"));
  for (const [p, t] of [["c", "concerts"], ["sg", "songs"], ["rd", "riders"]]) {
    const own = [...new Set(ids.filter((id) => id.startsWith(p)))], codes = own.map(codeOf);
    assert.equal(new Set(codes).size, own.length, t);
    own.forEach((id, i) => assert.deepEqual(readCode(p, codes[i]), { id }, id));
  }
  assert.equal(codeOf("c" + now).length, 8);
  // Els de 17 lletres no es poden escurçar sols: el final, i es busca. Un de xifres no es pot fer passar mai per un d'aquests.
  assert.equal(codeOf("cmu499aa12ab34ef5"), "2ab34ef5");
  assert.deepEqual(readCode("c", "2ab34ef5"), { tail: "2ab34ef5" });
  for (let n = parseInt("10000000", 36), i = 0; i < 200000; i++, n += 9973) { const code = codeOf("c" + n); if (/^[0-9a-f]{8}$/.test(code)) assert.fail(code); }
  for (const id of ids) assert.equal(codeOf(codeOf(id)), codeOf(id), "el codi d'un codi és ell mateix");
});

test("un esdeveniment porta el títol, la població i el dia, sense repetir res ni dir res de privat", () => {
  const e = (more) => eventPath({ id: "b1", kind: "bolo", date: "2027-02-13", city: "Vic, Barcelona, Espanya", festaEntitat: "", venue: "Casa d'algú", address: "Carrer amagat", amount: 4321, status: "pendent", contact: { name: "Promotora" }, ...more }).slice("/esdeveniments/".length);
  assert.equal(e({ festaEntitat: "Festa Major '27" }), "festa-major-27-vic-13-febrer-2027-b1");
  assert.equal(e({ festaEntitat: "Festa Major de Vic 2027" }), "festa-major-de-vic-2027-13-febrer-b1", "ni la població ni l'any, si el títol ja els diu");
  assert.equal(e({ festaEntitat: "Concert del 13 de febrer" }), "concert-del-13-de-febrer-vic-2027-b1");
  assert.equal(e({ festaEntitat: "Vicfest", city: "Vic" }), "vicfest-vic-13-febrer-2027-b1", "només paraules senceres");
  assert.equal(e({}), "vic-13-febrer-2027-b1");
  assert.equal(e({ kind: "assaig" }), "assaig-vic-13-febrer-2027-b1");
  assert.equal(e({ city: "" }), "bolo-13-febrer-2027-b1", "sense títol ni població no hi surt el lloc");
  assert.equal(e({ date: "2027-03-01", dayPending: true }), "vic-b1", "encara sense dia");
  assert.equal(e({ date: "2027-03-01", routeSheet: { dayPending: true } }), "vic-b1");
  assert.equal(e({ festaEntitat: "🎺" }), "vic-13-febrer-2027-b1");
  assert.ok(e({ festaEntitat: "Un títol molt llarg ".repeat(20) }).endsWith("-vic-13-febrer-2027-b1"), "per llarg que sigui, el final hi és sencer");
  for (const t of eventTabs()) assert.equal(eventAt(eventPath({ id: "b1" }, t)).at, t === "informacio" ? "" : t);
});

test("el nom i la pestanya no fan una altra pantalla; el formulari, sí", () => {
  const a = eventPath({ id: "b1", festaEntitat: "Nom vell" }), b = eventPath({ id: "b1", festaEntitat: "Nom nou" }, "ubicacions");
  assert.ok(samePage(a, b) && samePage(a, "/concerts/b1") && samePage(a, "/esdeveniments/b1"));
  assert.ok(!samePage(a, eventPath({ id: "b1", festaEntitat: "Nom vell" }, "editar")) && !samePage(a, eventPath({ id: "b2", festaEntitat: "Nom vell" })) && !samePage(a, paths.events));
  assert.equal(inside(b), "/esdeveniments/b1");
  assert.equal(inside(paths.song("sg1", "Cançó de l'aigua")), "/canco/sg1");
  assert.equal(inside(paths.rider("rd1", "Rider so")), "/rider/rd1");
  assert.equal(inside(paths.newRider("g").split("?")[0]), "/rider/new");
  for (const p of ["/", "/cancons", "/documents/riders", "/documents/fotos-11aa22", "/documents/contactes/tots", "/esdeveniments", "/esdeveniments/b1/res", "/api/mcp", "/formulari/x-y"]) assert.equal(inside(p), p, p);
  // Cap pantalla fixa de dins d'/esdeveniments no s'ha de prendre per un esdeveniment: si se n'afegeix una, cal dir-ho a paths.ts.
  for (const root of ["/esdeveniments", "/cancons", "/documents/riders"]) for (const s of screens.filter((x) => x.startsWith(root + "/") && !x.includes("["))) assert.equal(inside(s), s, s);
});

test("cap adreça d'abans no es trenca: totes porten a la d'ara, amb el que duien al darrere", () => {
  const was = {
    "/artista": "/resum", "/artista?ajuda=x": "/resum?ajuda=x",
    "/grup": "/inici", "/artista/grup": "/inici", "/grup?grup=g1": "/inici?grup=g1", "/grup?tab=inici": "/inici",
    "/grup?tab=cancons": "/cancons", "/artista/grup?tab=cancons&grup=g1": "/cancons?grup=g1", "/grup?tab=equip&persona=p1": "/equip?persona=p1",
    "/grup?tab=recursos": "/documents", "/artista/grup?tab=recursos&carpeta=dc_1": "/documents/dc_1", "/grup?tab=documents": "/documents/riders", "/grup?tab=cotxes": "/documents/vehicles", "/grup?tab=contactes": "/documents/contactes",
    "/grup?tab=config": "/configuracio", "/grup?tab=dades": "/configuracio/dades", "/grup?tab=permisos": "/configuracio/permisos", "/grup?tab=valors&ajuda=y": "/configuracio/valors?ajuda=y", "/grup?tab=diners": "/configuracio/diners", "/grup?tab=perill": "/configuracio",
    "/grup?tab=constructor": "/inici", "/grup?tab=res": "/inici",
    "/agencia": "/inici?grup=tots", "/agencia?tab=inici": "/inici?grup=tots", "/agencia?tab=res&ajuda=x": "/inici?ajuda=x&grup=tots", "/agencia?tab=grups": "/grups", "/agencia?tab=grups&crea=1": "/grups?crea=1", "/agencia?crea=1": "/grups?crea=1",
    "/agencia?tab=membres&ajuda=x": "/equip?ajuda=x&grup=tots", "/agencia?tab=contactes&contacte=k": "/documents/contactes?contacte=k&grup=tots", "/agencia?billing=ok&session_id=cs_1": "/configuracio/pla?billing=ok&session_id=cs_1", "/agencia?tab=membres&billing=cancel": "/configuracio/pla?billing=cancel",
    "/concerts": "/esdeveniments", "/artista/concerts?vista=calendari&dia=2031-05-10": "/esdeveniments?vista=calendari&dia=2031-05-10", "/concerts?full=1": "/esdeveniments?full=1",
    "/agenda": "/esdeveniments?vista=mes", "/calendari": "/esdeveniments?vista=mes", "/artista/agenda": "/esdeveniments?vista=mes", "/artista/calendari?dia=2031-05-10": "/esdeveniments?vista=mes&dia=2031-05-10",
    "/concerts/c1": "/esdeveniments/c1", "/artista/concerts/c1?ajuda=z": "/esdeveniments/c1?ajuda=z", "/concerts/c1/dia": "/esdeveniments/c1", "/artista/concerts/c1/dia": "/esdeveniments/c1", "/concerts/c1/editar": "/esdeveniments/c1/editar", "/artista/concerts/c%201": "/esdeveniments/c%201",
    "/artista/rutes": "/rutes", "/artista/estadistiques": "/estadistiques", "/artista/perfil": "/perfil", "/artista/biblioteca?x=1": "/biblioteca?x=1",
    "/contactes?contacte=k": "/documents/contactes/tots?contacte=k", "/artista/contactes": "/documents/contactes/tots", "/canco/sg1?back=%2Fbiblioteca&backLabel=Biblioteca": "/cancons/sg1?back=%2Fbiblioteca&backLabel=Biblioteca", "/canco/sg1798848131088123": "/cancons/" + codeOf("sg1798848131088123"),
    "/rider/rd1": "/documents/riders/rd1", "/rider/new?band=g1": "/documents/riders/nou?band=g1", "/concerts/c1798848131088/editar": "/esdeveniments/" + codeOf("c1798848131088") + "/editar", "/concerts/cmu499aa12ab34ef5": "/esdeveniments/ab34ef5".replace("ab34ef5", "2ab34ef5"),
    "/f/abc?x=1": "/formulari/abc?x=1", "/conf/abc?sel=Ona": "/confirma/abc?sel=Ona", "/s/abc": "/suplencia/abc", "/ct/abc": "/contracte/abc", "/a/abc": "/aprova/abc", "/m/abc?dl=1": "/pdf/abc?dl=1",
    "/p/abc": "/persona/abc", "/i/abc": "/invitacio/abc", "/u/ABC-123": "/uneix-te/ABC-123", "/j/abc": "/invitacio-agencia/abc",
    "/grup/xarxes?connected=instagram": "/xarxes?connected=instagram", "/suplents": "/equip/suplents",
    "/els-meus-grups?code=ABC": "/crea-grup?code=ABC", "/escenari-mode/s1?back=%2Fcanco%2Fx&song=2": "/mode-escenari/s1?back=%2Fcanco%2Fx&song=2", "/escenari-mode/song/x": "/mode-escenari/song/x", "/escenari-mode/multi?ids=a,b": "/mode-escenari/multi?ids=a,b",
  };
  for (const [from, to] of Object.entries(was)) {
    const url = new URL(from, "https://x.test"), now = moved(url.pathname, url.search);
    assert.equal(now, to, from);
    const end = new URL(now, "https://x.test");
    assert.equal(moved(end.pathname, end.search), null, "d'un sol salt: " + from);
    assert.ok(screens.some((s) => pattern(s).test(inside(end.pathname))), "existeix: " + now);
  }
  // El codi d'un enllaç no canvia mai, i un de vell s'obre sense compte igual que el nou.
  for (const make of Object.values(paths.links)) assert.match(make("aB_9-z"), /^\/[a-z-]{3,}\/aB_9-z$/);
  // Les d'ara no es mouen: tampoc les que no han canviat mai, ni les d'altres serveis.
  for (const [name, a] of all(paths)) assert.equal(moved(a.split("?")[0], "?x=1"), null, name);
  for (const p of ["/api/ics/x", "/api/mcp", "/.well-known/x", "/sign-in", "/sign-up", "/resum", "/manifest.webmanifest", "/artistax", "/grupx", "/concertsx"]) assert.equal(moved(p), null, p);
});

test("cada pantalla del menú i del compte diu on ets al títol de la finestra", () => {
  const pages = files.filter((f) => /^app\/\(app\)\/(?!@modal).*page\.tsx$/.test(f) && !/material|\[id\]/.test(f));
  assert.ok(pages.length > 15);
  for (const f of pages) assert.match(readFileSync("src/" + f, "utf8"), /export const metadata = \{ title: titleOf\(|generateMetadata[\s\S]{0,260}titleOf\(/, f);
  for (const [name, a] of all(paths)) {
    const path = inside(a.split("?")[0]);
    if (pages.some((f) => pattern("/" + f.split("/").slice(1, -1).filter((p) => !/^\(.*\)$/.test(p)).join("/")).test(path))) assert.ok(titleOf(path), name);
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
