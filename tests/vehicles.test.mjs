// Els vehicles del grup: un sol camp per al model i el color, i els d'abans no perden res.
import test from "node:test";
import assert from "node:assert/strict";
import "./support/app.mjs";

const { vehicleName, vehicleLine, vehicleIcon, cleanSeats } = await import("../src/lib/vehicles.ts");

test("els vehicles d'abans, amb el color a part, es diuen igual que els nous", () => {
  assert.equal(vehicleName({ type: "Camió", brand: "Mercedes", color: "Blau" }), "Mercedes Blau");
  assert.equal(vehicleName({ type: "Furgoneta", brand: "", color: "blanca" }), "Furgoneta blanca");
  assert.equal(vehicleName({ type: "", brand: "Renault Trafic blanca", color: "" }), "Renault Trafic blanca");
  assert.equal(vehicleName({ plate: "1234 ABC" }), "Vehicle");
  // Als viatges ja desats hi ha aquest text: no pot canviar.
  assert.equal(vehicleLine({ type: "Camió", brand: "Mercedes", color: "Blau", plate: "0000 BBB" }), "Mercedes · Blau · 0000 BBB");
});

test("la icona surt de les places o del nom", () => {
  assert.deepEqual([{ type: "Cotxe" }, { type: "Camió", seats: 3 }, { brand: "Seat Ibiza", seats: 5 }, { brand: "Trafic", seats: 9 }, { brand: "Autocar" }, { seats: 55 }, {}].map(vehicleIcon), ["car", "van", "car", "van", "bus", "bus", "van"]);
});

test("unes places que no tenen sentit no es desen", () => {
  assert.deepEqual([9, 1, 60, 0, -3, 61, 4.5, "9", null].map(cleanSeats), [9, 1, 60, undefined, undefined, undefined, undefined, undefined, undefined]);
});
