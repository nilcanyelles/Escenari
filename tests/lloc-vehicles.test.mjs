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

test("canviar el nom de l'actuació als valors per defecte es veu als llocs del bolo", async () => {
  const { renameLloc, llocIcon, gigSpot } = await import("../src/lib/route-sheet.ts");
  const { eventPlaces } = await import("../src/lib/event-screen.ts");
  const base = defaultRouteSheet({});
  const own = stripSectionForDefault("lloc", base.lloc.map((it, i) => (i === 0 ? { ...renameLloc(it, "Plaça"), icon: "music" } : i === 1 ? renameLloc(it, "Càrrega") : it)));
  const rs = normalizeRouteSheet(null, {}, { lloc: own });
  assert.deepEqual(gigSpot(rs.lloc), { name: "Plaça", icon: "music" });
  assert.equal(llocIcon(rs.lloc[1]), "load"); // el nom ja no diu què és, però la icona es queda
  const [gig] = eventPlaces({ id: "a", date: "2031-05-10", venue: "Sala Prova", city: "Vic", kind: "bolo", routeSheet: rs });
  assert.deepEqual([gig.label, gig.icon, gig.name], ["Plaça", "music", "Sala Prova"]);
  // Sense canviar res, tot surt com sempre, i una icona que no existeix no compta.
  assert.deepEqual(gigSpot(normalizeRouteSheet(null, {}).lloc), { name: "", icon: "gig" });
  assert.deepEqual(stripSectionForDefault("lloc", [{ label: "Descàrrega", value: "", icon: "load" }]), [{ label: "Descàrrega", value: "" }]);
  assert.equal(llocIcon({ label: "Porta", value: "", icon: "constructor" }), "dot");
});

test("el color d'un lloc va amb la icona a tot arreu i als valors del grup", async () => {
  const { LLOC_COLORS, LLOC_ICONS, llocColor, llocIcon, gigSpot } = await import("../src/lib/route-sheet.ts");
  const { routeSheetSpots, routeSheetLloc } = await import("../src/lib/trips-data.ts");
  const { eventPlaces } = await import("../src/lib/event-screen.ts");
  const base = normalizeRouteSheet(null, {});
  const lloc = base.lloc.map((it, i) => (i === 0 ? { ...it, color: "rosa" } : i === 1 ? { ...it, icon: "meetup", color: "blau", address: "Carrer Major 1, Vilaclara" } : it));
  // Els bolos nous del grup ja el porten, i un color que no existeix no compta.
  const kept = stripSectionForDefault("lloc", lloc);
  assert.deepEqual(kept.slice(0, 2), [{ label: "Actuació", value: "", color: "rosa" }, { label: "Descàrrega", value: "", icon: "meetup", color: "blau" }]);
  assert.equal(defaultRouteSheet({}, { lloc: kept }).lloc[1].color, "blau");
  assert.equal(llocColor({ color: "constructor" }), undefined);
  assert.deepEqual(stripSectionForDefault("lloc", [{ label: "Porta", value: "", color: "negre" }]), [{ label: "Porta", value: "" }]);
  // El mateix a la pantalla de l'esdeveniment, als viatges i a l'actuació.
  const rs = { ...base, lloc };
  assert.deepEqual(gigSpot(rs.lloc), { name: "", icon: "gig", color: "rosa" });
  assert.deepEqual(eventPlaces({ kind: "bolo", venue: "Sala Prova", city: "Vilaclara", routeSheet: rs }).map((p) => [p.icon, p.color]), [["gig", "rosa"], ["meetup", "blau"]]);
  assert.deepEqual(routeSheetSpots(rs).map((p) => [p.icon, p.color]), [["meetup", "blau"]]);
  assert.deepEqual(routeSheetLloc(rs, null, "bolo").map((p) => p.color), ["blau", undefined]);
  // Qui tenia la bandera la conserva, amb el seu nom, i les fletxes són el punt de trobada.
  assert.equal(llocIcon({ label: "Porta", value: "", icon: "flag" }), "flag");
  assert.deepEqual([LLOC_ICONS.flag, LLOC_ICONS.meetup, Object.keys(LLOC_COLORS).length], ["Bandera", "Punt de trobada", 8]);
});
