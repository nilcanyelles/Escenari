// Formulari de viatge: el destí vinculat al full de ruta, les places i els llocs amb identificador.
import test from "node:test";
import assert from "node:assert/strict";
import "./support/app.mjs";

const { normalizeRouteSheet, packLloc, withLlocIds } = await import("../src/lib/route-sheet.ts");
const { arrivalPoint, cleanTripFields, goalIssue, hasOwnGoal, tripWarnings, blankTransport, GIG_SPOT, withoutTransport, roomIn, transportLabel, withAssignment } = await import("../src/lib/trips.ts");
const { routeSheetLloc } = await import("../src/lib/trips-data.ts");

const sheet = (lloc) => ({ lloc, contacts: [], schedule: [], hospitalitat: [], tecnic: [] });
const gig = (rs) => ({ id: "c1", bandId: "b", date: "2031-05-10", time: "22:00", exactTime: "22:00", venue: "Sala", city: "Girona", address: "Plaça Major 1, Girona", title: "", status: "confirmat", kind: "bolo", arrival: "", lloc: routeSheetLloc(rs, null, "bolo"), schedule: [], people: ["Anna", "Biel", "Carla"] });
const trip = (x, more = {}) => ({ id: "t1", bandId: "b", routeId: null, date: "2031-05-10", arriveDate: "2031-05-10", fromConcertId: null, toConcertId: "c1", from: { name: "", address: "", city: "" }, to: { name: "", address: "", city: "" }, departTime: "", arriveTime: "", km: null, minutes: null, kmSource: "", kmKey: "", notes: "", published: false, assignments: {}, transports: [{ ...blankTransport("x1", "cotxe", "2031-05-10"), ...x }], ...more });

test("cada lloc té un identificador que no canvia en canviar-li el nom", () => {
  const rs = normalizeRouteSheet(sheet([{ label: "Actuació", value: "" }, { label: "Descàrrega", value: "" }, { label: "Porta", value: "" }, { label: "Porta", value: "" }]), {});
  assert.deepEqual(rs.lloc.map((it) => it.id), ["actuacio", "descarrega", "porta", "porta-2"]);
  const renamed = packLloc(rs.lloc.map((it) => (it.id === "porta" ? { ...it, label: "Porta del darrere" } : it)));
  assert.equal(normalizeRouteSheet(sheet(renamed), {}).lloc[2].id, "porta");
});

test("un identificador que ja hi és no es repeteix mai", () => {
  assert.deepEqual(withLlocIds([{ label: "Porta", value: "" }, { id: "porta", label: "Moll", value: "" }, { id: "porta", label: "Moll", value: "" }]).map((it) => it.id), ["porta-2", "porta", "moll"]);
});

test("el destí segueix el lloc del full de ruta: adreça nova, sense adreça i tret", () => {
  const t = trip({ toSpot: "descarrega" }), x = t.transports[0];
  const a = [gig(sheet([{ label: "Descàrrega", value: "", address: "Carrer Nou 2, Girona", lat: 41.9, lon: 2.8 }]))];
  assert.deepEqual(arrivalPoint(t, x, a), { name: "Descàrrega", address: "Carrer Nou 2, Girona", city: "Girona", lat: 41.9, lon: 2.8 });
  assert.equal(goalIssue(t, x, a), "");
  const b = [gig(sheet([{ id: "descarrega", label: "Moll", value: "", address: "Carrer Vell 9, Girona" }]))];
  assert.equal(arrivalPoint(t, x, b).address, "Carrer Vell 9, Girona");
  assert.equal(arrivalPoint(t, x, b).name, "Moll");
  const c = [gig(sheet([{ label: "Descàrrega", value: "" }]))];
  assert.equal(goalIssue(t, x, c), "address");
  const d = [gig(sheet([{ label: "Actuació", value: "" }]))];
  assert.equal(goalIssue(t, x, d), "spot");
  assert.equal(arrivalPoint(t, x, d).address, "");
  assert.ok(tripWarnings(t, d, []).some((w) => w.includes("destí per definir")));
});

test("un viatge d'abans continua anant on anava", () => {
  const c = [gig(sheet([{ label: "Descàrrega", value: "", address: "Carrer Nou 2, Girona" }]))];
  assert.equal(arrivalPoint(trip({}), trip({}).transports[0], c).address, "Plaça Major 1, Girona");
  const old = trip({}, { to: { name: "Pàrquing", address: "Carrer Antic 5, Girona", city: "", custom: true } });
  assert.equal(arrivalPoint(old, old.transports[0], c).address, "Carrer Antic 5, Girona");
  assert.equal(hasOwnGoal(old.transports[0]), false);
});

test("en desar, l'altra adreça només queda en aquell vehicle i el vincle, a l'anada", () => {
  const other = { name: "Casa", address: "Carrer Lluny 3, Olot", city: "", lat: 42.1, lon: 2.4 };
  const t = trip({ to: other });
  t.transports.push({ ...blankTransport("x2", "furgoneta", "2031-05-10"), toSpot: "descarrega", to: other }, { ...blankTransport("x3", "cotxe", "2031-05-10"), to: { name: "", address: "", city: "" } });
  const f = cleanTripFields(t).transports;
  assert.equal(f[0].to.address, other.address);
  assert.equal(f[1].toSpot, "descarrega"); assert.equal(f[1].to, undefined);
  assert.equal(f[2].to, undefined); assert.equal(f[2].toSpot, undefined);
  const back = cleanTripFields({ ...trip({ toSpot: "descarrega", to: other }), fromConcertId: "c1", toConcertId: null }).transports[0];
  assert.equal(back.toSpot, undefined); assert.equal(back.to.address, other.address);
});

test("més gent que places: s'avisa i no es perd ningú; sense places dites, sense límit", () => {
  const c = [gig(null)], all = { Anna: "x1", Biel: "x1", Carla: "x1" };
  const t = trip({ seats: 2, driver: "Anna", seating: ["Anna", "Biel"] }, { assignments: all });
  assert.ok(tripWarnings(t, c, []).some((w) => w.includes("1 persona de més (2 places")));
  assert.deepEqual(cleanTripFields(t).assignments, all);
  assert.ok(!tripWarnings(trip({ seats: null, driver: "Anna" }, { assignments: all }), c, []).some((w) => w.includes("de més")));
  assert.deepEqual(tripWarnings(trip({ seats: 3, driver: "Anna" }, { assignments: all }), c, []).filter((w) => w.includes("de més")), []);
});

test("sense full de ruta desat, es poden triar els llocs del grup; i GIG_SPOT és l'actuació", () => {
  const c = gig(null);
  assert.deepEqual(c.lloc.map((s) => [s.id, s.address]), [["descarrega", ""], ["parquing", ""]]);
  const t = trip({ toSpot: GIG_SPOT }, { to: { name: "Pàrquing", address: "Carrer Antic 5, Girona", city: "", custom: true } });
  assert.equal(arrivalPoint(t, t.transports[0], [c]).address, "Plaça Major 1, Girona");
});

test("sense transport: només els convocats que encara no tenen vehicle ni hi van pel seu compte", () => {
  const c = [{ ...gig(null), people: ["Ana", "Biel", "Carla", "Dídac", "Elna"] }];
  const t = { ...trip({}), assignments: { ana: "x1", Biel: "compte", Carla: "no" } };
  assert.deepEqual(withoutTransport(t, c, []), ["Dídac", "Elna"]);
  assert.deepEqual(withoutTransport({ ...t, assignments: {} }, c, []).length, 5);
  assert.ok(!tripWarnings(t, c, []).some((w) => /sense transport/i.test(w))); // surt a part, no als avisos
});

test("places d'un vehicle: ocupades, ple, i la de qui condueix és l'última", () => {
  const car = (more) => ({ ...blankTransport("x1", "cotxe", "2031-05-10"), seats: 3, ...more });
  const t = (x, a) => ({ transports: [x], assignments: a });
  assert.deepEqual(roomIn(t(car(), { Ana: "x1" }), car()), { taken: 1, full: false, wheel: false });
  assert.deepEqual(roomIn(t(car(), { Ana: "x1", Biel: "x1" }), car()), { taken: 2, full: false, wheel: true });
  const ana = car({ driver: "Ana" });
  assert.deepEqual(roomIn(t(ana, { Ana: "x1", Biel: "x1", Carla: "x1" }), ana), { taken: 3, full: true, wheel: false });
  const ext = car({ driver: "Xofer", external: true });
  assert.deepEqual(roomIn(t(ext, { Ana: "x1", Biel: "x1" }), ext), { taken: 3, full: true, wheel: false });
  const train = blankTransport("x1", "tren", "2031-05-10");
  assert.equal(roomIn(t(train, Object.fromEntries(Array.from({ length: 70 }, (_, i) => ["p" + i, "x1"]))), train).full, false);

  const last = withAssignment(t(car(), { Ana: "x1", Biel: "x1" }), "Carla", "x1");
  assert.equal(last.transports[0].driver, "Carla");
  assert.equal(withAssignment(t(car(), { Ana: "x1" }), "Carla", "x1").transports[0].driver, "");
  assert.deepEqual(withAssignment(t(ana, { carla: "no", Ana: "x1" }), "Carla", "compte").assignments, { Ana: "x1", Carla: "compte" });
  const two = { transports: [car(), { ...car(), id: "x2" }, { ...train, id: "x3" }] };
  assert.deepEqual(two.transports.map((x) => transportLabel(two, x)), ["Cotxe 1", "Cotxe 2", "Tren"]);
});
