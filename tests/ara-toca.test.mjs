// «Ara toca»: quan comença i quan s'acaba un bolo per a cadascú, amb els viatges
// comptats com una fase més (tot inventat).
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";

const { LEAD_HOURS, liveGig, nearEvents, pickLive } = await load("lib/now-playing.ts");
const { comingLine, comingUp, nowAndNext } = await load("lib/event-screen.ts");

const at = (s) => new Date(s).getTime(), when = (n) => { const d = new Date(n), p = (x) => String(x).padStart(2, "0"); return `${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const bolo = (over = {}, phases = [["Prova de so", "19:00", "20:00"], ["Concert", "23:00", "00:30"]]) => ({
  id: "b", date: "2031-05-10", time: "", exactTime: "", status: "confirmat", kind: "bolo", venue: "Sala", city: "Girona", address: "", bandId: "g",
  routeSheet: { schedule: phases.map(([phase, start, end = ""]) => ({ phase, start, end })) }, ...over,
});
const lloc = (name) => ({ name, address: name + ", 1", city: "Olot" });
const cotxe = (id, departTime, over = {}) => ({ id, mode: "cotxe", name: "", driver: "", departDate: "2031-05-10", departTime, arriveTime: "", notes: "", seats: 5, seating: [], km: 10, minutes: 60, kmSource: "ruta", kmKey: "", from: lloc("Plaça " + id), ...over });
const anada = (transports, assignments = {}, over = {}) => ({ id: "a", bandId: "g", date: "2031-05-10", arriveDate: "2031-05-10", fromConcertId: null, toConcertId: "b", from: lloc("Local"), to: lloc("Sala"), departTime: "", arriveTime: "", transports, assignments, published: true, ...over });
const tornada = (transports, assignments = {}, over = {}) => anada(transports, assignments, { id: "t", fromConcertId: "b", toConcertId: null, to: lloc("Local"), date: "2031-05-11", arriveDate: "2031-05-11", ...over });
const live = (trips = [], me = "", c = bolo()) => liveGig(c, { trips, concerts: [] }, me);
const span = (g) => g && [when(g.from), when(g.to)];

test("sense viatge: quatre hores abans de la primera fase, fins que s'acaba l'última", () => {
  assert.equal(LEAD_HOURS, 4);
  const g = live();
  assert.deepEqual(span(g), ["10 15:00", "11 00:30"]);
  const on = (s) => nowAndNext(g, at(s)).live;
  assert.deepEqual([on("2031-05-10T14:59:59"), on("2031-05-10T15:00:00"), on("2031-05-11T00:29:59"), on("2031-05-11T00:30:00")], [false, true, true, false], "just quan comença i just quan acaba");
  const c = comingUp(g, at("2031-05-10T15:00:00"));
  assert.deepEqual([c.now, c.next, comingLine(c)], ["", "Prova de so", "D'aquí a 4 h, a les 19:00"]);
});

test("quan no se sap com s'acaba: a mitjanit o, si ja hi ha començat passada, dues hores després", () => {
  assert.deepEqual(span(live([], "", bolo({}, [["Concert", "22:00"]]))), ["10 18:00", "11 00:00"]);
  assert.deepEqual(span(live([], "", bolo({}, [["Concert", "00:30"]]))), ["10 20:30", "11 02:30"]);
  assert.deepEqual(span(live([], "", bolo({ exactTime: "21:30" }, []))), ["10 17:30", "11 00:00"], "sense horaris, l'hora del bolo");
  assert.equal(live([], "", bolo({}, [])), null, "sense cap hora, res");
  assert.equal(live([], "", bolo({ time: "22:00" }, [])), null, "«Vespre» no és una hora");
  assert.equal(live([], "", bolo({ status: "cancel·lat" })), null, "un bolo cancel·lat, tampoc");
});

test("dos vehicles a hores diferents: cadascú, el seu; qui no en té, el primer que surt", () => {
  const trips = [anada([cotxe("x", "16:00"), cotxe("y", "17:30")], { Ana: "x", Biel: "y", Cel: "compte" })];
  assert.deepEqual(["Ana", "Biel", "Cel", ""].map((n) => span(live(trips, n))[0]), ["10 12:00", "10 13:30", "10 12:00", "10 12:00"]);
  const c = comingUp(live(trips, "biel"), at("2031-05-10T14:00:00"));
  assert.deepEqual([c.next, c.time, c.from.name], ["Viatge d'anada", "17:30", "Plaça y"], "encara que el nom sigui en minúscules");
  assert.deepEqual(live(trips, "Biel").phases.map((p) => p.name), ["Viatge d'anada", "Prova de so", "Concert"]);
  const moved = [anada(trips[0].transports, { Biel: "x" })];
  assert.equal(span(live(moved, "Biel"))[0], "10 12:00", "si el canvien de vehicle, canvia");
});

test("un viatge que surt el dia abans compta des d'allà", () => {
  const g = live([anada([cotxe("x", "20:00", { departDate: "2031-05-09" })], {}, { date: "2031-05-09", arriveDate: "2031-05-09" })]);
  assert.equal(span(g)[0], "09 16:00");
  const c = comingUp(g, at("2031-05-09T20:30:00"));
  assert.deepEqual([c.now, comingLine(c)], ["Viatge d'anada", "D'aquí a 22 h 30 min, prova de so"]);
  assert.equal(span(live([anada([cotxe("x", "01:00", { departDate: "2031-05-10" })])]))[0], "09 21:00", "la una de la matinada del 10 és del 10");
});

test("amb tornada, fins que s'arriba", () => {
  const go = anada([cotxe("x", "16:00", { minutes: 45 })]);
  const back = (cars, who = {}) => [go, tornada(cars, who)], day = { departDate: "2031-05-11" };
  const two = [cotxe("p", "01:00", { ...day, minutes: 50 }), cotxe("q", "01:30", { ...day, minutes: 60, stops: [{ id: "s", kind: "rest", minutes: 20, people: [], place: lloc("Bar") }] })];
  assert.deepEqual(["Ana", "Biel", ""].map((n) => span(live(back(two, { Ana: "p", Biel: "q" }), n))[1]), ["11 01:50", "11 02:50", "11 02:50"], "el seu; sense vehicle, l'últim que arriba");
  assert.equal(span(live(back([cotxe("p", "01:00", { ...day, minutes: null })])))[1], "11 01:45", "sense durada, la de l'anada");
  assert.equal(span(live([tornada([cotxe("p", "01:00", { ...day, minutes: null })])]))[1], "11 01:00", "si no se sap res, quan se surt");
  assert.equal(span(live(back([cotxe("p", "01:00", { ...day, arriveTime: "03:15" })])))[1], "11 03:15", "l'hora escrita mana");
  const c = comingUp(live(back(two), ""), at("2031-05-11T02:20:00"));
  assert.deepEqual([c.now, comingLine(c)], ["Viatge de tornada", "D'aquí a 30 min, arribada"]);
  assert.equal(span(live([anada([cotxe("z", "01:00", day)], {}, { id: "s", fromConcertId: "b", toConcertId: "c2" })]))[1], "11 00:30", "anar cap a un altre bolo no és la tornada");
});

test("dos bolos alhora: el que té la pròxima fase més a prop, i es diu que n'hi ha un altre", () => {
  const a = { id: "a", live: live() }, b = { id: "b", live: live([], "", bolo({}, [["Muntatge", "18:00", "18:30"], ["Concert", "22:00", "23:30"]])) };
  const pick = (s) => { const r = pickLive([a, b], at(s)); return r && [r.gig.id, r.others]; };
  assert.deepEqual([pick("2031-05-10T13:00:00"), pick("2031-05-10T14:30:00"), pick("2031-05-10T17:00:00"), pick("2031-05-10T18:45:00"), pick("2031-05-11T00:10:00"), pick("2031-05-11T00:30:00")],
    [null, ["b", 0], ["b", 1], ["a", 1], ["a", 0], null]);
});

test("un assaig o una reunió també: des de quatre hores abans fins que s'acaba", () => {
  const assaig = { id: "as", bandId: "g", date: "2031-05-10", kind: "assaig", status: "confirmat", exactTime: "18:30", routeSheet: { schedule: [{ phase: "Assaig", start: "18:30", end: "20:30" }] } };
  const on = (c, h) => !!pickLive([{ live: liveGig(c, { trips: [], concerts: [] }, "") }], new Date("2031-05-10T" + h).getTime());
  assert.deepEqual(["14:29", "14:30", "19:00", "20:31"].map((h) => on(assaig, h)), [false, true, true, false]);
  assert.equal(on({ ...assaig, kind: "reunio", routeSheet: null }, "15:00"), true);
});

test("a l'Inici s'hi miren tots els tipus d'aquests dies, menys els cancel·lats i els d'altres grups", () => {
  const e = (id, x = {}) => ({ id, bandId: "g", date: "2031-05-10", kind: "bolo", status: "confirmat", ...x });
  const list = [e("bolo"), e("assaig", { kind: "assaig" }), e("reunio", { kind: "reunio" }), e("premsa", { kind: "premsa" }), e("no", { status: "cancel·lat" }), e("altre", { bandId: "h" }), e("lluny", { date: "2031-06-10" })];
  assert.deepEqual(nearEvents(list, "g", "2031-05-10").map((c) => c.id), ["bolo", "assaig", "reunio", "premsa"]);
});
