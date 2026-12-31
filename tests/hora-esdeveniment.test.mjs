// Punt 42: l'hora que es veu d'un esdeveniment surt dels horaris (src/lib/event-hour.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import "./support/app.mjs";

const h = await import("../src/lib/event-hour.ts");
const rs = await import("../src/lib/route-sheet.ts");
const { mergePromoterSheet } = await import("../src/lib/share-merge.ts");
const { eventMoments } = await import("../src/lib/event-screen.ts");

const ph = (phase, start = "", more = {}) => ({ phase, start, end: "", ...more });
const lit = { highlight: true };
const gig = (schedule, more = {}) => ({ kind: "bolo", time: "20:30", exactTime: "", routeSheet: schedule && { schedule }, ...more });

test("es veu la primera fase ressaltada amb hora; si no n'hi ha, la de «Concert»; si no, cap", () => {
  const day = [ph("Concert", "", lit), ph("Prova de so", "18:00", lit), ph("Dinar", "14:00")];
  assert.equal(h.shownHour(gig(day, { exactTime: "22:00" })), "18:00");
  assert.equal(h.shownHour(gig([ph("Prova de so", "18:00"), ph("Concert")], { exactTime: "22:00" })), "22:00");
  assert.equal(h.shownHour(gig([ph("Prova de so", "", lit), ph("Concert")], { exactTime: "22:00" })), "22:00"); // ressaltada sense hora
  assert.equal(h.shownHour(gig([ph("", "17:00", lit)], { exactTime: "22:00" })), "22:00"); // sense nom, no surt enlloc
  assert.equal(h.shownHour(gig(null, { exactTime: "22:00" })), "22:00");
  assert.equal(h.shownHour(gig([ph("Prova de so", "18:00")])), "");
  assert.equal(h.shownHour(gig(null)), "");
});

test("les fases de matinada compten com a finals del dia", () => {
  assert.equal(h.shownHour(gig([ph("Ball", "01:00", lit), ph("Concert", "", lit)], { exactTime: "23:00" })), "23:00");
  assert.equal(h.shownHour(gig([ph("Ball", "01:00", lit), ph("Final", "03:00", lit)])), "01:00");
});

test("«Concert» conserva la seva hora encara que se'n vegi una altra", () => {
  const c = gig([ph("Prova de so", "18:00", lit), ph("Concert")], { exactTime: "22:00" });
  assert.deepEqual(h.liveSchedule(c.routeSheet.schedule, c).map((p) => p.start), ["18:00", "22:00"]);
});

test("l'hora que només diu el tram del dia no surt com a exacta", () => {
  const start = (time, d) => rs.defaultRouteSheet({ time }, d).schedule.find((p) => p.phase === "Concert").start;
  for (const time of ["20:30", "02:00", "20:00", "21:00", ""]) assert.equal(start(time), "");
  // Els bolos importats d'abans hi porten la de veritat: es continua veient.
  assert.deepEqual([start("22:30"), start("23:00", { schedule: [ph("Concert")] })], ["22:30", "23:00"]);
  assert.equal(h.withMainStart([ph("Concert", "20:30")], gig(null))[0].start, "");
  assert.equal(h.shownHour(gig([ph("Concert", "20:30", lit)])), "");
  // Una de desada fa temps que algú va escriure es continua veient als horaris.
  assert.equal(h.withMainStart([ph("Concert", "22:00")], gig(null, { time: "22:00" }))[0].start, "22:00");
});

test("una hora exacta desada sense fase «Concert» surt als horaris, al seu lloc i un sol cop", () => {
  const c = { kind: "bolo", exactTime: "22:00" };
  assert.deepEqual(h.liveSchedule([ph("Sopar", "21:00"), ph("Ball", "01:00")], c).map((p) => p.phase), ["Sopar", "Concert", "Ball"]);
  assert.deepEqual(h.liveSchedule([ph("Arribada"), ph("Muntatge")], c).map((p) => p.phase), ["Arribada", "Muntatge", "Concert"]);
  assert.deepEqual(h.liveSchedule([ph("Actuació", "22:00")], c).map((p) => p.phase), ["Actuació"]);
});

test("un assaig o una reunió surt als horaris amb el seu nom, ressaltat", () => {
  for (const [kind, name] of [["assaig", "Assaig"], ["reunio", "Reunió"], ["premsa", "Premsa"], ["altre", "Inici"]]) {
    const c = { kind, time: "18:30", exactTime: "18:30", date: "2031-05-10" };
    assert.deepEqual(eventMoments(c).map((m) => [m.name, m.time, m.hl]), [[name, "18:30", true]]);
    const form = h.editSchedule(rs.normalizeRouteSheet(null, c).schedule, c), at = h.mainPhaseIndex(form, c);
    assert.deepEqual([form[at].phase, form[at].highlight, h.mainStart(form[at], c)], [name, true, "18:30"]);
    assert.equal(form.some((p) => p.phase === "Concert"), false);
    // I s'hi pot canviar.
    assert.equal(h.patchPhase(form, at, { start: "19:00" }, c).exactTime, "19:00");
  }
});

test("si es canvia el tipus d'esdeveniment, la fase en pren el nom", () => {
  const saved = [ph("Assaig", "", { ...lit, main: true })];
  assert.deepEqual(h.liveSchedule(saved, { kind: "bolo", exactTime: "19:00" }), [{ phase: "Concert", start: "19:00", end: "", main: true }]);
  assert.equal(h.liveSchedule(saved, { kind: "reunio", exactTime: "19:00" })[0].phase, "Reunió");
  assert.equal(h.liveSchedule([ph("Assaig", "10:00"), ph("Concert")], { kind: "bolo", exactTime: "22:00" })[0].phase, "Assaig"); // un bolo pot tenir-ne un
});

test("al formulari, canviar el nom de la fase no perd l'hora, i canviar l'hora no toca les altres", () => {
  const c = { kind: "bolo", time: "20:30", exactTime: "22:00" };
  const list = h.editSchedule([ph("Prova de so", "18:00", lit), ph("Concert", "21:00")], c);
  assert.deepEqual(list[1], { phase: "Concert", start: "", end: "", main: true }); // l'hora vella no hi queda
  const named = h.patchPhase(list, 1, { phase: "Actuació" }, c);
  assert.equal(named.exactTime, undefined);
  assert.equal(h.shownHour({ ...c, routeSheet: { schedule: [ph("Prova de so", "18:00"), named.schedule[1]] } }), "22:00");
  assert.deepEqual(h.liveSchedule(named.schedule, c).map((p) => [p.phase, p.start]), [["Prova de so", "18:00"], ["Actuació", "22:00"]]);
  const later = h.patchPhase(named.schedule, 1, { start: "22:30" }, c);
  assert.deepEqual([later.exactTime, later.schedule[0].start, later.schedule[1].start], ["22:30", "18:00", ""]);
  assert.equal(h.patchPhase(list, 0, { start: "18:30" }, c).exactTime, undefined);
  assert.equal(h.patchPhase(list, 1, { start: "" }, c).exactTime, ""); // buidar-la, també
  // Una fase nova a qui es posa «Concert» passa a ser la de l'esdeveniment, amb la seva hora.
  const fresh = h.patchPhase([ph("Prova", "18:00"), ph("Concer", "23:00")], 1, { phase: "Concert" }, { kind: "bolo", exactTime: "" });
  assert.deepEqual([fresh.exactTime, fresh.schedule[1].start, fresh.schedule[1].main], ["23:00", "", true]);
});

test("el promotor no perd la fase de l'esdeveniment en canviar-li el nom, ni se la pot assignar", () => {
  const cur = { ...rs.normalizeRouteSheet(null, {}), schedule: [ph("Prova", "18:00"), ph("Concert")] };
  const next = mergePromoterSheet(cur, { schedule: [ph("Prova", "18:00", { main: true }), ph("Actuació")] }, ["schedule"]).schedule;
  assert.deepEqual(next.map((p) => !!p.main), [false, true]);
  assert.deepEqual(mergePromoterSheet(cur, { schedule: cur.schedule }, ["schedule"]).schedule, cur.schedule); // sense canvis, igual
});
