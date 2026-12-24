// El Pàrquing i el Número de vehicles fan un sol bloc (packLloc, a src/lib/route-sheet.ts).
import test from "node:test";
import assert from "node:assert/strict";
import "./support/app.mjs";

const { normalizeRouteSheet, packLloc, parkingInfo, stripSectionForDefault, defaultRouteSheet } = await import("../src/lib/route-sheet.ts");
const names = (rs) => rs.lloc.map((it) => it.label);
const sheet = (lloc, extra = {}) => normalizeRouteSheet({ lloc, contacts: [], schedule: [], hospitalitat: [], tecnic: [], ...extra }, {});

test("un bolo antic amb número però sense pàrquing mostra el bloc sencer", () => {
  const rs = sheet([{ label: "Adreça", value: "" }, { label: "Número de vehicles", value: "2", plates: "1234ABC" }, { label: "Camerinos", value: "" }]);
  assert.deepEqual(names(rs), ["Actuació", "Pàrquing", "Número de vehicles", "Camerinos"]);
  assert.equal(rs.lloc[2].value, "2");
  assert.deepEqual(parkingInfo(rs.lloc), { count: "2 vehicles", plates: ["1234ABC"] });
});

test("sense pàrquing ni res escrit, no surt cap dels dos", () => {
  const rs = sheet([{ label: "Actuació", value: "" }, { label: "Número de vehicles", value: "", plates: "" }], { removedDefaults: { lloc: ["Pàrquing"] } });
  assert.deepEqual(names(rs), ["Actuació"]);
});

test("el número no es pot haver tret tot sol: torna amb el pàrquing, just a sota", () => {
  const rs = sheet([{ label: "Parking", value: "", address: "Carrer Nou, 1" }, { label: "Actuació", value: "" }], { removedDefaults: { lloc: ["Número de vehicles"] } });
  assert.deepEqual(names(rs), ["Pàrquing", "Número de vehicles", "Actuació"]);
  assert.equal(rs.lloc[0].address, "Carrer Nou, 1");
});

test("canviar el nom al pàrquing no el separa dels vehicles, ni als bolos nous", () => {
  const rs = sheet([{ label: "Actuació", value: "" }, { label: "Pàrquing", value: "" }, { label: "Número de vehicles", value: "3" }]);
  const renamed = packLloc(rs.lloc.map((it) => (it.parking ? { ...it, label: "Aparcament furgos" } : it)));
  assert.deepEqual(renamed.map((it) => it.label), ["Actuació", "Aparcament furgos", "Número de vehicles"]);
  assert.equal(parkingInfo(renamed).count, "3 vehicles");
  const fresh = defaultRouteSheet({}, { lloc: stripSectionForDefault("lloc", renamed) });
  assert.deepEqual(names(normalizeRouteSheet(fresh, {})), ["Actuació", "Aparcament furgos", "Número de vehicles"]);
});

test("normalitzar dues vegades dona el mateix", () => {
  const once = sheet([{ label: "Pàrquing", value: "" }, { label: "Actuació", value: "" }, { label: "Número de vehicles", value: "1" }]);
  assert.deepEqual(normalizeRouteSheet(JSON.parse(JSON.stringify(once)), {}), JSON.parse(JSON.stringify(once)));
  assert.equal(parkingInfo(once.lloc).count, "1 vehicle");
});
