// Desar un viatge de debò (amb les accions de l'app i una base de dades en memòria):
// el destí queda vinculat al lloc del full de ruta i ningú no es perd per falta de places.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { actAs, freshDb, load } from "./support/app.mjs";

let db, viatges, trips;
const MEET = { name: "Local", address: "Carrer Inventat 1, Vic", city: "", lat: 41.93, lon: 2.25 };
const EMPTY = { name: "", address: "", city: "" };
before(async () => {
  db = await freshDb();
  viatges = await load("app/(app)/rutes/actions.ts");
  trips = await load("lib/trips.ts");
  await db.query("insert into workspaces (id, name) values ('ws', 'Agència de prova')");
  await db.query("insert into profiles (clerk_user_id, role, name, workspace_id, agency_owner) values ('gestor', 'manager', 'Gestor', 'ws', true)");
  await db.query("insert into bands (id, name, workspace_id, join_code, members) values ('g', 'Grup de prova', 'ws', 'codi', $1)", [JSON.stringify([{ name: "Laia Prova" }, { name: "Pau Exemple" }, { name: "Mar Mostra" }])]);
  await db.query(
    `insert into concerts (id, date, time, workspace_id, band_id, band_name, venue, address, city, amount, status, kind, route_sheet)
     values ('bolo', '2031-05-10', '22:00', 'ws', 'g', 'Grup de prova', 'Sala', 'Plaça 1, Girona', 'Girona', 0, 'confirmat', 'bolo', $1)`, [JSON.stringify(full("Carrer Nou 2, Girona"))]);
  actAs("gestor");
});
after(() => db.close());
const full = (address, label = "Descàrrega", id) => ({ lloc: [{ label: "Actuació", value: "" }, { ...(id ? { id } : {}), label, value: "", address, lat: 41.98, lon: 2.82 }], contacts: [], schedule: [], hospitalitat: [], tecnic: [] });
const setSheet = (rs) => db.query("update concerts set route_sheet=$1 where id='bolo'", [JSON.stringify(rs)]);
const goal = async (id) => {
  const d = await viatges.getConcertTripsAction("bolo"), t = d.trips.find((v) => v.id === id);
  return { place: trips.arrivalPoint(t, t.transports[0], d.concerts), issue: trips.goalIssue(t, t.transports[0], d.concerts), trip: t };
};

test("el destí vinculat segueix el full de ruta, i qui no té plaça es desa igual", async () => {
  const car = {
    ...trips.blankTransport("v1", "cotxe", "2031-05-10"), departTime: "16:00", from: MEET, driver: "Laia Prova", seats: 2, seating: ["Laia Prova", "Pau Exemple"], toSpot: "descarrega",
    km: 80, minutes: 60, kmSource: "ruta", kmKey: trips.routeKey(MEET, [], { ...EMPTY, address: "Carrer Nou 2, Girona" }),
  };
  const all = { "Laia Prova": "v1", "Pau Exemple": "v1", "Mar Mostra": "v1" };
  const r = await viatges.saveTripAction({ id: null, bandId: "g", routeId: null, date: "2031-05-10", arriveDate: "2031-05-10", fromConcertId: null, toConcertId: "bolo", from: EMPTY, to: EMPTY, departTime: "", arriveTime: "18:00", km: null, minutes: null, kmSource: "", kmKey: "", transports: [car], assignments: all, notes: "", published: false });
  assert.equal(r.error, undefined);
  assert.deepEqual(r.trip.assignments, all);
  assert.equal(r.trip.transports[0].km, 80);
  assert.equal((await goal(r.trip.id)).place.address, "Carrer Nou 2, Girona");

  await setSheet(full("Carrer Vell 9, Girona", "Moll", "descarrega")); // hi canvien l'adreça i el nom
  let g = await goal(r.trip.id);
  assert.equal(g.place.address, "Carrer Vell 9, Girona");
  assert.equal(g.place.name, "Moll");
  // En tornar-lo a desar, els km del trajecte d'abans no s'hi queden.
  assert.equal((await viatges.saveTripAction(g.trip)).trip.transports[0].km, null);

  await setSheet({ ...full(""), lloc: [{ label: "Actuació", value: "" }] }); // el treuen
  g = await goal(r.trip.id);
  assert.equal(g.issue, "spot");
  assert.equal(g.trip.transports.length, 1);
  assert.equal((await viatges.saveTripAction(g.trip)).error, undefined);
});

test("una altra adreça ha de ser de la llista, i només és d'aquell vehicle", async () => {
  const mk = (to) => ({ id: null, bandId: "g", routeId: null, date: "2031-05-10", arriveDate: "2031-05-10", fromConcertId: null, toConcertId: "bolo", from: EMPTY, to: EMPTY, departTime: "", arriveTime: "18:00", km: null, minutes: null, kmSource: "", kmKey: "", transports: [{ ...trips.blankTransport("a", "cotxe", "2031-05-10"), from: MEET, to }, { ...trips.blankTransport("b", "furgoneta", "2031-05-10"), from: MEET }], assignments: {}, notes: "", published: false });
  assert.match((await viatges.saveTripAction(mk({ name: "Casa", address: "escrit a mà", city: "" }))).error, /adreça del destí/);
  const { trip } = await viatges.saveTripAction(mk({ name: "Casa", address: "Carrer Lluny 3, Olot", city: "", lat: 42.1, lon: 2.4 }));
  const c = (await viatges.getConcertTripsAction("bolo")).concerts;
  assert.equal(trips.arrivalPoint(trip, trip.transports[0], c).address, "Carrer Lluny 3, Olot");
  assert.equal(trips.arrivalPoint(trip, trip.transports[1], c).address, "Plaça 1, Girona");
});

test("donar transport des de la llista només canvia aquella persona", async () => {
  const car = { ...trips.blankTransport("c1", "cotxe", "2031-05-10"), departTime: "16:00", from: MEET, seats: 2, notes: "Porta el teclat" };
  const { trip } = await viatges.saveTripAction({ id: null, bandId: "g", routeId: null, date: "2031-05-10", arriveDate: "2031-05-10", fromConcertId: null, toConcertId: "bolo", from: EMPTY, to: EMPTY, departTime: "", arriveTime: "18:00", km: null, minutes: null, kmSource: "", kmKey: "", transports: [car], assignments: {}, notes: "Puntuals", published: true });
  const now = async () => (await db.query("select transports, assignments, notes, published from trips where id=$1", [trip.id])).rows[0];
  const give = (name, to) => viatges.assignTransportAction(trip.id, name, to);
  const before = await now();
  assert.deepEqual(await give("Laia Prova", "c1"), {});
  assert.deepEqual(await now(), { ...before, assignments: { "Laia Prova": "c1" } });
  assert.deepEqual(await give("Laia Prova", "c1"), {}); // dos tocs seguits
  assert.match((await give("Laia Prova", "no")).error, /ja té transport/);
  assert.match((await give("Mar Mostra", "un-altre")).error, /ja no hi és/);

  assert.deepEqual(await give("Pau Exemple", "c1"), {}); // només hi quedava la plaça de qui condueix
  let r = await now();
  assert.equal(r.transports[0].driver, "Pau Exemple");
  assert.equal(r.transports[0].notes, "Porta el teclat");
  assert.deepEqual(await give("Mar Mostra", "compte"), {});
  r = await now();
  assert.deepEqual(r.assignments, { "Laia Prova": "c1", "Pau Exemple": "c1", "Mar Mostra": "compte" });
  assert.deepEqual([r.notes, r.published], ["Puntuals", true]);
});

test("qui no pot editar esdeveniments no pot assignar transport", async () => {
  await db.query("insert into profiles (clerk_user_id, role, name) values ('altra', 'artist', 'Una altra persona') on conflict do nothing");
  const { rows } = await db.query("select id, assignments from trips limit 1");
  actAs("altra");
  try { await assert.rejects(viatges.assignTransportAction(rows[0].id, "Mar Mostra", "no")); } finally { actAs("gestor"); }
  assert.deepEqual((await db.query("select assignments from trips where id=$1", [rows[0].id])).rows[0].assignments, rows[0].assignments);
});
