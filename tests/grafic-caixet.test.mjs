// El gràfic del repartiment: tot el caixet, amb les despeses i la comissió, i si quadra o no.
import test from "node:test";
import assert from "node:assert/strict";
import "./support/app.mjs";

const { feeParts, feePercent } = await import("../src/lib/fee-chart.ts");
const { computePayouts } = await import("../src/lib/payouts.ts");
const none = { agencia: 0, grup: 0, ambdos: 0, altre: 0 };

test("amb els comptes de l'app, els trossos sumen el caixet sencer", () => {
  const band = { members: [{ name: "Laia" }, { name: "Pau" }, { name: "Mar" }], crew: [] };
  const txs = [["ambdos", 100], ["grup", 55], ["agencia", 40], ["altre", 500]].map(([paidBy, amount], i) => ({ id: "t" + i, category: "x", amount, paidBy }));
  const p = computePayouts({ attendance: {}, substitutes: {}, amount: 1500, agencyPct: 20 }, band, txs);
  const { Agència: commission, ...rest } = p.payouts;
  const f = feeParts({ fee: 1500, expenses: p.expenses, commission, people: Object.values(rest) });
  assert.deepEqual(f, { expenses: 155, commission: 280, people: 1065, left: 0, over: 0, whole: 1500 });
});

test("sense repartiment desat, tothom cobra el mateix encara que el grup en tingués un de predeterminat", () => {
  const band = { members: [{ name: "Laia" }, { name: "Pau" }], crew: [{ name: "Mar" }], defaultPayoutSplit: { Laia: 70, Pau: 20, Mar: 10, Agència: 5 } };
  const p = computePayouts({ attendance: {}, substitutes: {}, amount: 1000 }, band, []);
  assert.deepEqual(p.payouts, { Laia: 266.67, Pau: 266.67, Mar: 266.66, Agència: 200 });
  const saved = computePayouts({ attendance: {}, substitutes: {}, amount: 1000, payouts: { Laia: 500, Pau: 300 } }, band, []);
  assert.deepEqual(saved.payouts, { Laia: 500, Pau: 300, Agència: 200 });
});

test("si queden diners, surten com a «Per repartir»; si en passen, s'avisa", () => {
  assert.equal(feeParts({ fee: 1000, expenses: none, commission: 200, people: [300, 300.5] }).left, 199.5);
  const f = feeParts({ fee: 1000, expenses: { ...none, grup: 900 }, commission: 200, people: [] });
  assert.equal(f.over, 100);
  assert.equal(f.whole, 1100);
});

test("un cèntim d'arrodoniment no és ni de més ni de menys", () => {
  for (const people of [[333.33, 333.33, 333.33], [333.34, 333.34, 333.33]]) {
    const f = feeParts({ fee: 1000, expenses: none, commission: 0, people });
    assert.equal(f.left + f.over, 0);
  }
});

test("percentatges sobre el caixet, amb coma", () => {
  assert.equal(feePercent(155, 1500), "10,3 %");
  assert.equal(feePercent(300, 1500), "20 %");
  assert.equal(feePercent(10, 0), "");
});
