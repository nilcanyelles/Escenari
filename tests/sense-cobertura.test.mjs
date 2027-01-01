// Consultar un esdeveniment sense cobertura: què es desa a l'aparell i què fa
// /sw.js amb connexió i sense (tot amb gent i bolos inventats).
import { existsSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { load } from "./support/app.mjs";

const { offlineCopy, toDrop } = await load("lib/event-offline.ts");
const { GET } = await load("app/sw.js/route.ts");
const { splashHtml, STARTUP, startupFile } = await load("lib/splash.ts");

const car = { id: "x", mode: "cotxe", driver: "Prova Ona", tickets: [{ id: "bitllet-secret", name: "Bitllet" }] };
const event = {
  concert: { id: "b", date: "2030-01-01", kind: "bolo", bandName: "Grup de prova", amount: 98765, payouts: { "Prova Ona": 4321 }, agencyPct: 17.5, contract: { clauses: "clàusula secreta" }, contractToken: "contracte-secret", clientInvoiceFileId: "factura-secreta", attToken: "enllac-secret", attendance: { "Prova Ona": "yes" }, routeSheet: { horaris: [{ fase: "Prova de so", hora: "18:00" }] }, contact: { name: "Promotora Prova", phone: "600000001" } },
  band: { id: "g", name: "Grup de prova", rate: 98765, tags: [], members: [{ name: "Prova Ona", role: "", instruments: ["Veu"], phone: "600999999", email: "ona@prova.cat", perms: { admin: true } }], crew: [], backups: [{ name: "Suplent Prova", phone: "600999999" }], joinCode: "codi-secret", publicToken: "pagina-secreta" },
  navApp: "google", today: "2030-01-01", me: "Prova Ona", who: "ona", can: { form: true, admin: true, events: true, finances: true, setlists: true, contacts: true },
  formations: [], photos: { "prova ona": "foto-secreta" }, linked: [], unavail: { "Prova Ona": "motiu-secret" }, requests: [{ id: "peticio-secreta" }],
  riders: [{ id: "r", name: "Rider", token: "rider-secret" }], riderAnswer: "", setlist: { id: "s", name: "Setlist", songs: ["Cançó inventada"], token: "setlist-secret" }, setlists: [], shareLink: { id: "promotor-secret", code: "codi-secret" },
  trips: { canEdit: true, places: [{ address: "casa-secreta" }], vehicles: ["matricula-secreta"], vehicleSeats: { "matricula-secreta": 9 }, defaultBase: { name: "", address: "casa-secreta", city: "" }, trips: [{ id: "t", published: true, transports: [car] }, { id: "esborrany-secret", published: false, transports: [] }] },
  starts: [{ address: "casa-secreta" }], money: { total: 98765 }, mine: 4321, expenses: [{ id: "despesa-secreta", amount: 98765 }], cents: true, claims: [{ id: "avancat-secret", amount: 98765 }],
};

test("a l'aparell no s'hi desen diners, enllaços privats, esborranys ni dades de la gent del grup", () => {
  const copy = offlineCopy(event), text = JSON.stringify(copy);
  for (const no of ["98765", "4321", "17.5", "secret", "600999999", "ona@prova.cat"]) assert.ok(!text.includes(no), `hi ha «${no}»`);
  assert.ok(Object.values(copy.can).every((x) => x === false), "només per mirar");
  // El que cal el dia del bolo sí que hi és.
  for (const yes of ["Prova de so", "Promotora Prova", "600000001", "Cançó inventada", '"driver":"Prova Ona"', '"instruments":["Veu"]', '"Prova Ona":"yes"']) assert.ok(text.includes(yes), `falta «${yes}»`);
  assert.equal(event.concert.amount, 98765, "l'original no es toca");
  assert.doesNotMatch(JSON.stringify(offlineCopy({ ...event, can: { ...event.can, contacts: false } })), /Promotora Prova|600000001/, "el contacte, només qui el pot veure");
});

test("si entra algú altre s'esborra tot, i dels propis només queden els últims", () => {
  const now = Date.now(), day = 86400000, mine = Array.from({ length: 33 }, (_, i) => ({ id: "e" + i, at: now - i * 1000, who: "ona" }));
  assert.deepEqual(toDrop([...mine.slice(0, 2), { id: "z", at: now, who: "pau" }], "pau", now), ["e0", "e1"]);
  assert.deepEqual(toDrop(mine, "ona", now), ["e30", "e31", "e32"]);
  assert.deepEqual(toDrop([mine[0], { id: "vell", at: now - 61 * day, who: "ona" }], "ona", now), ["vell"]);
});

test("/sw.js: amb connexió no canvia res; sense, ensenya la pàgina desada", async () => {
  const on = {}, saved = new Map(), asked = [];
  let online = true;
  const html = `<link href="/_next/static/css/a1.css?dpl=1"><script src="/_next/static/chunks/main-b2.js"></script><script>self.__next_f.push([1,"[\\"static/chunks/app/sense-cobertura/page-c3.js\\"]"])</script>`;
  const cache = { put: async (k, v) => { saved.set(k, v); } };
  vm.runInNewContext(await (await GET()).text(), {
    URL, Set, Promise, Error, Response, location: { origin: "https://prova.test" },
    self: { addEventListener: (k, f) => { on[k] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} }, registration: {} },
    caches: { open: async () => cache, keys: async () => [], match: async (k) => saved.get(k) },
    fetch: async (r) => { const url = typeof r === "string" ? r : r.url; asked.push(url); if (!online) throw new Error("sense xarxa"); return url === "/sense-cobertura" ? new Response(html) : new Response("de la xarxa"); },
  });
  let work;
  on.install({ waitUntil: (p) => { work = p; } });
  await work;
  assert.deepEqual([...saved.keys()].sort(), ["/_next/static/chunks/app/sense-cobertura/page-c3.js", "/_next/static/chunks/main-b2.js", "/_next/static/css/a1.css", "/sense-cobertura"]);
  const visit = async (url, mode = "navigate", method = "GET") => { let r; on.fetch({ request: { url: "https://prova.test" + url, mode, method }, respondWith: (p) => { r = p; } }); return r && (await r).text(); };
  assert.equal(await visit("/esdeveniments/b"), "de la xarxa");
  online = false;
  assert.equal(await visit("/esdeveniments/b"), html);
  assert.equal(await visit("/_next/static/css/a1.css?dpl=1", "no-cors"), "de la xarxa", "el fitxer desat");
  await assert.rejects(visit("/_next/static/css/altre.css", "no-cors"));
  // En obrir l'app, la pantalla d'obertura a l'instant; el que ella obre i els enllaços, com sempre.
  const open = async (url, referrer = "") => { let r; on.fetch({ request: { url: "https://prova.test" + url, mode: "navigate", method: "GET", referrer }, waitUntil() {}, respondWith: (p) => { r = p; } }); return (await r).text(); };
  assert.equal(await open("/resum"), splashHtml());
  online = true;
  assert.equal(await open("/resum?obert"), "de la xarxa");
  assert.equal(await open("/resum", "https://prova.test/esdeveniments"), "de la xarxa");
  online = false;
  // Dades, fitxers i enviaments no els toca mai.
  for (const [u, m, k] of [["/api/file/1", "navigate", "GET"], ["/esdeveniments/b", "cors", "GET"], ["/esdeveniments/b", "navigate", "POST"]]) assert.equal(await visit(u, m, k), undefined);
});

test("la pantalla d'obertura: obre l'app sola, sense baixar res, i l'iPhone té totes les imatges", () => {
  const h = splashHtml();
  assert.match(h, /location\.replace\("\/resum\?obert"\)/);
  assert.doesNotMatch(h, /(src|href)=|https?:\/\/(?!www\.w3\.org)/);
  assert.equal(new Set(STARTUP.map((s) => s.media)).size, STARTUP.length);
  for (const s of STARTUP) for (const t of ["dark", "light"]) assert.ok(existsSync("public" + startupFile(s, t)), startupFile(s, t));
});
