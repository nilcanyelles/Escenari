// La llista de viatges d'un bolo o d'una ruta: cada bolo i cada nit a
// l'allotjament hi surten un sol cop, i el que no coincideix ho diu cada viatge.
import test from "node:test";
import assert from "node:assert/strict";
import "./support/app.mjs";

const { tripSteps, compareTrips, tripWarnings } = await import("../src/lib/trips.ts");

const place = (name, address = "", more = {}) => ({ name, address, city: "", ...more });
const gig = (id, city, date, more = {}) => ({ id, bandId: "b", date, time: "22:00", exactTime: "22:00", venue: "Sala", city, address: `Plaça Major 1, ${city}`, title: "", status: "confirmat", kind: "bolo", arrival: "18:00", spots: [], lloc: [], hotel: null, schedule: [], people: ["Ana"], ...more });
const car = { id: "x", mode: "cotxe", name: "", driver: "Ana", departDate: "", departTime: "", arriveTime: "", notes: "", seats: 5, seating: [], tickets: [], km: null, minutes: null, kmSource: "", kmKey: "" };
const trip = (id, from, to, date, more = {}) => ({ id, bandId: "b", routeId: null, date, arriveDate: date, fromConcertId: from, toConcertId: to, from: place(""), to: place(""), departTime: "", arriveTime: "", km: null, minutes: null, kmSource: "", kmKey: "", transports: [car], assignments: {}, notes: "", published: true, ...more });

const D = "2031-05-10", D2 = "2031-05-11", G = gig("g", "Girona", D);
const PARK = place("Pàrquing", "Carrer Vell 9, Girona", { custom: true });
const HOTEL = { name: "Hotel Inventat", address: "Carrer Lluny 3, Olot", stay: true };
const AT_HOTEL = place("Hotel Inventat", "Carrer Lluny 3, Olot", { custom: true });
// El recorregut en curt: els viatges pel seu nom, [bolo hora] i (nit).
const line = (trips, gigs, id) => tripSteps([...trips].sort(compareTrips), gigs, id).map((s) => (s.kind === "gig" ? `[${s.id} ${s.time}]` : s.kind === "stay" ? `(${s.id})` : s.trip.id)).join(" ");
const own = (trips, gigs) => Object.fromEntries(tripSteps(trips, gigs).filter((s) => s.kind === "trip").map((s) => [s.trip.id, s.own]));
const NO = { time: "", place: "" };

test("l'anada va al pàrquing i la tornada surt de la sala: un sol bolo", () => {
  const t = [trip("anada", null, "g", D, { to: PARK }), trip("tornada", "g", null, D)];
  assert.equal(line(t, [G]), "anada [g 18:00] tornada");
  assert.deepEqual(own(t, [G]), { anada: { time: "", place: "Pàrquing" }, tornada: NO });
});

test("dues anades a hores diferents: el bolo diu la primera arribada", () => {
  const t = [trip("tard", null, "g", D, { departTime: "12:00", arriveTime: "19:30" }), trip("aviat", null, "g", D, { departTime: "13:00", arriveTime: "17:00" }), trip("tornada", "g", null, D)];
  assert.equal(line(t, [G]), "tard aviat [g 17:00] tornada");
  assert.deepEqual(own(t, [G]), { tard: { time: "19:30", place: "" }, aviat: { time: "17:00", place: "" }, tornada: NO });
});

test("una anada del dia abans arriba primer, encara que l'hora sigui més tard", () => {
  const t = [trip("vespre", null, "g", "2031-05-09", { arriveTime: "21:00" }), trip("mati", null, "g", D, { arriveTime: "10:00" })];
  assert.equal(line(t, [G]), "vespre mati [g 21:00]");
});

test("dues tornades, a hores i de llocs diferents", () => {
  const t = [trip("anada", null, "g", D), trip("t1", "g", null, D, { departTime: "23:30" }), trip("t2", "g", null, D2, { departTime: "11:00", from: PARK })];
  assert.equal(line(t, [G]), "anada [g 18:00] t1 t2");
  assert.deepEqual(own(t, [G]), { anada: NO, t1: NO, t2: { time: "", place: "Pàrquing" } });
});

test("només anada, i només tornada", () => {
  assert.equal(line([trip("anada", null, "g", D, { to: PARK })], [G]), "anada [g 18:00]");
  assert.deepEqual(own([trip("anada", null, "g", D, { to: PARK })], [G]).anada, NO);
  assert.equal(line([trip("tornada", "g", null, D)], [G]), "[g 18:00] tornada");
});

test("una tornada sense hora no surt mai abans del bolo", () => {
  const t = [trip("tornada", "g", null, D, { departTime: "00:30" }), trip("anada", null, "g", D, { departTime: "16:00" })];
  assert.equal(line(t, [G]), "anada [g 18:00] tornada");
});

test("una ruta amb dos bolos: cadascun, un cop", () => {
  const H = gig("h", "Olot", D2, { arrival: "17:00" });
  const t = [trip("a", null, "g", D), trip("b", "g", "h", D2), trip("c", "h", null, D2)];
  assert.equal(line(t, [G, H]), "a [g 18:00] b [h 17:00] c");
  // Amb algú que ve de casa directament al segon i algú que marxa després del primer.
  const more = [...t, trip("b2", null, "h", D2, { departTime: "09:00", arriveTime: "12:00" }), trip("a2", "g", null, D, { departTime: "23:55" })];
  assert.equal(line(more, [G, H]), "a [g 18:00] a2 b2 b [h 12:00] c");
  // Des del segon bolo, el primer no hi surt.
  assert.equal(line(t.slice(1), [G, H], "h"), "b [h 17:00] c");
});

test("la nit a l'allotjament, un cop, entre el bolo i la tornada", () => {
  const S = gig("g", "Girona", D, { hotel: HOTEL });
  assert.equal(line([trip("anada", null, "g", D, { to: PARK }), trip("tornada", "g", null, D2)], [S]), "anada [g 18:00] (g) tornada");
  // Amb un viatge fins a l'allotjament i la tornada des d'allà.
  const t = [trip("anada", null, "g", D), trip("dormir", "g", null, D, { departTime: "23:50", arriveTime: "00:30", to: { ...AT_HOTEL, stay: true } }), trip("tornada", "g", null, D2, { from: AT_HOTEL })];
  assert.equal(line(t, [S]), "anada [g 18:00] dormir (g) tornada");
  const s = tripSteps(t, [S]).filter((x) => x.kind === "trip");
  assert.deepEqual(s.map((x) => x.hideEnd), [true, true, true]);
  assert.deepEqual(s.map((x) => x.own), [NO, { time: "00:30", place: "" }, NO]);
  // Sense la nit marcada al full de ruta, el tram diu on va.
  const plain = tripSteps(t, [G]);
  assert.deepEqual(plain.map((x) => x.kind), ["trip", "gig", "trip", "trip"]);
  assert.equal(plain[2].hideEnd, false);
});

test("anar a dormir i tornar l'endemà no són dues tornades", () => {
  const twin = (t, all) => tripWarnings(t, [G], ["Ana"], all).some((w) => w.includes("més d'un viatge"));
  const t = [trip("dormir", "g", null, D, { to: { ...AT_HOTEL, stay: true } }), trip("tornada", "g", null, D2)];
  assert.deepEqual(t.map((x) => twin(x, t)), [false, false]);
  const two = [...t, trip("altra", "g", null, D2)];
  assert.deepEqual(two.map((x) => twin(x, two)), [false, true, true]);
});

test("sense cap viatge, el bolo i la nit igualment; un viatge sense bolo, tal com és", () => {
  assert.equal(line([], [gig("g", "Girona", D, { hotel: HOTEL })], "g"), "[g 18:00] (g)");
  assert.equal(line([], [G]), "");
  const s = tripSteps([trip("sol", null, null, D)], [G]);
  assert.deepEqual(s.map((x) => [x.kind, x.hideEnd]), [["trip", false]]);
});
