// El mapa dels viatges: la ruta omple la zona lliure i, entre dos llocs, es veuen tots dos.
import test from "node:test";
import assert from "node:assert/strict";
import "./support/app.mjs";

const { around, cameraFor, evenInsets, fitAround, growInsets, onScreen, smooth } = await import("../src/lib/map-camera.ts");
const VIC = [2.25, 41.93], GIRONA = [2.82, 41.98], TARRAGONA = [1.25, 41.12];
const inside = (p, size, m) => p[0] >= m - 0.01 && p[1] >= m - 0.01 && p[0] <= size.width - m + 0.01 && p[1] <= size.height - m + 0.01;

test("al mòbil, la ruta ocupa tota l'amplada amb el marge just, i els punts hi són sencers", () => {
  const size = { width: 340, height: 300 };
  const { camera, insets } = fitAround({ pins: [VIC, GIRONA], path: [], size, edge: evenInsets(22), panels: [], buttons: [], maxZoom: 13 });
  const [a, b] = [VIC, GIRONA].map((p) => onScreen(p, camera, size, insets));
  assert.ok(inside(a, size, 22) && inside(b, size, 22));
  assert.ok(Math.abs(b[0] - a[0] - (340 - 44)) < 0.5);
});

test("una ruta molt curta no s'apropa més del límit", () => {
  const { camera } = fitAround({ pins: [GIRONA, [2.821, 41.981]], path: [], size: { width: 340, height: 300 }, edge: evenInsets(22), panels: [], buttons: [], maxZoom: 13 });
  assert.equal(camera.zoom, 13);
});

test("la ruta no passa per sota de la llegenda, i cap punt no queda sota un botó", () => {
  const size = { width: 360, height: 740 }, legend = { left: 10, top: 390, right: 160, bottom: 730 }, close = { left: 10, top: 10, right: 40, bottom: 40 };
  const path = Array.from({ length: 200 }, (_, i) => [TARRAGONA[0] + ((GIRONA[0] - TARRAGONA[0]) * i) / 199, TARRAGONA[1] + ((GIRONA[1] - TARRAGONA[1]) * i) / 199]);
  for (const pins of [[TARRAGONA, GIRONA], [[1.25, 41.98], [2.82, 41.12]]]) {
    const line = pins[0] === TARRAGONA ? path : [];
    const { camera, insets } = fitAround({ pins, path: line, size, edge: evenInsets(26), panels: [legend], buttons: [close], maxZoom: 13 });
    for (const p of [...pins, ...line]) {
      const [x, y] = onScreen(p, camera, size, insets);
      assert.ok(inside([x, y], size, 26));
      assert.ok(!(x < legend.right + 17 && y > legend.top - 17), "a sota de la llegenda");
      assert.ok(!(pins.includes(p) && x < close.right + 17 && y < close.bottom + 17), "a sota del botó");
    }
  }
});

test("a mig camí entre dos llocs, es veuen tots dos a la zona lliure", () => {
  const size = { width: 360, height: 740 }, legend = { left: 10, top: 390, right: 160, bottom: 730 };
  const place = (at) => fitAround({ pins: [at], path: around(at), size, edge: evenInsets(30), panels: [legend], buttons: [], maxZoom: 18 });
  const { insets, camera } = place(GIRONA);
  assert.deepEqual(place(VIC).insets, insets);
  const both = cameraFor([VIC, GIRONA], size, growInsets(insets, 24), 18);
  assert.ok(both.zoom < camera.zoom);
  for (const p of [VIC, GIRONA]) {
    const [x, y] = onScreen(p, both, size, insets);
    assert.ok(x > insets.left && x < size.width - insets.right && y > insets.top && y < size.height - insets.bottom);
  }
});

test("un mapa que encara no té mida no fa cap número impossible", () => {
  const { camera } = fitAround({ pins: [VIC, GIRONA], path: [], size: { width: 0, height: 0 }, edge: evenInsets(22), panels: [], buttons: [], maxZoom: 13 });
  assert.ok(Number.isFinite(camera.zoom) && camera.center.every(Number.isFinite));
});

test("el moviment no va mai enrere ni frena pel mig", () => {
  assert.ok(Math.abs(smooth(0)) < 1e-9 && Math.abs(smooth(1) - 1) < 1e-9);
  const speed = (t) => smooth(t + 0.01) - smooth(t);
  for (let t = 0; t < 0.48; t += 0.02) assert.ok(speed(t + 0.02) > speed(t));
});
