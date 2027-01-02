// El Calendari d'Esdeveniments: les dates, l'adreça, què surt a cada dia i qui hi pot crear (bolos i gent inventats).
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { actAs, freshDb, load } from "./support/app.mjs";

const cal = await load("lib/events-calendar.ts");
const { eventLines } = await load("lib/event-screen.ts");
const { default: ConcertsView } = await load("components/ConcertsView.tsx");
const { allEventsAction } = await load("app/(app)/concerts/actions.ts");
const { memberEvents } = await load("lib/events-list.ts");
const { getProfile } = await load("lib/current-user.ts");

const TODAY = "2027-01-02"; // un dissabte
const read = (search) => cal.readPlace(new URLSearchParams(search), TODAY);
const ev = (id, date, more = {}) => ({ id, date, kind: "bolo", status: "confirmat", time: "20:30", exactTime: "", venue: "Sala Inventada", city: "Girona", address: "", bandId: "g", bandName: "Els Trons", festaEntitat: "", amount: 0, attendance: {}, tags: [], ...more });
const band = (id, name) => ({ id, name, members: [], crew: [], color1: "", logo: "" });
const RIGHTS = { area: "artist", events: true, admin: true };
function screen(search, concerts, more = {}) {
  globalThis.__testUrl = new URL("http://localhost/esdeveniments" + search);
  const h = renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: { refresh() {}, push() {}, prefetch() {} } },
    createElement(ConcertsView, { area: "artist", bands: [band("g", "Els Trons")], concerts, rights: { g: RIGHTS }, selectedBandId: "g", today: TODAY, ...more })));
  return h.replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
}
const text = (h) => h.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const list = (h) => h.split('class="cal-list"')[1]?.split("</section>")[0] || "";

test("el mes, en setmanes senceres; també quan en té sis o canvia l'any", () => {
  const of = (m) => { const d = cal.monthDays(m); return [d.length, d[0], d.at(-1)]; };
  assert.deepEqual(of("2027-01"), [35, "2026-12-28", "2027-01-31"]);
  assert.deepEqual(of("2027-05"), [42, "2027-04-26", "2027-06-06"]); // comença en dissabte
  assert.deepEqual(of("2027-02"), [28, "2027-02-01", "2027-02-28"]);
  assert.deepEqual(of("2028-02"), [35, "2028-01-31", "2028-03-05"]);
});

test("endavant i enrere, també d'any, sense cap dia triat; en tornar al d'ara, avui", () => {
  const go = (p, ...ns) => ns.reduce((x, n) => cal.step(x, n, TODAY), p), at = (p) => [p.at, p.day];
  assert.deepEqual(at(go(read("vista=mes&dia=2027-01-31"), 1)), ["2027-02-01", ""]);
  assert.deepEqual(at(go(read("vista=mes"), -1)), ["2026-12-01", ""]);
  assert.deepEqual(at(go(read("vista=mes"), -1, 1)), [TODAY, ""]);
  assert.deepEqual(at(go(read("vista=mes"), ...Array(13).fill(1))), ["2028-02-01", ""]);
  assert.equal(cal.weekDays(go(read("vista=setmana"), 1).at)[0], "2027-01-04");
  assert.equal(cal.weekDays(go(read("vista=setmana"), -1).at)[0], "2026-12-21");
  assert.deepEqual(at(go(read("vista=any"), 2)), ["2029-01-01", ""]);
  const title = (q) => cal.titleOfPlace(read(q)).join(" ").trim();
  assert.deepEqual(["vista=mes", "vista=setmana", "vista=setmana&dia=2027-01-13", "vista=setmana&dia=2027-02-01", "vista=any&quan=2028"].map(title), ["Gener 2027", "28 des – 3 gen 2026–2027", "11–17 gen 2027", "1–7 feb 2027", "2028"]);
});

test("l'adreça diu què es mira i es torna a llegir igual; la d'abans i les mal escrites també obren", () => {
  for (const q of ["", "?vista=mes", "?vista=mes&dia=2027-01-16", "?vista=mes&quan=2025-11", "?vista=setmana&dia=2026-12-31", "?vista=setmana&quan=2027-03-01", "?vista=any", "?vista=any&quan=2029"]) assert.equal(cal.writePlace(q, read(q), TODAY), q);
  assert.deepEqual(read("vista=calendari&dia=2027-03-05"), { view: "mes", at: "2027-03-05", day: "2027-03-05" });
  assert.deepEqual(read("dia=2027-03-05"), { view: "llista", at: TODAY, day: "" }); // «per confirmar» porta a la Llista
  for (const q of ["vista=mes&dia=2027-02-31", "vista=mes&dia=x", "vista=mes&quan=abril", "vista=mes&quan=2027-13"]) assert.deepEqual(read(q), { view: "mes", at: TODAY, day: "" }, q);
  assert.equal(read("vista=x").view, "llista");
  // Els altres paràmetres hi segueixen sent, i la Llista no en porta cap de seu.
  assert.equal(cal.writePlace("?full=1&vista=mes&dia=2027-01-16", cal.switchTo(read("vista=mes&dia=2027-01-16"), "llista"), TODAY), "?full=1");
});

test("si l'adreça no diu cap vista, l'última que s'ha mirat, i per avui; un enllaç mana sempre", () => {
  const then = (q, last) => cal.readPlace(new URLSearchParams(q), TODAY, last);
  for (const v of ["llista", "mes", "setmana", "any"]) {
    assert.equal(cal.seenView(`a=1; ${cal.VIEW_COOKIE}=${v}; b=2`), v);
    assert.deepEqual(then("", v), { view: v, at: TODAY, day: "" });
    assert.equal(then("full=1", v).view, v);
    assert.equal(then("vista=setmana", v).view, "setmana"); assert.equal(then("vista=llista", v).view, "llista");
    assert.equal(then("dia=2027-03-05", v).view, "llista"); assert.equal(then("ajuda=bolo-crear", v).view, "llista");
  }
  for (const c of ["", "escenari_events_view=", "escenari_events_view=undefined", "escenari_events_view=x", "no_escenari_events_view=mes"]) assert.equal(cal.seenView(c), "llista", c);
  // El servidor ja l'envia bona: la pantalla hi surt d'entrada.
  assert.match(screen("", [], { view: "any" }), /class="cal-month/); assert.match(screen("", [], { view: "setmana" }), /class="cal-week/);
  assert.doesNotMatch(screen("", [], { view: "llista" }), /cal-month|cal-week/); assert.doesNotMatch(screen("?dia=2027-01-16", [], { view: "any" }), /cal-month/);
});

test("l'any: el dia amb menys, el més fluix; el que en té més, el més fort; i els del mig, tots diferents", () => {
  const n = (k, off = 0) => [...Array(k).keys()].map((i) => ev("x" + i, "2027-01-16", i < off ? { status: "cancel·lat" } : {}));
  const of = (...days) => days.map(cal.heatScale(days)), grows = (l) => l.every((x, i) => !i || x > l[i - 1]);
  const six = of(n(1), n(2), n(3), n(4), n(5), n(6)); assert.equal(six[0], 0); assert.equal(six[5], 1); assert.ok(grows(six), six.join());
  const gap = of(n(1), n(3), n(6), n(20)); assert.ok(gap[2] - gap[1] >= 0.15, "3 i 6 es distingeixen encara que un dia n'hi hagi vint: " + gap);
  // El mínim i el màxim els posen els dies que es veuen, no un número fix.
  assert.deepEqual(of(n(3), n(6)), [0, 1]); assert.deepEqual(of(n(1), n(1)), [0.5, 0.5]); assert.deepEqual(of(n(4)), [0.5]); assert.deepEqual(of([], n(2), n(3)), [0, 0, 1]);
  // Els cancel·lats no hi sumen, i un dia només amb cancel·lats és dels fluixos.
  assert.deepEqual(of(n(3, 2), n(2)), [0, 1]); assert.deepEqual(of(n(2, 2), n(1), n(2)), [0, 0, 1]);
  const at = (day, k) => [...Array(k).keys()].map((i) => ev(day + i, "2027-01-" + day)), html = screen("?vista=any", [...at("10", 3), ...at("11", 6), ...at("12", 9)]);
  const h = [...html.matchAll(/class="has( deep)?[^"]*" style="[^"]*--h:([\d.]+)/g)].map((m) => [+m[2], !!m[1]]);
  assert.equal(h.length, 3); assert.ok(grows(h.map((x) => x[0]))); assert.deepEqual(h.map((x) => x[1]), [false, false, true]);
});

test("l'any: cada calendari té el seu barem, el de l'agència i el de cada grup", () => {
  const at = (day, k, of) => [...Array(k).keys()].map((i) => ev(of + day + i, "2027-01-" + day, { bandId: of }));
  const small = [...at("10", 1, "g"), ...at("11", 3, "g")], all = [...small, ...at("20", 15, "h")];
  const two = { bands: [band("g", "Els Trons"), band("h", "Banda del Cel")], rights: { g: RIGHTS, h: RIGHTS } };
  const tone = (h) => [...h.matchAll(/--h:([\d.]+)[^>]*>(\d+)</g)].map((m) => [m[2], +m[1]]);
  assert.deepEqual(tone(screen("?vista=any", small, two)), [["10", 0], ["11", 1]]); // dins del grup, tres és el màxim
  const agency = Object.fromEntries(tone(screen("?vista=any", all, { ...two, selectedBandId: "" })));
  assert.deepEqual([agency[10], agency[20]], [0, 1]); assert.ok(agency[11] > 0 && agency[11] < 0.35, "a l'agència, tres és fluix: " + agency[11]);
  // I el de cada any: el que hi hagi en un altre no el canvia.
  assert.deepEqual(tone(screen("?vista=any", [...small, ...at("20", 15, "g").map((c) => ({ ...c, date: "2028-01-20" }))], two)), [["10", 0], ["11", 1]]);
});

test("les fletxes no es mouen: a l'ordinador van davant, i el títol té reservat el que ocupa el més llarg", () => {
  const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");
  assert.match(css, /@media \(min-width: 761px\) \{ \.cal-arrows \{ order: -1; \} \.cal-head h2 \{ flex: none; width: 10\.6em; \} \}/);
  // L'amplada és la de «28 des – 3 gen 2026–2027»: cap altre títol no en pot tenir més lletres.
  const size = (p) => cal.titleOfPlace(p).join(" ").length, most = "28 des – 3 gen 2026–2027".length;
  let p = read("vista=setmana&dia=2026-01-01"); for (let i = 0; i < 520; i++, p = cal.step(p, 1, TODAY)) assert.ok(size(p) <= most, cal.titleOfPlace(p).join(" "));
  p = read("vista=mes&dia=2026-01-01"); for (let i = 0; i < 12; i++, p = cal.step(p, 1, TODAY)) assert.ok(size(p) <= 15);
});

test("canviar de vista no es mou d'on s'és; tocar un dia el tria i, si ja ho era, el deixa", () => {
  const march = read("vista=mes&dia=2027-03-20");
  assert.deepEqual(cal.switchTo(march, "setmana"), { view: "setmana", at: "2027-03-20", day: "2027-03-20" });
  assert.deepEqual(cal.switchTo(march, "any"), { view: "any", at: "2027-03-20", day: "" });
  assert.deepEqual(cal.switchTo(cal.switchTo(march, "any"), "mes"), { view: "mes", at: "2027-03-20", day: "" });
  assert.equal(cal.pick(march, "2027-03-20").day, "");
  assert.deepEqual(cal.pick(march, "2027-04-02"), { view: "mes", at: "2027-04-02", day: "2027-04-02" });
  assert.deepEqual(cal.openMonth("2027-01", TODAY).at, TODAY);
});

test("un dia amb més d'un: per hora, i mana el bolo que es fa", () => {
  const day = [ev("nit", "2027-01-16", { exactTime: "01:00" }), ev("b", "2027-01-16", { exactTime: "22:00", status: "cancel·lat" }), ev("a", "2027-01-16", { kind: "assaig", exactTime: "10:00" })];
  const of = (l, hidden) => cal.byDay(l, hidden).get("2027-01-16") || [];
  assert.deepEqual(of(day).map((c) => c.id), ["a", "b", "nit"]);
  assert.equal(cal.chief(of(day)).id, "nit");
  assert.equal(cal.chief(of(day.slice(1))).id, "a"); // el bolo és cancel·lat
  assert.deepEqual(of(day, ["bolo"]).map((c) => c.id), ["a"]);
  assert.deepEqual(of([ev("x", "2027-01-16", { routeSheet: { dayPending: true } })]), []);
});

test("el mes: tot el que hi ha, o només el del dia triat; els del costat i els de dia per decidir, no", () => {
  const all = [ev("a", "2027-01-16", { festaEntitat: "Festa Major" }), ev("b", "2027-01-20", { kind: "assaig", city: "Salt" }), ev("c", "2027-02-03", { festaEntitat: "Carnaval" }), ev("d", "2027-01-16", { festaEntitat: "Sense dia", routeSheet: { dayPending: true } }), ev("e", "2027-01-20", { festaEntitat: "Caigut", status: "cancel·lat" })];
  const month = screen("?vista=mes", all), day = screen("?vista=mes&dia=2027-01-16", all);
  assert.match(text(list(month)), /\|Gener\|.*Festa Major.*Salt.*Caigut/); assert.doesNotMatch(text(list(month)), /Carnaval|Sense dia/);
  assert.match(text(list(day)), /\|Dissabte 16\|.*Festa Major/); assert.doesNotMatch(text(list(day)), /Salt|Caigut/);
  assert.match(list(month), /cal-ev off[^]*?Caigut/);
  // L'únic que no surt enlloc del calendari és el que no té dia; a la Llista sí que hi és.
  assert.doesNotMatch(month, /Sense dia/); assert.match(screen("", all), /Sense dia/);
  assert.match(text(list(screen("?vista=mes&dia=2027-01-12", all))), /Dimarts 12\|Dia lliure\|/);
  assert.match(text(list(screen("?vista=mes&quan=2027-06", all))), /Juny\|Cap esdeveniment/);
  assert.doesNotMatch(month, /Ben aviat/);
});

test("la setmana i l'any: els set dies amb tot, i quants n'hi ha cada mes sense els cancel·lats", () => {
  const all = [ev("a", "2026-12-31", { festaEntitat: "Cap d'Any" }), ev("b", "2027-01-03", { festaEntitat: "Reis" }), ev("c", "2027-01-09", { status: "cancel·lat" }), ev("d", "2027-01-04", { kind: "assaig" })];
  const week = screen("?vista=setmana", all), year = screen("?vista=any", all);
  assert.equal(week.match(/class="cal-day[ "]/g).length, 7);
  assert.match(text(week), /Cap d'Any.*Reis/);
  assert.equal((week.match(/class="cal-ev[ "]/g) || []).length, 2);
  assert.deepEqual([...year.matchAll(/class="cal-month[^"]*" aria-label="([^"]*)"/g)].map((m) => m[1]).slice(0, 2), ["Gener: 1 bolo, 1 assaig", "Febrer: cap esdeveniment"]);
  // Un número per tipus, amb el seu color i sense cap suma; un tipus amagat no hi surt.
  const heads = (h) => [...h.matchAll(/class="cal-month-head">[^<]*<span>(.*?)<\/span><\/span>/g)].map((m) => [...m[1].matchAll(/<b style="--k:([^;"]+)[^>]*>(\d+)<\/b>/g)].map((x) => [x[2], x[1]]));
  const [jan, feb] = heads(screen("?vista=any", [...all, ev("e", "2027-01-05", { kind: "assaig" }), ev("f", "2027-01-05", { kind: "altre" })]));
  assert.deepEqual(jan.map((x) => x[0]), ["1", "2", "1"]); assert.equal(new Set(jan.map((x) => x[1])).size, 3); assert.deepEqual(feb, []);
});

test("amb tots els grups, cada esdeveniment diu de quin és; dins d'un grup, no", () => {
  const all = [ev("a", "2027-01-16"), ev("b", "2027-01-17", { bandId: "h", bandName: "Banda del Cel" })], more = { selectedBandId: "", bands: [band("g", "Els Trons"), band("h", "Banda del Cel")], rights: { g: RIGHTS, h: RIGHTS } };
  for (const v of ["mes", "setmana&dia=2027-01-16"]) { const h = screen("?vista=" + v, all, more); assert.match(h, /cal-whose[^]*?Els Trons/); assert.match(h, /cal-whose[^]*?Banda del Cel/); }
  assert.doesNotMatch(screen("?vista=mes", all), /cal-whose/);
});

test("dues seccions, i el període a dins; els dies, amb una rodoneta per tipus i «×» si n'hi ha més d'un", () => {
  const all = [ev("a", "2027-01-16", { exactTime: "22:00" }), ev("b", "2027-01-16", { exactTime: "18:00" }), ev("c", "2027-01-16", { kind: "assaig" }), ev("d", "2027-01-16", { status: "cancel·lat" })];
  assert.deepEqual(cal.marks(all).map((m) => [m.off, m.list.map((c) => c.id).join("")]), [[false, "ab"], [false, "c"], [true, "d"]]);
  // Els que en són més d'un, cadascun a la seva línia; els altres, tots junts a sota.
  const mixed = [ev("s", "2027-01-20"), ev("t", "2027-01-20", { kind: "assaig" }), ev("u", "2027-01-20", { kind: "assaig" }), ev("v", "2027-01-20", { kind: "reunio" }), ev("w", "2027-01-20", { status: "cancel·lat" })];
  assert.deepEqual(cal.dotLines(mixed).map((m) => m.list.length), [2, 1, 1, 1]);
  assert.equal((screen("?vista=mes", mixed).split('class="cal-dots"')[1].split("</span></span>")[0].match(/class="many"/g) || []).length, 1);
  const month = screen("?vista=mes", all), list = screen("", all);
  const views = (h) => [...h.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>(?:<svg[^]*?<\/svg>)?(?:<span>)?(Llista|Calendari|Mes|Setmana|Any)</g)].map((m) => m[2] + (m[1] === "true" ? "*" : ""));
  assert.deepEqual([views(month), views(list), views(screen("?vista=any", all))], [["Llista", "Calendari*", "Mes*", "Setmana", "Any"], ["Llista*", "Calendari"], ["Llista", "Calendari*", "Mes", "Setmana", "Any*"]]);
  assert.match(month.split('class="cal-dots"')[1].split("</span></button>")[0], /cal-dot[^]*×2/);
  assert.doesNotMatch(month, /Nou esdeveniment, /);
});

test("el resum: el poble, i a sota el títol; mai l'adreça", () => {
  const c = ev("a", "2027-01-16", { city: "Girona", venue: "Plaça Inventada", address: "Carrer Fals, 1", festaEntitat: "Festa Major" });
  assert.deepEqual(eventLines(c), { town: "Girona", title: "Festa Major" });
  assert.equal(eventLines({ ...c, festaEntitat: "" }).title, "Bolo");
  for (const q of ["?vista=mes&dia=2027-01-16", "?vista=setmana&dia=2027-01-16"]) {
    const h = screen(q, [c]);
    assert.match(h, /<strong>Girona<\/strong><small>Festa Major<\/small>/, q); assert.doesNotMatch(h, /Carrer Fals|Plaça Inventada/, q);
  }
});

test("qui no pot crear res no hi té cap botó de crear", () => {
  const no = { rights: { g: { area: "artist", events: false, admin: false } } };
  for (const q of ["?vista=mes", "?vista=mes&dia=2027-01-12", "?vista=setmana&dia=2027-01-02", "?vista=any"]) {
    assert.doesNotMatch(screen(q, [], no), /Nou esdeveniment/, q);
    assert.match(screen(q, []), /Nou esdeveniment/, q);
  }
});

// ---- Els de fa més d'un any es demanen a part ----
let db;
before(async () => {
  db = await freshDb();
  await db.query("insert into workspaces (id, name) values ('ws', 'Agència de prova'), ('wx', 'Una altra')");
  const people = JSON.stringify([{ name: "Prova res", role: "", instruments: ["Veu"], perms: {} }]);
  for (const [id, ws] of [["g", "ws"], ["h", "ws"], ["x", "wx"]]) await db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ($1, 'Grup ' || $1, $2, $1, $3, '[]')", [id, ws, people]);
  await db.query("insert into profiles (clerk_user_id, role, name, username) values ('res', 'artist', 'Prova res', 'res')");
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', 'res', 'Prova res')");
  await db.query("insert into profiles (clerk_user_id, role, name, username, workspace_id, agency_owner, view_all_groups, assigned_band_ids) values ('tot', 'manager', 'Gestor', 'tot', 'ws', true, true, '[]'), ('un', 'manager', 'Gestor un', 'un', 'ws', false, false, '[\"g\"]')");
  for (const g of ["g", "h", "x"]) for (const [k, back] of [["ara", 10], ["vell", 900]]) await db.query("insert into concerts (id, date, time, venue, city, band_id, band_name, status, kind, workspace_id, amount) values ($1, current_date - $2::int, '21:00', 'Sala', 'Vallprova', $3, 'Grup', 'confirmat', 'assaig', $4, 700)", [g + k, back, g, g === "x" ? "wx" : "ws"]);
  await db.query("update concerts set invited = '[\"Un altre\"]' where id = 'gvell'");
  await db.query("insert into concerts (id, date, time, venue, city, band_id, band_name, status, kind, workspace_id) values ('gvell2', current_date - 901, '21:00', 'Sala', 'Vallprova', 'g', 'Grup', 'confirmat', 'assaig', 'ws')");
});
after(() => db?.close());

test("els de fa més d'un any: els que es veuen a la Llista amb tot l'historial, ni un de més", async () => {
  const get = async (who, cookie = "") => { actAs(who); globalThis.__testCookie = cookie; try { return (await allEventsAction()).map((c) => c.id).sort().join(" "); } catch (e) { return e.message.split(" ")[0]; } };
  assert.equal(await get("tot"), "gara gvell gvell2 hara hvell");
  assert.equal(await get("tot", "h"), "hara hvell");
  assert.equal(await get("un"), "gara gvell gvell2");
  assert.equal(await get("un", "h"), "gara gvell gvell2");
  assert.equal(await get("res"), "gara gvell2"); // a «gvell» no hi està convocat
  assert.equal((await memberEvents(await getProfile())).concerts.map((c) => c.id).sort().join(" "), "gara gvell2");
  assert.equal(await get(null), "redirect");
  globalThis.__testCookie = "";
});
