// L'hora de la pantalla de l'esdeveniment, posada a l'hora amb el servidor.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";
const { clockOffset, toNextMinute } = await load("lib/real-time.ts");

test("mana la resposta més ràpida, comptant la meitat del camí", () => {
  // El rellotge de qui mira va 12 s endarrere.
  assert.equal(clockOffset([{ sent: 1000, got: 1900, server: 13900 }, { sent: 2000, got: 2100, server: 14050 }]), 12000);
  assert.equal(clockOffset([]), null);
  assert.equal(clockOffset([{ sent: 0, got: 9000, server: 5 }, { sent: 0, got: 10, server: NaN }]), null);
});
test("l'hora canvia just amb el minut", () => {
  assert.equal(toNextMinute(new Date("2031-05-10T19:20:59.500").getTime()), 500);
  assert.equal(toNextMinute(new Date("2031-05-10T19:20:00").getTime()), 60000);
});
