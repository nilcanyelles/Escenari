// Els càlculs del selector de data i hora (src/lib/wheel.ts).
import test from "node:test";
import assert from "node:assert/strict";
import "./support/app.mjs";

const w = await import("../src/lib/wheel.ts");
const at = (d, t) => w.wheelState(d, t);
const show = (s) => `${w.dayIso(s.day)} ${w.timeOf(s)}`;

test("passar de 59 a 00 puja una hora, i de 00 a 59 en baixa una", () => {
  assert.equal(show(w.stepMinutes(at("2027-03-13", "18:59"), 1)), "2027-03-13 19:00");
  assert.equal(show(w.stepMinutes(at("2027-03-13", "18:00"), -1)), "2027-03-13 17:59");
});

test("passar de les 23 a les 00 va a l'endemà, i a la inversa", () => {
  assert.equal(show(w.stepMinutes(at("2027-12-31", "23:59"), 1)), "2028-01-01 00:00");
  assert.equal(show(w.stepMinutes(at("2027-12-31", "23:30"), 60)), "2028-01-01 00:30");
  assert.equal(show(w.stepMinutes(at("2028-01-01", "00:10"), -60)), "2027-12-31 23:10");
});

test("moltes voltes seguides, fila a fila, no perden cap minut ni cap dia", () => {
  let s = at("2027-03-27", "10:07"); // passa pel canvi d'hora del 28 de març
  for (let i = 0; i < 4000; i++) s = w.stepMinutes(s, 1);
  assert.equal(show(s), "2027-03-30 04:47");
  for (let i = 0; i < 400; i++) s = w.stepMinutes(s, -10);
  assert.equal(show(s), "2027-03-27 10:07");
});

test("canviar de mes no surt mai del mes", () => {
  assert.equal(show(w.stepMonths(at("2027-01-31", "09:00"), 1)), "2027-02-28 09:00");
  assert.equal(show(w.stepMonths(at("2028-02-29", "09:00"), 12)), "2029-02-28 09:00");
  assert.equal(show(w.stepMonths(at("2027-01-15", "09:00"), -1)), "2026-12-15 09:00");
  assert.equal(show(w.stepDays(at("2027-02-28", "09:00"), 1)), "2027-03-01 09:00");
});

test("una casella buida proposa una hora en punt", () => {
  assert.equal(w.roundHour(""), "12:00");
  assert.equal(w.roundHour("20:30"), "20:00");
  assert.equal(w.roundHour("23:15", 1), "00:00");
});
