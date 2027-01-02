// La pantalla d'un esdeveniment: què rep cadascú, qui pot canviar la convocatòria
// i com s'ordenen les fases i els llocs (tot amb gent i bolos inventats).
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { actAs, freshDb, load } from "./support/app.mjs";

const { getEventData } = await load("lib/event-data.ts");
const { comingLine, comingUp, eventHead, eventMoments, eventPlaces, eventTabs, eventTitle, nowAndNext, outOfCallup, placeForPhase, waitingFor } = await load("lib/event-screen.ts");
const { liveGig } = await load("lib/now-playing.ts");
const { default: EventPage } = await load("components/event/EventPage.tsx");
const { default: MemberForm } = await load("components/event/MemberEventForm.tsx");
const { CONCERT_TABS, EVENT_TAB, FORM_PARTS, canEditPart, cancelEventPreview, formPlace, formTabs, getEventPreview, showEventPreview, takeCancelledEvent } = await load("lib/event-preview.ts");
const { forgetLeft, landingOf, leaveEvent, leftFrom, noteEdit, noteFormTab } = await load("lib/event-return.ts");
const { applyCallup } = await load("lib/callup.ts");
const { addHospitalityAction, changeCallupAction, contactsForNewGigAction, deleteConcertAction, saveConcertAction, saveNotesAction, saveRouteSheetAction } = await load("app/(app)/concerts/actions.ts");
const { saveFormationAction, saveGigFormationAction } = await load("app/(app)/grup/formation-actions.ts");
const { formationsFor, gigOf } = await load("lib/formations.ts");

const PERMS = { res: {}, admin: { admin: true }, edita: { events: true }, diners: { finances: true }, fora: { seeAllEvents: true } }, nom = (id) => "Prova " + id;
const SLOTS = [{ id: "s1", instrument: "Veu", x: 0, y: 0 }, { id: "s2", instrument: "Baix", x: 1, y: 0 }];
let db;
before(async () => { db = await freshDb(); await db.query("insert into workspaces (id, name) values ('ws', 'Agència de prova'), ('ws2', 'Una altra')"); });
after(() => db.close());
beforeEach(async () => {
  for (const t of ["share_links", "transactions", "formations", "concerts", "band_members", "bands", "profiles"]) await db.query(`delete from ${t}`);
  const plays = { res: ["Veu"], admin: ["Baix"], edita: ["Veu", "Baix"], diners: ["Baix"], fora: ["Trompeta"] };
  await db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ('g', 'Grup de prova', 'ws', 'codi', $1, $2)",
    [JSON.stringify(Object.keys(PERMS).map((id) => ({ name: nom(id), role: "", instruments: plays[id], perms: PERMS[id] }))), JSON.stringify([{ name: "Tec Prova", role: "Tècnic de so" }])]);
  await db.query("insert into profiles (clerk_user_id, role, name, username, workspace_id, agency_owner) values ('gestor', 'manager', 'Gestor Prova', 'gestor', 'ws', true), ('gestor2', 'manager', 'De fora', 'gestor2', 'ws2', true)");
  for (const id of Object.keys(PERMS)) {
    await db.query("insert into profiles (clerk_user_id, role, name, username) values ($1, 'artist', $2, $1)", [id, nom(id)]);
    await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', $1, $2)", [id, nom(id)]);
  }
  await db.query("insert into formations (id, workspace_id, band_id, name, slots) values ('f', 'ws', 'g', 'Duet', $1), ('f2', 'ws', 'g', 'Sol', $2)", [JSON.stringify(SLOTS), JSON.stringify(SLOTS.slice(0, 1))]);
  await db.query(`insert into concerts (id, date, time, workspace_id, band_id, band_name, venue, city, amount, agency_pct, payouts, status, attendance)
    values ('b', '2031-05-10', '22:00', 'ws', 'g', 'Grup de prova', 'Sala Inventada', 'Girona', 1000, 10, '{"Prova res":77}', 'confirmat', '{"Prova admin":"yes"}')`);
  await db.query("insert into transactions (id, workspace_id, kind, category, amount, tdate, concert_id, paid_by) values ('t', 'ws', 'despesa', 'Lloguer inventat', 100, '2031-05-10', 'b', 'grup')");
});
const row = async (id = "b") => (await db.query("select * from concerts where id=$1", [id])).rows[0];
const getting = async (who, id = "b") => { actAs(who); return getEventData(id, who.startsWith("gestor") ? "manager" : "artist"); };

test("cadascú rep només el que pot veure", async () => {
  const money = [], form = [], edit = [];
  for (const who of [...Object.keys(PERMS), "gestor"]) {
    const d = await getting(who);
    if (d.money) money.push(who);
    if (d.can.form) form.push(who);
    if (d.can.events) edit.push(who);
    if (!["admin", "diners", "gestor"].includes(who)) {
      const all = JSON.stringify(d);
      assert.ok(!all.includes("Lloguer inventat"), `${who} no ha de rebre les despeses`);
      assert.ok(!/"amount":1000/.test(all) && !/"agencyPct"/.test(all), `${who} no ha de rebre el caixet ni la comissió`);
      if (who !== "res") assert.ok(!/\b77\b/.test(all), `${who} no ha de rebre el que cobra un altre`);
    }
  }
  assert.deepEqual([money, form, edit], [["admin", "diners", "gestor"], ["admin", "edita", "gestor"], ["admin", "edita", "gestor"]]);
  const mine = await getting("res");
  assert.equal(mine.mine, 77, "el que cobra, sí");
  assert.equal(mine.me, nom("res"));
});

test("ningú de fora no hi entra, i un esdeveniment que no es veu a la llista tampoc no s'obre", async () => {
  assert.equal(await getting("gestor2"), null);
  assert.equal(await getting("gestor", "no-hi-es"), null);
  await db.query("insert into profiles (clerk_user_id, role, name, username) values ('altri', 'artist', 'Altri', 'altri')");
  assert.equal(await getting("altri"), null);
  await db.query("update concerts set convocatoria_excluded='{\"Prova res\":true}' where id='b'");
  assert.equal(await getting("res"), null, "si no hi està convocat i no veu tots els esdeveniments");
  assert.equal((await getting("fora")).concert.id, "b", "amb «Veure tots els esdeveniments», sí");
});

test("a baix d'«Informació» es pot eliminar: només qui també ho pot fer des de la llista, i mai a la còpia sense cobertura", async () => {
  const { createElement } = await import("react"), { renderToStaticMarkup } = await import("react-dom/server");
  const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime.js"), { default: EventScreen } = await load("components/event/EventScreen.tsx");
  const has = async (who, more = {}, change = (d) => d) => {
    const data = change(await getting(who));
    const h = renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: { refresh() {}, push() {}, prefetch() {} } }, createElement(EventScreen, { data, asked: "informacio", ...more })));
    return /data-help="bolo-eliminar"/.test(h);
  };
  const got = {};
  for (const who of ["gestor", ...Object.keys(PERMS)]) got[who] = await has(who);
  assert.deepEqual(got, { gestor: true, res: false, admin: true, edita: true, diners: false, fora: false });
  assert.equal(await has("gestor", { saved: true }), false);
  // El servidor diu el mateix.
  for (const who of ["res", "diners", "fora", "gestor2"]) { actAs(who); await assert.rejects(() => deleteConcertAction("b"), who); }
});

test("un esdeveniment que no es veu ensenya un avís, no una pàgina d'error", async () => {
  actAs("gestor");
  const page = JSON.stringify(await EventPage({ code: "no-hi-es" }), (k, v) => (typeof v === "function" ? v.name : v));
  assert.ok(page.includes("Missing") && !page.includes("EventScreen"));
});

test("el formulari, a l'àrea de músic, només s'obre a qui edita esdeveniments; els altres tornen a la pantalla", async () => {
  for (const who of Object.keys(PERMS).filter((x) => !["admin", "edita"].includes(x))) { actAs(who); await assert.rejects(MemberForm({ id: "b" }), /redirect \/esdeveniments\/b$/, who); }
  actAs("admin");
  assert.equal((await MemberForm({ id: "b" })).props.concert.amount, 1000);
  actAs("edita");
  const f = (await MemberForm({ id: "b" })).props;
  assert.deepEqual([f.concert.amount, f.concert.payouts, f.perms.admin], [0, {}, false], "sense ser admin, sense els diners");
  await assert.rejects(MemberForm({ id: "no-hi-es" }), /redirect/);
});

test("els enllaços antics i el formulari recarregat porten a la pantalla de l'esdeveniment", async () => {
  const { default: Page } = await load("app/(app)/esdeveniments/[id]/editar/page.tsx"), { moved } = await load("lib/paths.ts");
  await assert.rejects(Page({ params: Promise.resolve({ id: "b" }) }), (e) => e.message === "redirect /esdeveniments/b");
  for (const old of ["/concerts/b", "/artista/concerts/b", "/concerts/b/dia", "/artista/concerts/b/dia"]) assert.equal(moved(old), "/esdeveniments/b", old);
});

test("l'adreça porta a l'esdeveniment pel codi: el nom pot ser qualsevol, i mai no n'obre un altre", async () => {
  const { findId } = await load("lib/find-id.ts"), { codeOf, eventIn } = await load("lib/paths.ts"), { eventPath } = await load("lib/event-screen.ts");
  const long = ["cmu499aa12ab34ef5", "cmu499aa1ffff0001", "cmu499bb2ffff0001"], own = "c1798848131088";
  for (const id of [...long, own]) await db.query("insert into concerts (id, date, time, workspace_id, band_id, band_name, venue, city, festa_entitat) values ($1, '2031-05-10', '22:00', 'ws', 'g', 'Grup de prova', '', 'Vic', 'Festa Major')", [id]);
  const to = (path) => findId("concerts", eventIn(path)), at = eventPath({ id: long[0], city: "Vic", festaEntitat: "Festa Major", date: "2031-05-10" });
  assert.equal(at, "/esdeveniments/festa-major-vic-10-maig-2031-2ab34ef5");
  for (const p of [at, at + "/balanc", "/esdeveniments/un-altre-nom-2ab34ef5", "/concerts/" + long[0], "/esdeveniments/" + long[0], "/artista/concerts/" + long[0] + "/dia"]) assert.equal(await to(p), long[0], p);
  for (const p of ["/esdeveniments/festa-major-vic-" + codeOf(own), "/concerts/" + own]) assert.equal(await to(p), own, p);
  assert.equal(await to("/concerts/b"), "b");
  // Dos amb el mateix final: no s'obre cap dels dos, i no es diu res de cap.
  assert.ok(!long.includes(await to("/esdeveniments/festa-major-vic-ffff0001")));
  actAs("gestor2");
  const page = JSON.stringify(await EventPage({ code: "2ab34ef5" }), (k, v) => (typeof v === "function" ? v.name : v));
  assert.match(page, /Missing/); assert.doesNotMatch(page, /Festa Major|Grup de prova/);
});

test("la finestra provisional sap a quina pestanya va, i si es tanca abans d'hora no s'obre res", () => {
  globalThis.window = { location: { pathname: "/esdeveniments/b" } };
  try {
    showEventPreview("/esdeveniments/b/editar#ruta", { bandId: "g", bandName: "Grup", status: "pendent", date: "2031-05-10", time: "", city: "", venue: "", festaEntitat: "" });
    const e = getEventPreview();
    assert.deepEqual([e.href, e.tab, e.from], ["/esdeveniments/b/editar", "ruta", "/esdeveniments/b"]);
    showEventPreview("/esdeveniments/b/editar#ruta/horaris", { ...e, kind: "bolo" });
    assert.deepEqual([getEventPreview().href, getEventPreview().tab], ["/esdeveniments/b/editar", "ruta"]);
    cancelEventPreview();
    assert.equal(takeCancelledEvent("/esdeveniments/b"), false);
    assert.equal(takeCancelledEvent("/esdeveniments/vic-b/editar"), true, "encara que el nom sigui un altre");
  } finally { delete globalThis.window; }
});

test("cada apartat editable és un que el formulari té de debò, a la seva pestanya", async () => {
  const src = (f) => readFile(new URL(`../src/components/${f}`, import.meta.url), "utf8");
  const form = await src("ConcertDetailView.tsx") + await src("RouteSheetEditor.tsx");
  for (const [at, { title, tab }] of Object.entries(FORM_PARTS)) {
    assert.ok(form.includes(`<FoldTitle>${title}</FoldTitle>`) || form.includes(`title: "${title}"`) || form.includes(`<FoldBar title="${title}"`), `«${title}» no és cap apartat del formulari`);
    assert.deepEqual(formPlace("#" + at), { tab: at.split("/")[0], part: title });
    assert.ok(CONCERT_TABS.some(([k]) => k === at.split("/")[0]), at);
    assert.ok(eventTabs("bolo").includes(tab), `${at}: ${tab}`);
    assert.ok(form.includes(`"${at}"`), `cap peça del formulari no diu que és «${at}»`);
  }
  assert.deepEqual([formPlace("#ruta"), formPlace(""), formPlace("#ruta/res")], [{ tab: "ruta", part: "" }, { tab: "", part: "" }, { tab: "ruta", part: "" }], "sense apartat, tot com sempre");
});

test("què es pot editar, segons el que es pot fer; i quina pestanya correspon a cada una", () => {
  const parts = (can) => Object.keys(FORM_PARTS).filter((at) => !canEditPart({ form: true, riders: true, admin: true, ...can }, at));
  assert.deepEqual([parts({}), parts({ riders: false }), parts({ form: false }).length], [[], ["info/riders"], Object.keys(FORM_PARTS).length]);
  assert.deepEqual(parts({ admin: false }), Object.keys(FORM_PARTS).filter((at) => at.startsWith("facturacio/")), "sense ser admin, res dels diners");
  assert.deepEqual(CONCERT_TABS.map(([k]) => EVENT_TAB[k]), ["informacio", "informacio", "convocatoria", "balanc"]);
  assert.deepEqual([formTabs(false).map(([k]) => k), formTabs(true).length], [["info", "ruta", "assistencia"], CONCERT_TABS.length]);
});

test("la convocatòria la canvia qui edita esdeveniments, i ningú més", async () => {
  const can = [];
  for (const who of [...Object.keys(PERMS), "gestor", "gestor2"]) { actAs(who); try { const r = await changeCallupAction("b", { formation: "f" }); if (!r.error) can.push(who); } catch { /* no pot */ } }
  assert.deepEqual(can, ["admin", "edita", "gestor"]);
  const was = await row();
  actAs("edita");
  assert.deepEqual(was.convocatoria_excluded, { "Prova fora": true }, "qui no hi toca res queda fora");
  assert.deepEqual(await changeCallupAction("b", { places: [{ slot: "s1", was: "", name: nom("res") }] }), {});
  const now = await row();
  assert.deepEqual(now.formation_assignments, { s1: nom("res") });
  const rest = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => !["formation_id", "formation_assignments", "convocatoria_excluded", "invited", "updated_at"].includes(k)));
  assert.deepEqual(rest(now), rest(was), "la resta del bolo, igual");
  // Treure algú buida la seva plaça; i es pot tornar a posar.
  assert.deepEqual(await changeCallupAction("b", { out: nom("res") }), {});
  assert.deepEqual([(await row()).formation_assignments, (await row()).convocatoria_excluded["Prova res"]], [{}, true]);
  assert.deepEqual(await changeCallupAction("b", { back: nom("res") }), {});
  assert.equal((await row()).convocatoria_excluded["Prova res"], undefined);
  for (const bad of [{ formation: "no-hi-es" }, { places: [{ slot: "s9", was: "", name: "X" }] }, { out: "Algú de fora" }, { back: "" }]) assert.ok((await changeCallupAction("b", bad)).error, JSON.stringify(bad));
});

test("dues persones que assignen alhora no es trepitgen", async () => {
  actAs("edita");
  await changeCallupAction("b", { formation: "f" });
  const r = await Promise.all([changeCallupAction("b", { places: [{ slot: "s1", was: "", name: nom("res") }] }), changeCallupAction("b", { places: [{ slot: "s2", was: "", name: nom("diners") }] })]);
  assert.deepEqual(r, [{}, {}]);
  assert.deepEqual((await row()).formation_assignments, { s1: nom("res"), s2: nom("diners") });
  // La mateixa plaça: guanya la primera i a l'altra se li diu.
  const late = await changeCallupAction("b", { places: [{ slot: "s1", was: "", name: nom("edita") }] });
  assert.match(late.error, /Algú altre/);
  assert.equal((await row()).formation_assignments.s1, nom("res"));
});

test("als assajos amb gent triada, tornar-hi algú és convidar-l'hi", async () => {
  await db.query("insert into concerts (id, date, time, workspace_id, band_id, band_name, kind, venue, city, status, invited) values ('a', '2031-05-11', '19:00', 'ws', 'g', 'Grup de prova', 'assaig', 'Local', 'Girona', 'confirmat', '[\"Prova admin\"]')");
  actAs("edita");
  assert.deepEqual(await changeCallupAction("a", { back: nom("res") }), {});
  assert.deepEqual((await row("a")).invited, [nom("admin"), nom("res")]);
  await changeCallupAction("a", { back: nom("res") });
  assert.deepEqual((await row("a")).invited, [nom("admin"), nom("res")], "sense repetir-lo");
  // Si hi és tothom, no s'ha de restringir a ningú.
  await db.query("update concerts set invited='[]', convocatoria_excluded='{\"Prova res\":true}' where id='a'");
  await changeCallupAction("a", { back: nom("res") });
  assert.deepEqual([(await row("a")).invited, (await row("a")).convocatoria_excluded], [[], {}]);
});

const concert = (over = {}) => ({ id: "x", date: "2031-05-10", time: "23:00", bandId: "g", bandName: "Grup", venue: "Plaça Inventada", city: "Vallserena", address: "", attendance: {}, substitutes: {}, routeSheet: {}, ...over });
test("les pestanyes i el títol, segons el tipus", () => {
  assert.deepEqual(["bolo", "assaig", "reunio", "premsa", "altre", undefined].map((k) => eventTabs(k).join(" ")), [
    "informacio ubicacions convocatoria balanc", "informacio ubicacions convocatoria", "informacio ubicacions convocatoria", "informacio ubicacions convocatoria", "informacio ubicacions convocatoria", "informacio ubicacions convocatoria balanc"]);
  assert.equal(eventTitle(concert()).title, "Vallserena");
  assert.equal(eventTitle(concert({ festaEntitat: "Festa major" })).title, "Festa major");
  // A la capçalera, primer la població.
  assert.deepEqual(eventHead(concert({ festaEntitat: "Festa major" })), { town: "Vallserena", title: "Festa major" });
  assert.deepEqual(eventHead(concert()), { town: "Vallserena", title: "Plaça Inventada" });
  assert.deepEqual(eventHead(concert({ city: "", festaEntitat: "Festa major" })), { town: "Festa major", title: "" });
  assert.deepEqual(eventHead(concert({ city: "", venue: "", kind: "assaig" })), { town: "Assaig", title: "" });
});

test("qui no hi està convocat: als bolos per la formació, a la resta pels convidats", () => {
  const band = { members: [{ name: "Ana", role: "", instruments: ["Veu"] }, { name: "Biel", role: "", instruments: ["Baix"] }], crew: [{ name: "Tec", role: "So" }] };
  assert.deepEqual(Object.keys(outOfCallup(concert(), band, [SLOTS[0]])), ["Biel"]);
  assert.deepEqual(Object.keys(outOfCallup(concert({ kind: "assaig", invited: ["ana"] }), band)), ["Biel", "Tec"]);
  assert.deepEqual(Object.keys(outOfCallup(concert({ kind: "assaig", invited: [] }), band)), []);
  assert.deepEqual(applyCallup(band, () => undefined, { formationId: null, assignments: {}, excluded: {} }, { out: "Biel" }).excluded, { Biel: true });
});

test("per confirmar: només els que venen, on hi és i encara no ha respost", () => {
  const band = { members: [{ name: "Ana", role: "", instruments: ["Veu"] }, { name: "Biel", role: "", instruments: ["Baix"] }], crew: [{ name: "Tec", role: "So" }] };
  const far = (id, date, over = {}) => concert({ id, date, ...over }), forms = [{ id: "f", slots: [SLOTS[0]] }];
  const list = [far("lluny", "2101-05-02"), far("a prop", "2101-05-01"), far("fet", "2020-05-01"), far("anul·lat", "2101-05-01", { status: "cancel·lat" }), far("dit", "2101-05-01", { attendance: { Ana: "no", Biel: "yes", Tec: "yes" } }),
    far("formació", "2101-05-03", { formationId: "f" }), far("tret", "2101-05-04", { convocatoriaExcluded: { Ana: true } }), far("assaig", "2101-05-05", { kind: "assaig", invited: ["Biel"] })];
  const ids = (me) => waitingFor(list, band, me, forms).map((c) => c.id).join(", ");
  assert.equal(ids("Ana"), "a prop, lluny, formació");
  assert.equal(ids("Biel"), "a prop, lluny, tret, assaig");
  assert.equal(ids("Tec"), "a prop, lluny, formació, tret");
  assert.equal(ids(""), "");
});

test("el que passa després de mitjanit va al final del dia", () => {
  const c = concert({ exactTime: "23:30", routeSheet: { schedule: [{ phase: "Prova de so", start: "19:00" }, { phase: "Actuació", start: "23:30" }, { phase: "Final", start: "01:30" }, { phase: "Arribada", start: "17:00" }] } });
  const list = eventMoments(c), names = list.map((m) => m.name);
  assert.deepEqual(names.filter((n) => ["Arribada", "Prova de so", "Actuació", "Final"].includes(n)), ["Arribada", "Prova de so", "Actuació", "Final"]);
  const at = (d) => { const r = nowAndNext(liveGig(c, null, ""), new Date(d).getTime()); return [list[r.cur]?.name, list[r.next]?.name, r.live]; };
  assert.deepEqual(at("2031-05-10T19:20:00"), ["Prova de so", "Actuació", true]);
  assert.equal(at("2031-05-11T00:30:00")[0], "Actuació");
  assert.deepEqual(at("2031-05-09T19:20:00"), [undefined, undefined, false], "el dia abans, res");
  assert.equal(placeForPhase("Prova de so", eventPlaces(c, "google")).name, "Plaça Inventada");
});

test("el motiu de qui té el dia marcat com a no disponible", async () => {
  const { unavailText } = await load("lib/format.ts");
  assert.deepEqual(["Viatge", " Casament a Olot", "MRI", "", "A fora"].map(unavailText), [
    "Marcat com a no disponible: viatge", "Marcat com a no disponible: casament a Olot", "Marcat com a no disponible: MRI", "Marcat com a no disponible", "Marcat com a no disponible: a fora"]);
});

test("a dalt, la fase que s'està fent i quant li queda; entre dues, la que ve", () => {
  const day = (end = "") => liveGig(concert({ exactTime: "23:30", routeSheet: { schedule: [{ phase: "Prova de so", start: "19:00", end: "20:00" }, { phase: "Concert", start: "23:30" }, { phase: "DJ Prova", start: "01:30", end }] } }), null, "");
  const say = (d, list = day("02:00")) => { const c = comingUp(list, new Date(d).getTime()); return c && [c.phase.name, c.on, comingLine(c)]; };
  assert.deepEqual(say("2031-05-10T18:30:00"), ["Prova de so", false, "Falten 30 min per començar"], "abans de començar, la primera");
  assert.deepEqual(say("2031-05-10T19:15:00"), ["Prova de so", true, "Queden 45 min per acabar"]);
  assert.deepEqual(say("2031-05-10T21:00:00"), ["Concert", false, "Falten 2 h 30 min per començar"], "entre dues fases, la que ve");
  assert.deepEqual(say("2031-05-11T00:44:00"), ["Concert", true, "D'aquí a 46 min, DJ Prova"], "no se sap quan s'acaba, però sí què ve després");
  assert.deepEqual(say("2031-05-11T01:45:00"), ["DJ Prova", true, "Queden 15 min per acabar"]);
  assert.equal(say("2031-05-11T02:10:00"), null, "ja s'ha acabat");
  assert.deepEqual(say("2031-05-11T01:45:00", day()), ["DJ Prova", true, "Fa 15 min que ha començat"], "si no se sap quan s'acaba, no s'inventa");
  assert.equal(say("2031-05-09T12:00:00"), null);
});

test("des d'un bolo, una formació es canvia sencera o només per a aquell bolo, i ningú no perd la plaça", async () => {
  await db.query("insert into concerts (id, date, time, workspace_id, band_id, band_name, venue, city, status, formation_id, formation_assignments) values ('b2', '2031-05-12', '22:00', 'ws', 'g', 'Grup de prova', 'Sala', 'Girona', 'confirmat', 'f', '{\"s1\":\"Prova res\"}')");
  await db.query("update concerts set formation_id='f', formation_assignments='{\"s1\":\"Prova res\",\"s2\":\"Prova diners\"}' where id='b'");
  const list = async () => (await db.query("select id, name, preferred, slots from formations where band_id='g' order by created_at, id")).rows;
  const more = { id: "f", name: "Duet", preferred: true, slots: [SLOTS[0], { id: "s3", instrument: "Trompeta", x: 2, y: 0 }] }, before = await list();
  // Qui no pot editar esdeveniments o l'equip, no.
  for (const who of ["res", "edita", "diners", "gestor2"]) { actAs(who); for (const only of [true, false]) await assert.rejects(() => saveGigFormationAction("b", more, only), who); }
  assert.deepEqual(await list(), before);

  actAs("admin");
  const own = await saveGigFormationAction("b", more, true);
  assert.equal(gigOf(own.id), "b");
  assert.deepEqual((await list()).filter((f) => f.id !== own.id), before, "les del grup, com estaven");
  assert.equal((await list()).find((f) => f.id === own.id).preferred, false);
  assert.deepEqual([(await row()).formation_id, (await row()).formation_assignments], [own.id, { s1: "Prova res" }], "la plaça que ja no hi és es buida; l'altra, no");
  assert.ok(!(await row()).convocatoria_excluded["Prova fora"], "qui ara hi té una plaça lliure hi torna a ser");
  assert.deepEqual([(await row("b2")).formation_id, (await row("b2")).formation_assignments], ["f", { s1: "Prova res" }], "l'altre bolo, igual");
  // Tornar-la a canviar no en fa cap més. Només surt al seu bolo.
  assert.equal((await saveGigFormationAction("b", { ...more, id: own.id, name: "Trio" }, true)).id, own.id);
  const seen = await list();
  assert.deepEqual([formationsFor(seen).map((f) => f.id).sort(), formationsFor(seen, "b2").length, formationsFor(seen, "b").length, seen.length], [["f", "f2"], 2, 3, 3]);
  assert.deepEqual([(await getting("admin")).formations.length, (await getting("admin", "b2")).formations.length], [3, 2]);

  // Sencera: canvia per a tothom. I una de nova queda triada.
  actAs("admin");
  assert.equal((await saveGigFormationAction("b2", { ...more, slots: [...SLOTS, more.slots[1]] }, false)).id, "f");
  assert.deepEqual([(await list()).find((f) => f.id === "f").slots.length, (await row("b2")).formation_assignments], [3, { s1: "Prova res" }]);
  const fresh = await saveGigFormationAction("b2", { id: null, name: "Nova", preferred: false, slots: [{ id: "n1", instrument: "Veu", x: 0, y: 0 }] }, false);
  assert.deepEqual([gigOf(fresh.id), (await row("b2")).formation_id, (await row("b2")).formation_assignments], ["", fresh.id, {}]);
  // Ni per a un esdeveniment d'un altre grup, ni en queda cap quan s'elimina el bolo.
  await assert.rejects(() => saveFormationAction({ ...more, bandId: "g", gig: "no-hi-es" }));
  await deleteConcertAction("b");
  assert.deepEqual((await list()).map((f) => gigOf(f.id)).filter(Boolean), []);
});

test("un bolo nou es crea amb el seu contacte principal, i els desats només els rep qui en pot crear", async () => {
  await db.query("delete from contacts");
  await db.query("insert into contacts (id, name, kinds, phone, iban, notes, workspace_id) values ('k', 'Marta Inventada', '[]', '600000001', 'ES00', 'Privat', 'ws'), ('k2', 'Un Altre', '[]', '600000002', '', '', 'ws2')");
  for (const who of ["res", "edita", "diners", "fora", "gestor2"]) { actAs(who); await assert.rejects(() => contactsForNewGigAction("g"), who); }
  for (const who of ["admin", "gestor"]) {
    actAs(who);
    const list = await contactsForNewGigAction("g");
    assert.deepEqual(list.map((c) => [c.name, c.phone, c.iban, c.notes]), [["Marta Inventada", "600000001", "", ""]], who);
  }
  const contact = { name: "Joan Inventat", phone: "600000003", email: "joan@prova.test", company: "Ajuntament inventat" };
  const made = await saveConcertAction({ id: null, bandId: "g", bandName: "Grup de prova", date: "2031-07-01", time: "", venue: "", city: "", festaEntitat: "Festa inventada", amount: 500, status: "pendent", skipDefaults: true, contact });
  assert.deepEqual((await row(made.id)).contact, contact);
  assert.equal((await getting("gestor", made.id)).concert.contact.name, "Joan Inventat");
  assert.equal((await db.query("select count(*)::int as n from contacts where name='Joan Inventat' and workspace_id='ws'")).rows[0].n, 1);
});

test("un restaurant o l'allotjament s'afegeixen des de la pantalla, sobre el que hi ha desat", async () => {
  const stay = { label: "Allotjament", value: "", included: false, stay: true };
  await db.query("update concerts set route_sheet=$1 where id='b'", [JSON.stringify({ lloc: [], contacts: [{ name: "Ona", role: "", phone: "", company: "" }], tecnic: [], schedule: [{ phase: "Concert", start: "", end: "" }], hospitalitat: [{ label: "Dietes", value: "12 menús", included: true, meals: [{ id: "a", value: "Can Prova", meal: "dinar" }] }, stay] })]);
  for (const who of ["res", "diners", "fora", "gestor2"]) { actAs(who); await assert.rejects(() => addHospitalityAction("b", { hotel: { value: "Hostal" } }), who); }
  actAs("edita");
  const care = async () => (await row()).route_sheet.hospitalitat, meal = (value, m, id) => ({ meal: { id, value, meal: m, arrangedBy: "grup" }, time: "20:30" });
  assert.deepEqual(await addHospitalityAction("b", meal("La Fonda", "sopar", "n")), {});
  const [food] = await care();
  assert.deepEqual([food.value, food.meals.map((m) => m.value)], ["12 menús", ["Can Prova", "La Fonda"]]);
  assert.ok((await row()).route_sheet.schedule.some((p) => /sopar/i.test(p.phase) && p.start === "20:30"));
  assert.equal((await row()).route_sheet.contacts[0].name, "Ona");
  // Sense tocar l'hora: mana la dels horaris, encara que algú l'hagi canviat mentrestant; i si l'àpat no hi era, hi surt sense hora.
  await db.query("update concerts set route_sheet=jsonb_set(route_sheet, '{schedule}', $1) where id='b'", [JSON.stringify([{ phase: "Sopar músics", start: "21:15", end: "" }, { phase: "Concert", start: "", end: "" }])]);
  await db.query("update concerts set route_sheet=jsonb_set(route_sheet, '{hospitalitat,0,meals}', '[]') where id='b'");
  const times = async () => (await row()).route_sheet.schedule.map((p) => [p.phase, p.start].join(" ").trim());
  assert.deepEqual(await addHospitalityAction("b", { meal: { id: "n", value: "La Fonda", meal: "sopar" } }), {});
  assert.deepEqual(await times(), ["Sopar músics 21:15", "Concert"]);
  assert.deepEqual(await addHospitalityAction("b", { meal: { id: "a", value: "Can Prova", meal: "dinar" } }), {});
  assert.deepEqual(await times(), ["Dinar", "Sopar músics 21:15", "Concert"]);
  assert.match((await addHospitalityAction("b", meal("Un altre", "sopar", "z"))).error, /sopar/);
  assert.match((await addHospitalityAction("b", meal("  ", "esmorzar", "z"))).error, /Falta/);
  assert.deepEqual(await addHospitalityAction("b", { hotel: { value: "Hostal Inventat", checkIn: "18:00", dolent: 1 } }), {});
  const hotel = (await care()).find((h) => h.label === "Allotjament");
  assert.deepEqual([hotel.value, hotel.checkIn, hotel.included, hotel.dolent], ["Hostal Inventat", "18:00", true, undefined]);
  assert.match((await addHospitalityAction("b", { hotel: { value: "Un altre hotel" } })).error, /Ja hi ha un allotjament/);
  assert.equal((await care()).find((h) => h.label === "Allotjament").value, "Hostal Inventat");
});

test("en tornar del formulari, on es veu l'última cosa que s'hi ha tocat", () => {
  const tabs = eventTabs("bolo"), was = () => ({ id: "b", tab: "ubicacions", y: 320 });
  leaveEvent(was());
  assert.deepEqual(landingOf(leftFrom("b"), tabs), { tab: "ubicacions", part: "", place: "", y: 320 }, "sense tocar res, exactament on era");
  noteFormTab("b", "assistencia");
  assert.deepEqual([landingOf(leftFrom("b"), tabs).tab, landingOf(leftFrom("b"), tabs).y], ["convocatoria", 0], "si s'ha canviat de pestanya, l'equivalent");
  const at = (part, place, list = tabs) => { noteEdit("b", part, place); const l = landingOf(leftFrom("b"), list); return [l.tab, l.part, l.place].join(" ").trim(); };
  assert.deepEqual([at("info/dades"), at("info/lloc", "actuacio"), at("ruta/lloc", "parking"), at("ruta/hospitalitat"), at("info/anunci"), at("assistencia/crew"), at("facturacio/despeses")],
    ["informacio info/dades", "ubicacions info/lloc actuacio", "ubicacions ruta/lloc parking", "informacio ruta/hospitalitat", "informacio info/anunci", "convocatoria assistencia/crew", "balanc facturacio/despeses"]);
  assert.equal(at("facturacio/caixet", "", eventTabs("assaig")), "informacio info/dades", "si el tipus no té la pestanya, a dalt d'Informació");
  noteEdit("un-altre", "ruta/horaris");
  assert.equal(leftFrom("un-altre"), null);
  forgetLeft(leftFrom("b"));
  assert.equal(leftFrom("b"), null);
});

test("els detalls escrits a la pantalla: només el text, a sobre del que hi ha desat, i només qui pot", async () => {
  await db.query("update concerts set route_sheet=$1 where id='b'", [JSON.stringify({ schedule: [{ phase: "Concert", start: "22:00", end: "" }], llocNotes: "Abans", venuePoint: { lat: 1, lon: 2, address: "x" } })]);
  const can = [];
  for (const who of [...Object.keys(PERMS), "gestor", "gestor2"]) {
    await db.query("update concerts set route_sheet=jsonb_set(route_sheet, '{llocNotes}', '\"Abans\"') where id='b'");
    actAs(who);
    try { if (!(await saveNotesAction("b", "De " + who, "Abans")).error) can.push(who); } catch { /* no pot */ }
  }
  assert.deepEqual(can, ["admin", "edita", "gestor"]);
  actAs("edita");
  // Mentre s'escrivia, algú altre ha canviat els horaris: es queden.
  await db.query("update concerts set route_sheet=jsonb_set(jsonb_set(route_sheet, '{llocNotes}', '\"Abans\"'), '{schedule,0,start}', '\"23:30\"') where id='b'");
  assert.deepEqual(await saveNotesAction("b", "  Text nou\nen dues línies ", "Abans"), {});
  const rs = (await row()).route_sheet;
  assert.deepEqual([rs.llocNotes, rs.schedule[0].start, rs.venuePoint.lat], ["Text nou\nen dues línies", "23:30", 1]);
  // I si ha canviat el mateix text, s'avisa i no es trepitja.
  const clash = await saveNotesAction("b", "El meu", "Abans");
  assert.match(clash.error, /Algú ha canviat/);
  assert.equal(clash.now, "Text nou\nen dues línies");
  assert.equal((await row()).route_sheet.llocNotes, "Text nou\nen dues línies");
  assert.deepEqual(await saveNotesAction("b", "El meu", clash.now), {});
  assert.deepEqual(await saveNotesAction("b", "", "El meu"), {});
  assert.equal((await row()).route_sheet.llocNotes, "");
  // Un esdeveniment sense full de ruta.
  await db.query("update concerts set route_sheet=null where id='b'");
  assert.deepEqual(await saveNotesAction("b", "Primer text", ""), {});
  assert.equal((await row()).route_sheet.llocNotes, "Primer text");
});

test("un bolo creat sense triar el dia: no és «avui» fins que algú en posa un", async () => {
  actAs("admin");
  const base = { bandId: "g", bandName: "Grup de prova", time: "", venue: "", city: "", festaEntitat: "", status: "pendent" };
  const made = await saveConcertAction({ ...base, id: null, date: "2031-05-10", skipDefaults: true, dayPending: true }), id = made.id;
  const pending = async () => (await row(id)).route_sheet?.dayPending === true;
  assert.equal(await pending(), true);
  assert.equal(made.routeSheet.dayPending, true);
  assert.equal(liveGig(concert({ exactTime: "23:00", routeSheet: { dayPending: true } }), null, ""), null, "no surt com a en curs");
  assert.ok(liveGig(concert({ exactTime: "23:00" }), null, ""));
  const save = (more) => saveConcertAction({ ...base, id, date: "2031-05-10", ...more });
  await save({ festaEntitat: "Festa inventada" });
  await saveRouteSheetAction(id, { schedule: [], lloc: [], contacts: [], tecnic: [], hospitalitat: [], llocNotes: "Hola" });
  assert.equal(await pending(), true, "desar altres coses no hi posa el dia");
  assert.equal((await row(id)).route_sheet.llocNotes, "Hola");
  await save({ dayChosen: true });
  assert.deepEqual([await pending(), (await row(id)).route_sheet.llocNotes], [false, "Hola"], "el mateix dia, però ara triat");
  await db.query("update concerts set route_sheet='{\"dayPending\":true}' where id=$1", [id]);
  await save({ date: "2031-06-01" });
  assert.equal(await pending(), false, "canviat des d'un altre lloc");
  const chosen = await saveConcertAction({ ...base, id: null, date: "2031-05-10", skipDefaults: true });
  assert.ok(!(await row(chosen.id)).route_sheet?.dayPending, "amb el dia triat al calendari, no");
});

test("una reunió també porta els seus trajectes, i el contacte principal només el rep qui el pot veure", async () => {
  await db.query("update concerts set kind='reunio', contact='{\"name\":\"Promotora Prova\",\"phone\":\"600\",\"email\":\"\",\"company\":\"\"}' where id='b'");
  assert.ok((await getting("edita")).trips, "hi ha on programar el viatge");
  const see = [];
  for (const who of [...Object.keys(PERMS), "gestor"]) if (JSON.stringify(await getting(who)).includes("Promotora Prova")) see.push(who);
  assert.deepEqual(see, ["admin", "edita", "gestor"]);
});

test("les pestanyes: una sola ratlla, al lloc de l'oberta, i cap més pestanya posada fins que es llisca", async () => {
  const { createElement } = await import("react"), { renderToStaticMarkup } = await import("react-dom/server");
  const { EventTabs } = await load("components/event/EventTop.tsx");
  const tabs = eventTabs("bolo"), html = renderToStaticMarkup(createElement(EventTabs, { tabs, current: tabs[2] }));
  assert.equal(html.match(/es-tabline/g).length, 1);
  assert.match(html, /--at:2;--n:4/);
  assert.deepEqual([...html.matchAll(/--a:(\d)/g)].map((m) => m[1]), ["0", "0", "1", "0"]);
  assert.match(html, /aria-selected="true"[^>]*esdeveniment-convocatoria|esdeveniment-convocatoria[^>]*aria-selected="true"/);
  const panes = await readFile(new URL("../src/components/event/usePanes.ts", import.meta.url), "utf8"), places = await readFile(new URL("../src/components/event/EventPlaces.tsx", import.meta.url), "utf8");
  assert.match(panes, /\[beside, setBeside\] = useState<EventTab\[\]>\(\[\]\)/);
  assert.match(places, /if \(saved \|\| !seen\) return;/, "el mapa no es demana si la pestanya només es veu de passada");
});
