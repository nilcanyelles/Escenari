// Els trams que van a l'allotjament, a un restaurant o a un altre lloc: com es
// diuen, en quin ordre surten i què en queda desat.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { actAs, freshDb, load } from "./support/app.mjs";

const { cleanPlace, compareTrips, goalOf, isReturn, placeDetail, placeLabel, tripChain, tripEnds, tripSteps, tripWarnings } = await import("../src/lib/trips.ts");
const { mealPins, mealStops } = await import("../src/lib/meals.ts");

const D = "2031-05-10", D2 = "2031-05-11";
const HOTEL = { name: "Hotel Inventat", address: "Carrer Lluny 3, Olot" }, REST = { name: "Can Prova", address: "Plaça Nova 2, Girona" };
const place = (p = { name: "", address: "" }, more = {}) => ({ city: "", ...p, ...more });
const G = { id: "g", bandId: "b", date: D, time: "22:00", exactTime: "22:00", venue: "Sala", city: "Girona", address: "Plaça Major 1, Girona", title: "", status: "confirmat", kind: "bolo", arrival: "18:00", spots: [], lloc: [], schedule: [], people: [],
  hotel: { ...HOTEL, stay: true }, meals: [{ ...REST, city: "", goal: "sopar" }] };
const trip = (id, from, to, date, more = {}) => ({ id, bandId: "b", routeId: null, date, arriveDate: date, fromConcertId: from, toConcertId: to, from: place(), to: place(), departTime: "", arriveTime: "", km: null, minutes: null, kmSource: "", kmKey: "", transports: [], assignments: {}, notes: "", published: true, ...more });
const TO_HOTEL = place(HOTEL, { stay: true, goal: "hotel" }), TO_REST = place(REST, { stay: true, goal: "sopar" });
const from = (p) => ({ ...p, stay: undefined, custom: true });
const line = (trips, gig = G) => tripSteps([...trips].sort(compareTrips), [gig], "g").map((s) => (s.kind === "gig" ? "[bolo]" : s.kind === "stay" ? "(nit)" : s.trip.id)).join(" ");

test("cada destí es diu pel que és, amb el nom i l'adreça a sota", () => {
  assert.deepEqual([TO_HOTEL, TO_REST, { ...TO_REST, goal: "restaurant" }].map((p) => [placeLabel(p), placeDetail(p)]),
    [["Allotjament", "Hotel Inventat · Carrer Lluny 3, Olot"], ["Sopar", "Can Prova · Plaça Nova 2, Girona"], ["Restaurant", "Can Prova · Plaça Nova 2, Girona"]]);
  assert.equal(placeLabel(place({ name: "Casa de la Mar", address: "Carrer Curt 1, Vic" }, { stay: true, goal: "altre" })), "Casa de la Mar");
  assert.equal(placeLabel(place({ name: "", address: "Carrer Curt 1, Vic" }, { stay: true, goal: "altre" })), "Carrer Curt 1, Vic");
  // El nom que ja és a l'adreça no es repeteix.
  assert.equal(placeDetail(place({ name: "Can Prova", address: "Can Prova, Plaça Nova 2, Girona" }, { goal: "dinar" })), "Can Prova, Plaça Nova 2, Girona");
});

test("els trams d'abans, sense tipus: allotjament si l'adreça és la de l'hotel; si no, el nom", () => {
  const label = (p, c = G) => tripEnds(trip("x", "g", null, D, { to: place(p, { stay: true }) }), [c]).toLabel;
  assert.equal(label(HOTEL), "Allotjament");
  assert.equal(label({ name: "Hostal Vell", address: "Carrer Curt 1, Vic" }), "Hostal Vell");
  assert.equal(label(REST), "Can Prova"); // ningú no va dir que fos per sopar
  // Un bolo que es fa al mateix hotel continua sent el bolo.
  const inn = { ...G, address: HOTEL.address, venue: "Hotel Inventat", city: "Olot" };
  assert.equal(tripEnds(trip("x", null, "g", D, { to: place(HOTEL, { custom: true }) }), [inn]).toLabel, "Hotel Inventat");
  assert.deepEqual([HOTEL, REST, { name: "", address: "Carrer Curt 1, Vic" }].map((p) => goalOf(place(p), G)), ["hotel", "sopar", "altre"]);
});

test("cap tram és una tornada, i anar-hi tampoc no és «més d'un viatge»", () => {
  const all = [trip("sopar", "g", null, D, { to: TO_REST }), trip("dormir", "g", null, D, { from: from(TO_REST), to: TO_HOTEL }), trip("tornada", "g", null, D2, { from: from(TO_HOTEL) })];
  assert.deepEqual(all.map(isReturn), [false, false, true]);
  assert.ok(!all.some((t) => tripWarnings(t, [G], [], all).some((w) => w.includes("més d'un viatge"))));
});

test("a sopar, a dormir i tornar: un rere l'altre, encara que no tinguin hora", () => {
  // Els identificadors, a l'inrevés de l'ordre bo.
  const all = [trip("d-anada", null, "g", D), trip("c-sopar", "g", null, D, { to: TO_REST }), trip("b-dormir", "g", null, D, { from: from(TO_REST), to: TO_HOTEL }), trip("a-tornada", "g", null, D, { from: from(TO_HOTEL) })];
  assert.equal(line(all), "d-anada [bolo] c-sopar b-dormir (nit) a-tornada");
  for (const t of all) assert.equal(tripChain([...all].sort(compareTrips), t.id).map((x) => x.id).join(" "), "d-anada c-sopar b-dormir a-tornada", t.id);
  // El sopar es veu amb el lloc; l'allotjament ja surt a la nit.
  const steps = tripSteps([...all].sort(compareTrips), [G], "g");
  assert.deepEqual(steps.filter((s) => s.kind === "trip").map((s) => s.hideEnd), [true, false, true, true]);
  assert.deepEqual(steps.filter((s) => s.kind === "trip").map((s) => s.own.place), ["", "", "", ""]);
});

test("la nit va després de l'allotjament, no del restaurant", () => {
  const back = (p) => trip("tornada", "g", null, D2, { from: from(p) });
  const there = trip("anada", null, "g", D);
  assert.equal(line([there, trip("dormir", "g", null, D, { departTime: "23:50", to: TO_HOTEL }), trip("esmorzar", "g", null, D2, { departTime: "09:00", from: from(TO_HOTEL), to: { ...TO_REST, goal: "esmorzar" } }), back(TO_REST)]), "anada [bolo] dormir (nit) esmorzar tornada");
  assert.equal(line([there, trip("sopar", "g", null, D, { to: TO_REST }), back(TO_REST)]), "anada [bolo] sopar (nit) tornada");
  assert.equal(line([there, trip("sopar", "g", null, D, { to: TO_REST }), back(TO_REST)], { ...G, hotel: null }), "anada [bolo] sopar tornada");
  // Dos cotxes que hi van a hores diferents: una sola nit.
  assert.equal(line([there, trip("dorm1", "g", null, D, { departTime: "23:30", to: TO_HOTEL }), trip("dorm2", "g", null, D, { departTime: "23:50", to: TO_HOTEL }), back(TO_HOTEL)]), "anada [bolo] dorm1 dorm2 (nit) tornada");
});

test("per menjar, només els restaurants amb adreça", () => {
  const dietes = (included) => ({ hospitalitat: [{ label: "Dietes", value: "", included, dietes: true, meals: [
    { id: "a", value: "Can Prova", meal: "sopar", location: "Plaça Nova 2, Girona", lat: 41.98, lon: 2.82 }, { id: "b", value: "Pizzes al camerino", meal: "dinar", asText: true }, { id: "c", value: "Bar Sense Adreça", meal: "esmorzar" }] }] });
  assert.deepEqual(mealStops(dietes(true)), [{ goal: "sopar", name: "Can Prova", address: "Plaça Nova 2, Girona", city: "", lat: 41.98, lon: 2.82 }]);
  assert.deepEqual(mealStops(dietes(false)), []);
  assert.deepEqual(mealStops(null), []);
});

test("al mapa, els restaurants amb adreça o amb enllaç; un nom escrit a mà o un text lliure, no", () => {
  const meals = [
    { id: "a", value: "Can Prova", meal: "sopar", location: "Plaça Nova 2, Girona", lat: 41.98, lon: 2.82, placeId: "p1" }, { id: "b", value: "https://maps.app.goo.gl/inventat", meal: "dinar" }, { id: "c", value: "Bar Sense Adreça", meal: "esmorzar" }];
  const dietes = (included, list = meals) => ({ hospitalitat: [{ label: "Dietes", value: "", included, dietes: true, meals: list }] });
  assert.deepEqual(mealPins(dietes(true)), [{ id: "b", label: "Dinar", query: "https://maps.app.goo.gl/inventat", link: true }, { id: "a", label: "Sopar", query: "Plaça Nova 2, Girona", link: false, lat: 41.98, lon: 2.82, placeId: "p1" }]);
  assert.deepEqual(mealPins(dietes(true, [{ id: "a", value: "Pizzes al camerino", meal: "dinar", asText: true }, { id: "b", value: "Can Prova", location: "Plaça Nova 2, Girona" }])), [{ id: "b", label: "Can Prova", query: "Plaça Nova 2, Girona", link: false }]);
  assert.deepEqual([mealPins(dietes(false)), mealPins(null)], [[], []]);
});

test("del tipus de destí només se'n desa un de conegut", () => {
  assert.equal(cleanPlace({ name: "x", goal: "sopar" }).goal, "sopar");
  assert.ok(!("goal" in cleanPlace({ name: "x", goal: "inventat" })) && !("goal" in cleanPlace({ name: "x" })));
});

let db, viatges;
before(async () => {
  db = await freshDb();
  viatges = await load("app/(app)/rutes/actions.ts");
  await db.query("insert into workspaces (id, name) values ('ws', 'Agència de prova')");
  await db.query("insert into profiles (clerk_user_id, role, name, workspace_id, agency_owner) values ('gestor', 'manager', 'Gestor', 'ws', true)");
  await db.query("insert into bands (id, name, workspace_id, join_code, members) values ('b', 'Grup de prova', 'ws', 'codi', $1)", [JSON.stringify([{ name: "Laia Prova" }])]);
  // L'hotel i el restaurant, amb l'adreça escrita a mà: sense punt al mapa.
  const rs = { lloc: [], contacts: [], schedule: [], tecnic: [], hospitalitat: [{ label: "Allotjament", value: HOTEL.name, included: true, location: HOTEL.address, phone: "600000000" }, { label: "Dietes", value: "", included: true, dietes: true, meals: [{ id: "m1", value: REST.name, meal: "sopar", location: REST.address }] }] };
  await db.query(
    `insert into concerts (id, date, time, workspace_id, band_id, band_name, venue, address, city, amount, status, kind, route_sheet)
     values ('g', '2031-05-10', '22:00', 'ws', 'b', 'Grup de prova', 'Sala', 'Plaça Major 1, Girona', 'Girona', 0, 'confirmat', 'bolo', $1)`, [JSON.stringify(rs)]);
  actAs("gestor");
});
after(() => db.close());

test("de punta a punta: sopar, dormir i tornada, desats i tornats a obrir", async () => {
  const read = async () => { const d = await viatges.getConcertTripsAction("g"); return { d, by: (id) => d.trips.find((t) => t.id === id) }; };
  const save = async (more) => { const { id: _, ...t } = trip("", "g", null, D, more), r = await viatges.saveTripAction({ ...t, id: null }); assert.equal(r.error, undefined); return r.trip.id; };
  const { d } = await read();
  const c = d.concerts[0];
  assert.deepEqual(c.meals, [{ goal: "sopar", ...REST, city: "" }]);
  const there = await save({ fromConcertId: null, toConcertId: "g" });
  const sopar = await save({ to: { ...c.meals[0], stay: true } });
  const dormir = await save({ from: from(TO_REST), to: TO_HOTEL });
  const tornada = await save({ date: D2, arriveDate: D2, from: from(TO_HOTEL) });
  const { d: again, by } = await read();
  assert.deepEqual([sopar, dormir, tornada].map((id) => { const e = tripEnds(by(id), again.concerts); return [e.fromLabel, e.toLabel]; }), [["Bolo Girona", "Sopar"], ["Sopar", "Allotjament"], ["Allotjament", "Per decidir"]]);
  assert.deepEqual(tripChain(again.trips, dormir).map((t) => t.id), [there, sopar, dormir, tornada]);
  // Tornar-los a desar tal com surten no en canvia res.
  for (const id of [sopar, dormir, tornada]) { const t = by(id), r = await viatges.saveTripAction(t); assert.equal(r.error, undefined); assert.deepEqual([r.trip.from, r.trip.to], [t.from, t.to]); }
  // Un altre lloc escrit a mà, sense triar-lo de la llista, no es pot desar.
  assert.match((await viatges.saveTripAction({ ...trip("", "g", null, D, { to: place({ name: "", address: "allà mateix" }, { stay: true, goal: "altre" }) }), id: null })).error, /adreça del destí/);
  // Eliminar el del sopar no toca els altres.
  await viatges.deleteTripAction(sopar);
  assert.deepEqual((await read()).d.trips.map((t) => t.id).sort(), [there, dormir, tornada].sort());
});

test("els restaurants del full de ruta surten al mapa del viatge, un sol punt si coincideixen", async () => {
  const { concertPlaces } = await load("lib/trips-data.ts");
  const at = (lat, lon) => ({ lat, lon });
  const GIG = at(41.98, 2.82), DINAR = at(41.38, 2.17), LLIT = at(42.01, 2.85); // es dina a més de 80 km, a mig camí
  const sheet = (meals) => ({ contacts: [], schedule: [], tecnic: [], lloc: [{ id: "l1", label: "Actuació", value: "Sala", address: "Plaça Major 1, Girona", ...GIG }],
    hospitalitat: [{ label: "Allotjament", value: "Hotel Inventat", included: true, location: "Carrer Lluny 3, Olot", ...LLIT }, { label: "Dietes", value: "", included: true, dietes: true, meals }] });
  const seen = async (meals) => {
    await db.query("update concerts set route_sheet=$1 where id='g'", [JSON.stringify(sheet(meals))]);
    const { spot, extras } = await concertPlaces("g");
    assert.deepEqual(spot.at, [GIG.lon, GIG.lat]);
    return extras.map((e) => [e.label, e.icon, ...e.at]);
  };
  const hotel = ["Allotjament", "hotel", LLIT.lon, LLIT.lat];
  assert.deepEqual(await seen([{ id: "a", value: "Can Prova", meal: "dinar", location: "Carrer Inventat 5", ...DINAR }]), [hotel, ["Dinar", "meal", DINAR.lon, DINAR.lat]]);
  // Dos àpats al mateix restaurant, i l'esmorzar a l'hotel.
  assert.deepEqual(await seen([{ id: "a", value: "Can Prova", meal: "sopar", location: "Carrer Inventat 5", ...DINAR }, { id: "b", value: "Can Prova", meal: "dinar", location: "Carrer Inventat 5", ...DINAR }, { id: "c", value: "Hotel Inventat", meal: "esmorzar", location: "Carrer Lluny 3, Olot", ...LLIT }]),
    [["Allotjament\u00a0· Esmorzar", ...hotel.slice(1)], ["Dinar\u00a0· Sopar", "meal", DINAR.lon, DINAR.lat]]);
  // Per anar-hi des de la llista: on és cada lloc, també els que comparteixen punt.
  const { points } = await concertPlaces("g"), { lon, lat } = DINAR;
  assert.deepEqual([points.actuacio, points.a, points.b, points.c, points.hotel], [[GIG.lon, GIG.lat], [lon, lat], [lon, lat], [LLIT.lon, LLIT.lat], [LLIT.lon, LLIT.lat]]);
  await db.query("update concerts set route_sheet=jsonb_set(route_sheet, '{lloc,1}', '{\"id\":\"descarrega\",\"label\":\"Descàrrega\",\"value\":\"\",\"address\":\"Carrer Nou 4\",\"lat\":41.99,\"lon\":2.83}') where id='g'");
  const load1 = (await concertPlaces("g")).extras.find((e) => e.label === "Descàrrega");
  assert.deepEqual([load1.icon, load1.id], ["load", "descarrega"]);
  // El nom i la icona que se li han posat a l'actuació surten al mapa.
  assert.deepEqual([(await concertPlaces("g")).spot.label, (await concertPlaces("g")).spot.icon], ["Actuació", "gig"]);
  await db.query("update concerts set route_sheet=jsonb_set(route_sheet, '{lloc,0}', route_sheet->'lloc'->0 || '{\"label\":\"Plaça\",\"actuacio\":true,\"icon\":\"music\"}') where id='g'");
  const own = (await concertPlaces("g")).spot;
  assert.deepEqual([own.label, own.icon, own.gig], ["Plaça", "music", true]);
  // On es toca ja hi ha l'actuació.
  assert.deepEqual(await seen([{ id: "a", value: "Bar de la sala", meal: "sopar", location: "Plaça Major 1, Girona", ...GIG }]), [hotel]);
});
