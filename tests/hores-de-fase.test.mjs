// Punt 14: com es posen soles les hores de les fases (src/lib/phase-times.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import "./support/app.mjs";

const p = await import("../src/lib/phase-times.ts");
const rs = await import("../src/lib/route-sheet.ts");

test("posar l'inici sense fi hi posa la fi un quart més tard, també de mitjanit", () => {
  assert.equal(p.endFor("20:00", ""), "20:15");
  assert.equal(p.endFor("23:50", ""), "00:05");
  assert.equal(p.endFor("", "21:00"), "21:00"); // treure l'inici no toca la fi
  assert.equal(p.endFor("", ""), "");
});

test("canviar l'inici no mou la fi, tret que la fase passés a durar més de 12 hores", () => {
  assert.equal(p.endFor("19:30", "21:00"), "21:00");
  assert.equal(p.endFor("23:00", "01:00"), "01:00");
  assert.equal(p.endFor("21:30", "21:00"), "21:45");
  assert.equal(p.endFor("08:00", "20:00"), "20:00"); // 12 hores justes
  assert.equal(p.endFor("07:59", "20:00"), "08:14");
});

test("+15' suma un quart cada cop, i sense fi compta des de l'inici", () => {
  let end = "";
  for (const want of ["23:45", "00:00", "00:15"]) assert.equal(end = p.laterEnd("23:30", end), want);
  assert.equal(p.laterEnd("", ""), "");
  assert.equal(p.laterEnd("", "10:50"), "11:05");
});

test("una fase nova comença quan acaba l'última, i tres de seguides s'encadenen", () => {
  const list = [{ phase: "Prova", start: "18:00", end: "19:50" }];
  for (let i = 0; i < 3; i++) list.push({ phase: "", ...p.nextPhaseTimes(list, "") });
  assert.deepEqual(list.slice(1).map((x) => [x.start, x.end]), [["19:50", "20:05"], ["20:05", "20:20"], ["20:20", "20:35"]]);
  assert.deepEqual(p.nextPhaseTimes([{ phase: "Prova", start: "18:00", end: "" }], ""), { start: "18:00", end: "18:15" });
  assert.deepEqual(p.nextPhaseTimes([{ phase: "Prova", start: "18:00", end: "19:00" }, { phase: "Muntatge", start: "", end: "" }], ""), { start: "", end: "" });
  assert.deepEqual(p.nextPhaseTimes([], ""), { start: "", end: "" });
  // La del Concert és l'hora exacta, no la que hi hagi desada a la fila.
  assert.deepEqual(p.nextPhaseTimes([{ phase: "Concert", start: "22:00", end: "" }], "22:30"), { start: "22:30", end: "22:45" });
  assert.deepEqual(p.nextPhaseTimes([{ phase: "Concert", start: "22:00", end: "" }], ""), { start: "", end: "" });
});

const show = (s) => Object.values(p.spanTimes(s)).join("-");
test("a la finestra, la fi segueix l'inici només si no n'hi havia", () => {
  let s = p.openSpan("", "", "start", "18:00");
  assert.equal(show(s), "18:00-18:15");
  s = p.spanStart(s, s.start + 60);
  assert.equal(show(s), "19:00-19:15");
  s = p.spanLater(p.spanLater(s));
  assert.equal(show(s), "19:00-19:45");
  assert.equal(show(p.spanStart(s, s.start - 60)), "18:00-19:45"); // ja és seva: no es mou
});

test("a la finestra, passar-se girant l'inici i tornar enrere no perd la fi", () => {
  let s = p.openSpan("20:00", "21:00", "start", "12:00");
  s = p.spanStart(s, s.start + 120);
  assert.equal(show(s), "22:00-22:15");
  s = p.spanStart(s, s.start - 90);
  assert.equal(show(s), "20:30-21:00");
});

test("a la finestra, obrir i prou no canvia res, i es pot treure cada hora", () => {
  assert.equal(show(p.openSpan("17:00", "", "start", "12:00")), "17:00-");
  assert.equal(show(p.openSpan("17:00", "", "end", "12:00")), "17:00-17:15");
  assert.equal(show(p.openSpan("", "", "end", "22:00")), "-22:00");
  assert.equal(show(p.openSpan("08:00", "23:00", "end", "12:00")), "08:00-23:00"); // ja feia més de 12 hores
  const s = p.spanEnd(p.openSpan("20:00", "21:00", "end", "12:00"), null);
  assert.equal(show(s), "20:00-");
  assert.equal(show(p.spanStart(s, s.start + 30)), "20:30-"); // l'acaben de treure: no torna sola
  assert.equal(show(p.spanStart(p.openSpan("20:00", "21:00", "start", "12:00"), null)), "-21:00");
  assert.equal(show(p.spanStart(p.openSpan("", "", "start", "18:00"), null)), "-");
});

test("una fase amb hora però sense nom encara no compta, i es treu sense preguntar", () => {
  const schedule = [{ phase: "Prova", start: "18:00", end: "" }, { phase: "", start: "19:00", end: "19:15" }];
  assert.deepEqual(rs.rsSectionStats({ schedule }, "schedule", {}), { filled: 1, total: 2 });
  assert.equal(rs.rsItemHasContent("schedule", schedule[0], {}), true);
  assert.equal(rs.rsItemHasContent("schedule", schedule[1], {}), false);
  assert.equal(rs.rsItemHasContent("schedule", { ...schedule[1], notes: "porta 3" }, {}), true);
  assert.deepEqual(rs.stripSectionForDefault("schedule", schedule), [{ phase: "Prova", start: "", end: "" }]);
});
