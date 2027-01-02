// «Proposar cotxe» i «M'hi apunto»: qui ho pot fer, què toca i què no, i què en
// veuen els altres (tot amb gent, llocs i bolos inventats).
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { actAs, freshDb, load } from "./support/app.mjs";

const { confirmCarAction, joinCarAction, leaveCarAction, removeCarAction, saveCarAction } = await load("app/(app)/rutes/car-actions.ts");
const { saveTripAction } = await load("app/(app)/rutes/actions.ts");
const { getEventData } = await load("lib/event-data.ts");
const { getBandTrips } = await load("lib/trips-data.ts");
const { requireConcertAccess } = await load("lib/band-access.ts");
const { mergeRiders } = await load("lib/cars.ts"), { of } = await load("lib/text.ts");

const PERMS = { ana: {}, biel: {}, cel: {}, dani: {}, edita: { events: true }, fora: { seeAllEvents: true } }, nom = (id) => "Prova " + id[0].toUpperCase() + id.slice(1);
const [ANA, BIEL, CEL, DANI, EDITA] = ["ana", "biel", "cel", "dani", "edita"].map(nom);
const CASA = { name: "Casa de prova", address: "Carrer Amagat, 7, Vilaprova", city: "", lat: 42.1, lon: 2.5 }, LOCAL = { name: "Local", address: "Carrer Major, 1, Riuprova", city: "", lat: 42.0, lon: 2.6 };
let db;
before(async () => { db = await freshDb(); await db.query("insert into workspaces (id, name) values ('ws', 'Agència de prova')"); });
after(() => db.close());
beforeEach(async () => {
  for (const t of ["trips", "concerts", "band_members", "bands", "profiles"]) await db.query(`delete from ${t}`);
  await db.query("insert into bands (id, name, workspace_id, join_code, members, crew) values ('g', 'Grup de prova', 'ws', 'codi', $1, '[]')",
    [JSON.stringify(Object.keys(PERMS).map((id) => ({ name: nom(id), role: "", instruments: ["Veu"], perms: PERMS[id] })))]);
  await db.query("insert into profiles (clerk_user_id, role, name, username, workspace_id, agency_owner) values ('gestor', 'manager', 'Gestor Prova', 'gestor', 'ws', true)");
  for (const id of Object.keys(PERMS)) {
    await db.query("insert into profiles (clerk_user_id, role, name, username) values ($1, 'artist', $2, $1)", [id, nom(id)]);
    await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', $1, $2)", [id, nom(id)]);
  }
  await db.query(`insert into concerts (id, date, time, workspace_id, band_id, band_name, venue, city, amount, status, attendance, convocatoria_excluded)
    values ('b', '2031-05-10', '22:00', 'ws', 'g', 'Grup de prova', 'Sala Inventada', 'Girona', 1000, 'confirmat', '{}', '{"Prova Fora":true}'), ('vell', '2021-05-10', '22:00', 'ws', 'g', 'Grup de prova', 'Sala Vella', 'Girona', 1000, 'confirmat', '{}', '{}')`);
});

// El que envia la finestra: un vehicle per sentit, amb tot el que hi porta i qui hi va.
let n = 0;
const INPUT = { place: CASA, time: "17:00", seats: 5, people: [] };
const item = (d, leg = "anada", id = "cotxe" + ++n) => ({
  leg, riders: [...(d.external ? [] : [d.driver]), ...d.people], ...(d.was ? { was: d.was } : {}),
  car: { id, mode: "cotxe", name: "", driver: d.driver, departDate: d.date || (leg === "anada" ? "2031-05-10" : "2031-05-11"), departTime: d.time, arriveTime: "", seats: d.seats, seating: [], km: null, minutes: null, kmSource: "", kmKey: "", tickets: [], notes: "", [leg === "anada" ? "from" : "to"]: d.place, ...d.extra },
});
const as = (who, action, ...args) => { actAs(who); return action("b", ...args); };
const propose = (who, more = {}) => {
  const d = { ...INPUT, driver: nom(who), ...more };
  return as(who, saveCarAction, [item(d, d.leg), ...(d.back ? [item({ ...d, time: d.back, people: d.backPeople || d.people }, "tornada")] : [])]);
};
const edit = (who, x, d) => as(who, saveCarAction, [item({ ...INPUT, driver: ANA, was: [ANA], ...d }, "anada", x.id)]);
const trips = async () => (await db.query("select * from trips order by (to_concert_id is null), id")).rows;
const cars = async () => (await trips()).flatMap((t) => t.transports.map((x) => ({ ...x, t: t.id, back: !!t.from_concert_id, riders: Object.keys(t.assignments).filter((n) => t.assignments[n] === x.id).sort() })));
const ok = (r) => assert.deepEqual(r, {});
const no = (r, why) => assert.match(r.error || "", why);
// Un viatge fet amb l'editor de sempre.
const van = (id, o = {}) => db.query(
  `insert into trips (id, workspace_id, band_id, date, from_concert_id, to_concert_id, from_place, to_place, arrive_date, arrive_time, transports, assignments, published, notes)
   values ($1, 'ws', 'g', '2031-05-10', $2, $3, $4, '{}', '2031-05-10', '', $5, $6, $7, $8)`,
  [id, o.back ? "b" : null, o.back ? null : "b", JSON.stringify(LOCAL), JSON.stringify([{ id: id + "-v", mode: "furgoneta", name: "Furgoneta", driver: o.driver || "", seats: o.seats || 9, departDate: "2031-05-10", departTime: "16:00", from: LOCAL }]),
    JSON.stringify(Object.fromEntries((o.people || []).map((n) => [n, id + "-v"]))), o.published !== false, o.notes || ""]);

test("proposar un cotxe crea un viatge publicat, amb qui condueix i els passatgers", async () => {
  ok(await propose("ana", { people: [BIEL] }));
  const [t] = await trips(), [x] = await cars();
  assert.equal(t.published, true);
  assert.deepEqual([x.proposedBy, x.confirmed, x.driver, x.seats, x.departTime, x.from.address, x.riders], [ANA, undefined, ANA, 5, "17:00", CASA.address, [ANA, BIEL]]);
  assert.deepEqual([t.date.toISOString().slice(0, 10), t.depart_time, t.to_concert_id, t.from_concert_id], ["2031-05-10", "17:00", "b", null]);
  actAs("cel");
  const seen = await getEventData("b", "artist");
  assert.equal(seen.trips.trips.length, 1, "tothom qui hi està convocat el veu de seguida");
});

test("l'anada i la tornada: dos cotxes lligats, la tornada de matinada és l'endemà, i qui ja té lloc no es mou", async () => {
  await van("tornada", { back: true, people: [BIEL] });
  ok(await propose("ana", { people: [BIEL, CEL], back: "01:30", backPeople: [CEL] }));
  no(await as("dani", saveCarAction, [item({ ...INPUT, driver: DANI, people: [BIEL] }, "tornada")]), /Prova Biel ja té transport per a la tornada/);
  const [go, back] = (await cars()).filter((x) => x.proposedBy);
  assert.deepEqual([go.riders, back.riders], [[ANA, BIEL, CEL], [ANA, CEL]], "en Biel ja tornava amb la furgoneta");
  assert.deepEqual([back.departDate, back.to.address, go.pair, back.pair], ["2031-05-11", CASA.address, back.id, go.id]);
  assert.equal((await cars()).find((x) => x.id === "tornada-v").riders.length, 1);
  ok(await as("edita", confirmCarAction, go.t, go.id));
  assert.ok((await cars()).filter((x) => x.proposedBy).every((x) => x.confirmed), "es confirmen tots dos");
  ok(await as("ana", removeCarAction, go.t, go.id));
  assert.deepEqual((await cars()).map((x) => x.id), ["tornada-v"], "s'eliminen tots dos i la furgoneta no es toca");
  assert.equal((await trips()).length, 1, "el viatge que havia quedat buit, també");
});

test("ningú no treu un altre del seu vehicle, però un mateix se'n pot canviar", async () => {
  await van("v", { people: [ANA, BIEL], driver: ANA });
  no(await propose("cel", { people: [BIEL] }), /Prova Biel ja té transport/);
  no(await propose("cel", { driver: BIEL }), /Prova Biel ja té transport/);
  assert.equal((await cars()).length, 1, "si falla, no queda res a mig fer");
  ok(await propose("ana", {}));
  const [v, x] = await cars();
  assert.deepEqual([v.riders, v.driver, x.riders], [[BIEL], "", [ANA]]);
});

test("qui no hi està convocat, un bolo passat i les dades dolentes: no", async () => {
  no(await propose("fora"), /convocat/);
  actAs("ana");
  no(await saveCarAction("vell", [item({ ...INPUT, driver: ANA, date: "2021-05-10" })]), /ja no s'hi poden/);
  await db.query("update concerts set date=current_date - 3 where id='vell'");
  const day = (await db.query("select to_char(date, 'YYYY-MM-DD') as d from concerts where id='vell'")).rows[0].d;
  no(await saveCarAction("vell", [item({ ...INPUT, driver: ANA, date: day })]), /ja ha passat/);
  actAs("edita");
  ok(await saveCarAction("vell", [item({ ...INPUT, driver: ANA, date: day })]));
  await db.query("delete from trips");
  no(await propose("ana", { people: ["Prova Fora"] }), /ja no hi està convocat/);
  no(await propose("ana", { driver: "Algú Altre" }), /ja no hi està convocat/);
  no(await propose("ana", { place: { ...CASA, lat: undefined, lon: undefined } }), /adreça/);
  no(await propose("ana", { time: "25:00" }), /hora/);
  no(await propose("ana", { time: "23:30" }), /després de l'hora d'arribada/);
  no(await propose("ana", { date: "2031-06-20" }), /dia/);
  no(await propose("ana", { extra: { mode: "tren", driver: "" } }), /encara no estan disponibles/);
  no(await as("ana", saveCarAction, []), /Falta el vehicle/);
  no(await propose("ana", { seats: 2, people: [BIEL, CEL] }), /prou places/);
  assert.equal((await trips()).length, 0);
  await db.query("insert into profiles (clerk_user_id, role, name, username) values ('altri', 'artist', 'Altri', 'altri')");
  await assert.rejects(propose("altri"));
});

test("només qui l'ha proposat o qui edita el pot canviar o eliminar, i només qui edita el confirma", async () => {
  ok(await propose("ana", { people: [BIEL] }));
  const [x] = await cars();
  for (const who of ["biel", "cel"]) {
    no(await edit(who, x, { time: "18:00" }), /només el pot canviar/);
    no(await as(who, removeCarAction, x.t, x.id), /només el pot eliminar/);
  }
  no(await as("ana", confirmCarAction, x.t, x.id), /qui edita/);
  ok(await as("edita", confirmCarAction, x.t, x.id));
  ok(await edit("ana", x, { people: [BIEL, CEL], was: [ANA, BIEL] }));
  assert.deepEqual((await cars()).map((c) => [c.confirmed, c.riders]), [[true, [ANA, BIEL, CEL]]], "canviar els passatgers no el desconfirma");
  ok(await edit("ana", x, { time: "18:15", people: [CEL], was: [ANA, BIEL, CEL] }));
  const [y] = await cars();
  assert.deepEqual([y.departTime, y.riders, y.confirmed, y.proposedBy, (await trips())[0].depart_time], ["18:15", [ANA, CEL], undefined, ANA, "18:15"], "canviar l'hora, sí");
  ok(await edit("edita", x, { driver: CEL, people: [ANA], was: [ANA, CEL] }));
  assert.deepEqual((await cars()).map((c) => [c.driver, c.riders]), [[CEL, [ANA, CEL]]]);
});

test("un vehicle posat per qui edita no es pot tocar amb aquestes accions", async () => {
  await van("v", { people: [ANA] });
  no(await edit("ana", { id: "v-v" }, {}), /només el pot canviar/);
  no(await as("edita", removeCarAction, "v", "v-v"), /només el pot eliminar/);
  assert.equal((await cars()).length, 1);
});

test("dues persones que s'apunten alhora a l'última plaça: només hi entra una", async () => {
  ok(await propose("ana", { seats: 2 }));
  const [x] = await cars();
  // Totes dues ja han passat la porta i esperen torn: fins aquí, cap no sap res de l'altra.
  const hold = await globalThis._pgPool.connect(), wait = () => new Promise((r) => setTimeout(r, 60));
  const one = as("biel", joinCarAction, x.t, x.id); await wait();
  const two = as("cel", joinCarAction, x.t, x.id); await wait();
  hold.release();
  const [a, b] = await Promise.all([one, two]);
  ok(a); no(b, /places/);
  assert.deepEqual((await cars())[0].riders, [ANA, BIEL]);
});

test("qui s'hi apunta mentre un altre edita el cotxe no en cau, i si no hi cap s'avisa", async () => {
  ok(await propose("ana", { seats: 3 }));
  const [x] = await cars();
  ok(await as("biel", joinCarAction, x.t, x.id));
  ok(await edit("ana", x, { seats: 3, people: [CEL], was: [ANA] }));
  assert.deepEqual((await cars())[0].riders, [ANA, BIEL, CEL]);
  ok(await as("cel", leaveCarAction, x.t, x.id));
  ok(await as("dani", joinCarAction, x.t, x.id));
  no(await edit("ana", x, { seats: 3, people: [BIEL, CEL], was: [ANA, BIEL] }), /Mentrestant/);
  assert.deepEqual((await cars())[0].riders, [ANA, BIEL, DANI]);
});

test("apuntar-s'hi i baixar-ne: cadascú, a si mateix", async () => {
  await van("v", { seats: 3, people: [ANA, BIEL] });
  ok(await as("cel", joinCarAction, "v", "v-v"));
  let [v] = await cars();
  assert.deepEqual([v.riders, v.driver], [[ANA, BIEL, CEL], CEL], "només quedava el volant: el porta en Cel");
  ok(await propose("dani", {}));
  const x = (await cars()).find((c) => c.proposedBy);
  no(await as("cel", joinCarAction, x.t, x.id), /altre vehicle/);
  no(await as("dani", leaveCarAction, x.t, x.id), /condueixes tu/);
  no(await as("dani", leaveCarAction, "v", "v-v"), /no hi tens plaça/);
  ok(await as("cel", leaveCarAction, "v", "v-v"));
  [v] = (await cars()).filter((c) => c.id === "v-v");
  assert.deepEqual([v.riders, v.driver], [[ANA, BIEL], ""]);
  no(await as("fora", joinCarAction, x.t, x.id), /convocat/);
});

test("el que diu qui l'envia no es creu: ni qui l'ha proposat, ni si està confirmat, ni uns km d'un altre camí", async () => {
  ok(await propose("ana", { extra: { proposedBy: BIEL, confirmed: true, pair: "altre", km: 3, minutes: 3, kmSource: "ruta", kmKey: "inventada", tickets: [{ id: "fitxer", name: "x" }], toSpot: "no-hi-es" } }));
  const [x] = await cars();
  assert.deepEqual([x.proposedBy, x.confirmed, x.pair, x.km, x.tickets, x.toSpot], [ANA, undefined, undefined, null, [], undefined]);
  // Canviar un cotxe que mentrestant s'ha eliminat no el torna a crear.
  ok(await as("ana", removeCarAction, x.t, x.id));
  no(await edit("ana", x, {}), /ja no hi és/);
  assert.equal((await cars()).length, 0);
});

test("un conductor de fora (un taxi) també es pot proposar", async () => {
  ok(await propose("ana", { driver: "Taxi Prova", external: true, seats: 3, people: [ANA, BIEL], extra: { external: true } }));
  const [x] = await cars();
  assert.deepEqual([x.driver, x.external, x.riders], ["Taxi Prova", true, [ANA, BIEL]]);
  no(await as("cel", joinCarAction, x.t, x.id), /places/);
});

test("un esborrany no es fa visible ni es toca", async () => {
  await van("esborrany", { published: false, people: [BIEL], notes: "Encara ho mirem" });
  const draft = JSON.stringify((await trips())[0]);
  no(await as("cel", joinCarAction, "esborrany", "esborrany-v"), /ja no hi és/);
  ok(await propose("ana", { people: [BIEL] }));
  const all = await trips();
  assert.equal(all.length, 2);
  assert.equal(JSON.stringify(all.find((t) => t.id === "esborrany")), draft);
  actAs("cel");
  const seen = await getEventData("b", "artist");
  assert.ok(!JSON.stringify(seen).includes("esborrany"));
  actAs("edita");
  assert.equal((await getEventData("b", "artist")).trips.trips.length, 2);
});

test("d'on surt un cotxe ho veu tothom qui hi està convocat, i ningú de fora", async () => {
  ok(await propose("ana", { people: [BIEL], back: "02:00" }));
  const what = async (who) => { actAs(who); return getEventData("b", who === "gestor" ? "manager" : "artist"); };
  for (const who of ["ana", "biel", "cel", "edita", "gestor"]) assert.equal((await what(who)).trips.trips[0].transports[0].from.address, CASA.address, `${who} veu l'adreça`);
  assert.ok(!JSON.stringify((await what("fora")).trips.trips).includes("Amagat"), "qui no hi està convocat no rep els viatges");
  // Però casa de l'Ana no se suggereix com a punt de sortida als altres.
  assert.deepEqual([(await what("ana")).starts.length, (await what("biel")).starts.length, (await what("cel")).starts.length], [1, 0, 0]);
});

test("l'editor de viatges avisa en lloc de trepitjar qui s'ha apuntat mentrestant", async () => {
  await van("v", { people: [ANA] });
  actAs("edita");
  const open = (await getBandTrips("g", await requireConcertAccess("b"))).trips[0];
  ok(await as("cel", joinCarAction, "v", "v-v"));
  actAs("edita");
  const r = await saveTripAction({ ...open, notes: "Nota nova" });
  no(r, /algú ha canviat/);
  assert.deepEqual((await cars())[0].riders, [ANA, CEL]);
  const again = (await getBandTrips("g", await requireConcertAccess("b"))).trips[0], saved = await saveTripAction({ ...again, notes: "Nota nova" });
  assert.ok(!saved.error, saved.error);
  assert.equal((await trips())[0].notes, "Nota nova");
});

test("les peces petites", () => {
  assert.deepEqual(mergeRiders(["a", "b", "nou"], ["a", "b"], ["a", "c"]), ["a", "nou", "c"]);
  assert.deepEqual([of("Laia"), of("Anna"), of("Hug"), of("Iona")], ["de Laia", "d'Anna", "d'Hug", "de Iona"]);
});
