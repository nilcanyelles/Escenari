// El mapa dels viatges: la ruta omple la zona lliure i, entre dos llocs, es veuen tots dos.
import test from "node:test";
import assert from "node:assert/strict";
import "./support/app.mjs";

const { around, cameraFor, evenInsets, fitAround, FLY_MS, growInsets, insetsAbove, NEAR_MS, PHONE_ZOOM, onScreen, planMove, smooth, straightPath } = await import("../src/lib/map-camera.ts");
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
  const both = cameraFor([VIC, GIRONA], size, growInsets(insets, -14), 18);
  assert.ok(both.zoom < camera.zoom);
  for (const p of [VIC, GIRONA]) {
    const [x, y] = onScreen(p, both, size, insets);
    assert.ok(inside([x, y], size, 15) && !(x < legend.right + 3 && y > legend.top - 3));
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

// Un lloc a uns quants quilòmetres, en una direcció.
const away = (km, deg) => { const a = (deg * Math.PI) / 180, dy = km / 111.32; return [GIRONA[0] + (dy * Math.cos(a)) / Math.cos((GIRONA[1] * Math.PI) / 180), GIRONA[1] + dy * Math.sin(a)]; };
const SMALL = { phone: true, size: { width: 340, height: 300 }, panels: [] }, BIG = { phone: true, size: { width: 360, height: 740 }, panels: [{ left: 10, top: 390, right: 160, bottom: 730 }] }, DESK = { size: { width: 1100, height: 700 }, panels: [{ left: 10, top: 420, right: 230, bottom: 690 }] };
// Al mòbil, amb la llegenda desplegada: el lloc, a la zona que queda per sobre.
const PHONES = [[844, 150, 330], [844, 260, 330], [844, 200, 420], [667, 260, 330], [667, 150, 190]].map(([height, width, tall]) => ({ size: { width: 390, height }, panels: [{ left: 10, top: height - 10 - tall, right: 10 + width, bottom: height - 10 }], above: true }));
const placeView = (at, { size, panels, above, phone }) => {
  if (above) return { insets: insetsAbove(size, evenInsets(30), panels), camera: { center: at, zoom: PHONE_ZOOM } };
  const to = fitAround({ pins: [at], path: around(at), size, edge: evenInsets(30), panels, buttons: [], maxZoom: 18 });
  return phone ? { ...to, camera: { center: at, zoom: PHONE_ZOOM } } : to;
};

test("de tota la ruta a un lloc: hi va dret, sense allunyar-se'n mai ni passar per sota de la llegenda", () => {
  for (const map of [SMALL, BIG, DESK, ...PHONES]) for (const km of [5, 30, 100]) for (let deg = 0; deg < 360; deg += 15) {
    const ends = [GIRONA, away(km, deg)], { size, panels } = map;
    const home = fitAround({ pins: ends, path: [], size, edge: { top: 24, bottom: 24, left: 28, right: 28 }, panels, buttons: [], maxZoom: 13 });
    for (const p of ends) { const [x, y] = onScreen(p, home.camera, size, home.insets); assert.ok(!panels.some((b) => x > b.left && x < b.right && y > b.top && y < b.bottom), `tota la ruta, a sota de la llegenda: ${km} km, ${deg}°, ${size.height}`); }
    for (const at of ends) {
      const to = placeView(at, map), path = straightPath(home.camera, to.camera), what = `${km} km, ${deg}°, ${size.width}`;
      assert.ok(planMove(home.camera, at, to, size, true).straight, what);
      let last = Infinity, lastKm = Infinity;
      for (let i = 0; i <= 60; i++) {
        const k = smooth(i / 60), mix = (a, b) => a + (b - a) * k, zoom = mix(home.camera.zoom, to.camera.zoom);
        const center = path ? path(zoom) : [0, 1].map((n) => mix(home.camera.center[n], to.camera.center[n]));
        const insets = Object.fromEntries(Object.keys(home.insets).map((s) => [s, home.insets[s] + (to.insets[s] - home.insets[s]) * k]));
        const [x, y] = onScreen(at, { center, zoom }, size, insets), [cx, cy] = onScreen(center, { center, zoom }, size, insets);
        const px = Math.hypot(x - cx, y - cy), far = Math.hypot(center[0] - at[0], center[1] - at[1]);
        assert.ok(px <= last + 0.01 && far <= lastKm + 1e-9, "se n'allunya: " + what);
        assert.ok(inside([x, y], size, 15), "surt de la pantalla: " + what);
        // Si surt d'arran d'una llegenda ampla, en pot fregar la cantonada: com a molt, l'amplada d'un punt.
        const brush = map.above ? 24 : 0;
        assert.ok(!panels.some((b) => x > b.left && x < b.right - brush && y > b.top + brush && y < b.bottom), "a sota de la llegenda: " + what);
        last = px; lastKm = far;
      }
      assert.ok(last < 0.5, "no hi acaba d'arribar: " + what);
    }
  }
});

test("entre dos llocs, com més s'ha de moure la pantalla, més estona; lluny, com sempre", () => {
  for (const map of [SMALL, BIG, DESK, ...PHONES]) {
    const ms = (km) => { const from = placeView(GIRONA, map), at = away(km, 20); return planMove(from.camera, at, placeView(at, map), map.size, false).ms; };
    const list = [0.1, 0.3, 1, 2, 5, 10, 30, 100].map(ms);
    for (let i = 1; i < list.length; i++) assert.ok(list[i] >= list[i - 1], list.join(" "));
    // Al mòbil, de més a prop, un quilòmetre ja és més d'una pantalla sencera.
    const phone = map.phone || map.above;
    assert.ok(list[0] >= NEAR_MS && list[0] < NEAR_MS + (phone ? 160 : 100) && list[2] < (phone ? 1700 : 1300), list.join(" "));
    assert.deepEqual(list.slice(-2), [FLY_MS, FLY_MS]);
    // Sense salts: un quilòmetre més mai no canvia gaire la durada.
    for (let km = 0.5; km < 30; km += 0.5) assert.ok(ms(km + 0.5) - ms(km) < (phone ? 400 : 260), String(km));
  }
});

test("al mòbil, amb la llegenda desplegada, el lloc triat queda al mig de la zona de sobre", () => {
  for (const map of PHONES) {
    const { insets, camera } = placeView(GIRONA, map), [x, y] = onScreen(GIRONA, camera, map.size, insets), top = map.panels[0].top;
    assert.ok(Math.abs(x - map.size.width / 2) < 0.5);
    assert.ok(Math.abs(y - (30 + top - 18) / 2) < 0.5 && y < map.size.height / 2);
  }
  const size = { width: 390, height: 844 }, edge = evenInsets(30);
  assert.deepEqual(insetsAbove(size, edge, []), edge); // plegada: al mig de la pantalla
  assert.equal(insetsAbove(size, edge, [{ left: 10, top: 120, right: 260, bottom: 834 }]), null); // no hi queda lloc
});

test("al mòbil, tots els llocs es veuen a la mateixa escala: edificis, noms de carrers i uns 600 metres", () => {
  const zooms = [SMALL, BIG, ...PHONES].flatMap((map) => [GIRONA, TARRAGONA, VIC].map((at) => placeView(at, map).camera.zoom));
  assert.deepEqual([...new Set(zooms)], [PHONE_ZOOM]);
  assert.ok(PHONE_ZOOM >= 15 && PHONE_ZOOM < 16); // els noms dels carrers surten al 15 (map-style.ts)
  const metres = (390 * 40075016 * Math.cos((GIRONA[1] * Math.PI) / 180)) / (512 * 2 ** PHONE_ZOOM);
  assert.ok(metres > 500 && metres < 700, String(metres));
  assert.ok(placeView(GIRONA, DESK).camera.zoom < 15); // a l'ordinador, com sempre
});
