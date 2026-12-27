// La pantalla d'un esdeveniment: què rep cadascú, qui pot canviar la convocatòria
// i com s'ordenen les fases i els llocs (tot amb gent i bolos inventats).
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { actAs, freshDb, load } from "./support/app.mjs";

const { getEventData } = await load("lib/event-data.ts");
const { eventMoments, eventPlaces, eventTabs, eventTitle, nowAndNext, outOfCallup, placeForPhase } = await load("lib/event-screen.ts");
const { default: EventPage } = await load("components/event/EventPage.tsx");
const { default: ArtistForm } = await load("app/(artist)/artista/concerts/[id]/ArtistConcertDetailContent.tsx");
const { CONCERT_TABS, FORM_PARTS, canEditPart, cancelEventPreview, formPlace, formTabs, getEventPreview, showEventPreview, takeCancelledEvent } = await load("lib/event-preview.ts");
const { applyCallup } = await load("lib/callup.ts");
const { changeCallupAction } = await load("app/(app)/concerts/actions.ts");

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
const getting = async (who, id = "b") => { actAs(who); return getEventData(id, who.startsWith("gestor") ? "" : "/artista"); };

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

test("un esdeveniment que no es veu ensenya un avís, no una pàgina d'error", async () => {
  actAs("gestor");
  const page = JSON.stringify(await EventPage({ id: "no-hi-es", base: "" }), (k, v) => (typeof v === "function" ? v.name : v));
  assert.ok(page.includes("Missing") && !page.includes("EventScreen"));
});

test("el formulari, a l'àrea de músic, només s'obre a qui edita esdeveniments; els altres tornen a la pantalla", async () => {
  for (const who of Object.keys(PERMS).filter((x) => !["admin", "edita"].includes(x))) { actAs(who); await assert.rejects(ArtistForm({ id: "b" }), /redirect \/artista\/concerts\/b$/, who); }
  actAs("admin");
  assert.equal((await ArtistForm({ id: "b" })).props.concert.amount, 1000);
  actAs("edita");
  const f = (await ArtistForm({ id: "b" })).props;
  assert.deepEqual([f.concert.amount, f.concert.payouts, f.perms.admin], [0, {}, false], "sense ser admin, sense els diners");
  await assert.rejects(ArtistForm({ id: "no-hi-es" }), /redirect/);
});

test("els enllaços antics i el formulari recarregat porten a la pantalla de l'esdeveniment", async () => {
  const params = Promise.resolve({ id: "b" });
  for (const last of ["dia", "editar"]) for (const [file, to] of [["app/(app)/concerts", "/concerts/b"], ["app/(artist)/artista/concerts", "/artista/concerts/b"]]) {
    const { default: Page } = await load(`${file}/[id]/${last}/page.tsx`);
    await assert.rejects(Page({ params }), (e) => e.message === "redirect " + to, `${file} ${last}`);
  }
});

test("la finestra provisional sap a quina pestanya va, i si es tanca abans d'hora no s'obre res", () => {
  globalThis.window = { location: { pathname: "/concerts/b" } };
  try {
    showEventPreview("/concerts/b/editar#ruta", { bandId: "g", bandName: "Grup", status: "pendent", date: "2031-05-10", time: "", city: "", venue: "", festaEntitat: "" });
    const e = getEventPreview();
    assert.deepEqual([e.href, e.tab, e.from], ["/concerts/b/editar", "ruta", "/concerts/b"]);
    showEventPreview("/concerts/b/editar#assistencia/crew", { ...e, kind: "bolo" });
    assert.deepEqual([getEventPreview().href, getEventPreview().tab], ["/concerts/b/editar", "assistencia"]);
    cancelEventPreview();
    assert.equal(takeCancelledEvent("/concerts/b"), false);
    assert.equal(takeCancelledEvent("/concerts/b/editar"), true);
  } finally { delete globalThis.window; }
});

test("cada llapis porta a un apartat que el formulari té de debò, a la seva pestanya", async () => {
  const src = (f) => readFile(new URL(`../src/components/${f}`, import.meta.url), "utf8");
  const form = await src("ConcertDetailView.tsx") + await src("RouteSheetEditor.tsx");
  for (const [at, title] of Object.entries(FORM_PARTS)) {
    assert.ok(form.includes(`<FoldTitle>${title}</FoldTitle>`) || form.includes(`title: "${title}"`) || form.includes(`<FoldBar title="${title}"`), `«${title}» no és cap apartat del formulari`);
    assert.deepEqual(formPlace("#" + at), { tab: at.split("/")[0], part: title });
    assert.ok(CONCERT_TABS.some(([k]) => k === at.split("/")[0]), at);
  }
  assert.deepEqual([formPlace("#ruta"), formPlace(""), formPlace("#ruta/res")], [{ tab: "ruta", part: "" }, { tab: "", part: "" }, { tab: "ruta", part: "" }], "sense apartat, tot com sempre");
});

test("sense ser admin, ni llapis ni pestanya dels diners; i els riders, amb el seu permís", () => {
  const parts = (can) => Object.keys(FORM_PARTS).filter((at) => !canEditPart({ form: true, admin: false, riders: true, ...can }, at));
  assert.deepEqual(parts({}), ["facturacio/despeses", "facturacio/repartiment"]);
  assert.deepEqual(parts({ riders: false }), ["info/riders", "facturacio/despeses", "facturacio/repartiment"]);
  assert.deepEqual([parts({ admin: true }), parts({ form: false }).length], [[], Object.keys(FORM_PARTS).length]);
  assert.deepEqual([formTabs(false).map(([k]) => k), formTabs(true).length], [["info", "ruta", "assistencia", "viatges"], CONCERT_TABS.length]);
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
    "informacio ubicacions convocatoria balanc", "informacio ubicacions convocatoria", "informacio convocatoria", "informacio ubicacions convocatoria", "informacio ubicacions convocatoria", "informacio ubicacions convocatoria balanc"]);
  assert.equal(eventTitle(concert()).title, "Vallserena");
  assert.equal(eventTitle(concert({ festaEntitat: "Festa major" })).title, "Festa major");
});

test("qui no hi està convocat: als bolos per la formació, a la resta pels convidats", () => {
  const band = { members: [{ name: "Ana", role: "", instruments: ["Veu"] }, { name: "Biel", role: "", instruments: ["Baix"] }], crew: [{ name: "Tec", role: "So" }] };
  assert.deepEqual(Object.keys(outOfCallup(concert(), band, [SLOTS[0]])), ["Biel"]);
  assert.deepEqual(Object.keys(outOfCallup(concert({ kind: "assaig", invited: ["ana"] }), band)), ["Biel", "Tec"]);
  assert.deepEqual(Object.keys(outOfCallup(concert({ kind: "assaig", invited: [] }), band)), []);
  assert.deepEqual(applyCallup(band, () => undefined, { formationId: null, assignments: {}, excluded: {} }, { out: "Biel" }).excluded, { Biel: true });
});

test("el que passa després de mitjanit va al final del dia", () => {
  const c = concert({ exactTime: "23:30", routeSheet: { schedule: [{ phase: "Prova de so", start: "19:00" }, { phase: "Actuació", start: "23:30" }, { phase: "Final", start: "01:30" }, { phase: "Arribada", start: "17:00" }] } });
  const list = eventMoments(c), names = list.map((m) => m.name);
  assert.deepEqual(names.filter((n) => ["Arribada", "Prova de so", "Actuació", "Final"].includes(n)), ["Arribada", "Prova de so", "Actuació", "Final"]);
  const at = (d) => { const r = nowAndNext(list, c.date, new Date(d).getTime()); return [list[r.cur]?.name, list[r.next]?.name, r.live]; };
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
