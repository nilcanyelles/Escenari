// Punt 0: eliminar un viatge no ha d'eliminar mai el bolo. Es fan servir les
// accions reals de l'app contra una base de dades en memòria amb dades inventades.
//   npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { actAs, freshDb, load } from "./support/app.mjs";

let db, viatges, bolos;
const row = async (table, id) => (await db.query(`select to_jsonb(x) as r from ${table} x where id=$1`, [id])).rows[0]?.r ?? null;
const ids = async (table) => (await db.query(`select id from ${table} order by id`)).rows.map((r) => r.id);

const LLOC = { name: "", address: "Carrer Inventat 1", city: "Vilaprova", lat: 41.9, lon: 2.8 };
const cotxe = (id, driver) => ({ id, mode: "cotxe", name: "", driver, departDate: "2031-05-10", departTime: "16:00", seats: 5, seating: [], tickets: [], stops: [] });

before(async () => {
  db = await freshDb();
  viatges = await load("app/(app)/rutes/actions.ts");
  bolos = await load("app/(app)/concerts/actions.ts");
});
after(() => db.close());

// Cada prova comença amb dos bolos sencers, l'anada i la tornada del primer.
async function reset() {
  await db.query("truncate workspaces, profiles, bands, concerts, trips, routes, tours, invoices, transactions, band_members cascade");
  await db.query("insert into workspaces (id, name) values ('ws', 'Agència de prova')");
  await db.query("insert into profiles (clerk_user_id, role, name, workspace_id, agency_owner) values ('gestor', 'manager', 'Gestor', 'ws', true), ('music', 'artist', 'Laia Prova', null, false)");
  await db.query("insert into bands (id, name, workspace_id, join_code, members) values ('g', 'Grup de prova', 'ws', 'codi', $1)", [JSON.stringify([{ name: "Laia Prova" }, { name: "Pau Exemple" }])]);
  await db.query("insert into band_members (band_id, clerk_user_id, member_name) values ('g', 'music', 'Laia Prova')");
  const full = { lloc: [{ label: "Actuació", value: "" }, { label: "Pàrquing", value: "", address: "Plaça Inventada 2" }], contacts: [], schedule: [{ phase: "Arribada", start: "18:00", end: "", highlight: true }], hospitalitat: [{ label: "Dietes", value: "20 €" }], tecnic: [] };
  for (const [id, date] of [["bolo1", "2031-05-10"], ["bolo2", "2031-06-20"]]) {
    await db.query(
      `insert into concerts (id, date, time, workspace_id, band_id, band_name, venue, city, amount, status, kind, route_sheet, attendance, payouts)
       values ($1,$2,'22:00','ws','g','Grup de prova','Sala Inventada','Vilaprova',1500,'confirmat','bolo',$3,$4,$5)`,
      [id, date, JSON.stringify(full), JSON.stringify({ "Laia Prova": "yes" }), JSON.stringify({ "Laia Prova": 400 })]);
  }
  await db.query("insert into invoices (id, concert_id, issue_date, due_date, workspace_id) values ('fra1', 'bolo1', '2031-05-11', '2031-06-11', 'ws')");
  await db.query("insert into transactions (id, workspace_id, kind, tdate, amount, concert_id) values ('gasolina', 'ws', 'despesa', '2031-05-10', 60, 'bolo1')");
  await db.query("insert into routes (id, workspace_id, band_id, name) values ('ruta', 'ws', 'g', 'Ruta de prova')");
  await db.query(
    `insert into trips (id, workspace_id, band_id, route_id, date, arrive_date, from_concert_id, to_concert_id, transports, assignments, published) values
       ('anada', 'ws', 'g', null, '2031-05-10', '2031-05-10', null, 'bolo1', $1, $2, true),
       ('tornada', 'ws', 'g', null, '2031-05-11', '2031-05-11', 'bolo1', null, $1, $2, true),
       ('deruta', 'ws', 'g', 'ruta', '2031-06-20', '2031-06-20', null, 'bolo2', '[]', '{}', true)`,
    [JSON.stringify([cotxe("v1", "Laia Prova")]), JSON.stringify({ "Laia Prova": "v1" })]);
  actAs("gestor");
}

// Tot el que no són viatges, tal com és ara.
const lentorn = async () => ({
  bolo1: await row("concerts", "bolo1"), bolo2: await row("concerts", "bolo2"),
  factura: await row("invoices", "fra1"), despesa: await row("transactions", "gasolina"),
});

for (const [viatge, altre, nom] of [["anada", "tornada", "d'anada"], ["tornada", "anada", "de tornada"]]) {
  test(`eliminar el viatge ${nom} deixa el bolo intacte`, async () => {
    await reset();
    const abans = await lentorn(), germa = await row("trips", altre);
    assert.ok(abans.bolo1 && abans.factura && abans.despesa);

    await viatges.deleteTripAction(viatge);

    assert.equal(await row("trips", viatge), null, "el viatge s'ha d'haver eliminat");
    assert.deepEqual(await lentorn(), abans, "el bolo, la factura i les despeses han de quedar iguals");
    assert.deepEqual(await row("trips", altre), germa, "l'altre viatge ha de quedar igual");
  });
}

test("eliminar tots els viatges d'un bolo tampoc no l'elimina", async () => {
  await reset();
  const abans = await lentorn();
  await viatges.deleteTripAction("anada");
  await viatges.deleteTripAction("tornada");
  assert.deepEqual(await lentorn(), abans);
});

test("eliminar una ruta n'elimina els viatges, però no els bolos", async () => {
  await reset();
  const abans = await lentorn();
  await viatges.deleteGroupingAction("ruta", "ruta");
  assert.deepEqual(await ids("trips"), ["anada", "tornada"]);
  assert.deepEqual(await lentorn(), abans);
});

test("treure un vehicle d'un viatge no toca el bolo", async () => {
  await reset();
  const abans = await lentorn();
  const res = await viatges.saveTripAction({
    id: "anada", bandId: "g", routeId: null, date: "2031-05-10", arriveDate: "2031-05-10", arriveTime: "", departTime: "",
    fromConcertId: null, toConcertId: "bolo1", from: LLOC, to: { name: "", address: "", city: "" }, transports: [], assignments: {}, notes: "", published: true,
  });
  assert.equal(res.error, undefined);
  assert.deepEqual((await row("trips", "anada")).transports, []);
  assert.deepEqual(await lentorn(), abans);
});

test("treure un lloc, una fase o un camp del full de ruta no elimina el bolo ni els viatges", async () => {
  await reset();
  const rs = (await row("concerts", "bolo1")).route_sheet, anada = await row("trips", "anada");
  await bolos.saveRouteSheetAction("bolo1", { ...rs, lloc: rs.lloc.slice(0, 1), schedule: [], hospitalitat: [] });
  const despres = await row("concerts", "bolo1");
  assert.equal(despres.route_sheet.lloc.length, 1);
  assert.equal(despres.amount, 1500);
  assert.deepEqual(despres.payouts, { "Laia Prova": 400 });
  assert.deepEqual(await row("trips", "anada"), anada);
});

test("l'acció d'eliminar viatges no accepta l'identificador d'un bolo", async () => {
  await reset();
  const abans = await lentorn();
  await assert.rejects(viatges.deleteTripAction("bolo1"));
  assert.deepEqual(await lentorn(), abans);
  assert.equal((await ids("trips")).length, 3);
});

test("qui no pot editar esdeveniments no pot eliminar ni el viatge ni el bolo", async () => {
  await reset();
  actAs("music");
  await assert.rejects(viatges.deleteTripAction("anada"));
  await assert.rejects(bolos.deleteConcertAction("bolo1"));
  assert.ok(await row("trips", "anada"));
  assert.ok(await row("concerts", "bolo1"));
});

test("eliminar un bolo n'elimina els viatges i els bitllets, i no toca res de cap altre", async () => {
  await reset();
  // Un que va del bolo 1 al bolo 2, amb el mateix bitllet que la tornada: l'altre bolo encara el necessita.
  const amb = (...tickets) => JSON.stringify([{ ...cotxe("v2", ""), mode: "tren", tickets: tickets.map((id) => ({ id, name: id + ".pdf" })) }]);
  for (const id of ["tk1", "tk2"]) await db.query("insert into files (id, workspace_id, band_id, name, mime, size) values ($1, 'ws', 'g', 'bitllet.pdf', 'application/pdf', 1) on conflict do nothing", [id]);
  await db.query("update trips set transports=$1 where id='tornada'", [amb("tk1", "tk2")]);
  await db.query("insert into trips (id, workspace_id, band_id, date, from_concert_id, to_concert_id, from_place, transports, published) values ('entre', 'ws', 'g', '2031-06-20', 'bolo1', 'bolo2', $1, $2, true)", [JSON.stringify(LLOC), amb("tk2")]);
  const bolo2 = await row("concerts", "bolo2"), deruta = await row("trips", "deruta"), entre = await row("trips", "entre");
  await bolos.deleteConcertAction("bolo1");
  assert.deepEqual([await ids("concerts"), await ids("trips"), await ids("routes"), await ids("invoices")], [["bolo2"], ["deruta", "entre"], ["ruta"], []]);
  assert.deepEqual((await ids("files")).filter((id) => id.startsWith("tk")), ["tk2"], "el bitllet que encara es fa servir es queda");
  const ara = await row("trips", "entre");
  assert.deepEqual([ara.from_concert_id, ara.to_concert_id, ara.from_place, ara.transports], [null, "bolo2", entre.from_place, entre.transports], "surt del mateix lloc, ara sense bolo");
  assert.deepEqual([await row("concerts", "bolo2"), await row("trips", "deruta")], [bolo2, deruta]);
});

test("si eliminar un bolo falla a mig fer, no se'n perd res", async () => {
  await reset();
  const abans = await lentorn();
  await db.query("create function no() returns trigger language plpgsql as $$ begin raise exception 'prova'; end $$");
  await db.query("create trigger no before delete on concerts for each row execute function no()");
  await assert.rejects(bolos.deleteConcertAction("bolo1"));
  await db.query("drop trigger no on concerts"); await db.query("drop function no()");
  assert.deepEqual(await lentorn(), abans);
  assert.deepEqual(await ids("trips"), ["anada", "deruta", "tornada"]);
});

test("cap pantalla de viatges no té a mà l'acció d'eliminar esdeveniments", () => {
  for (const f of ["components/TripEditor.tsx", "components/GigTrips.tsx", "components/event/EventPlaces.tsx", "components/TripCard.tsx", "components/TripList.tsx", "components/RoutesView.tsx", "app/(app)/rutes/actions.ts"]) {
    assert.doesNotMatch(readFileSync(new URL("../src/" + f, import.meta.url), "utf8"), /deleteConcertAction|DeleteConcertBtn/, f);
  }
});
