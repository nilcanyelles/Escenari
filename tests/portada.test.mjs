// La portada del grup: es descobreix en pujar a dalt de tot i es retalla en baixar.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";

const { FAR, coverFocus, coverMotion, coverRoom, coverY } = await load("lib/cover.ts");
const phone = { width: 390, closed: 176, room: 657 }, tallPhoto = 1920 / 1080;
/** El tros de foto que es veu amb la pàgina a `at`: [de dalt, de baix], en píxels de la foto. */
const seen = (m, closed, at) => { const y = coverY(m.steps, at); return [at - y, closed + m.open - y]; };
const centre = ([a, b]) => (a + b) / 2;

test("tancada, es veu exactament el mateix retall de sempre", () => {
  for (const focus of [0.2, 0.34, 0.5, 0.62]) {
    const m = coverMotion({ ...phone, ratio: tallPhoto, focus }), [top, bottom] = seen(m, 176, m.open);
    assert.ok(Math.abs(top - (m.tall - 176) * focus) < 1e-6);
    assert.ok(Math.abs(bottom - top - 176) < 1e-6);
  }
});

test("en lliscar, la foto es mou més a poc a poc que la pàgina, obrint-la i baixant", () => {
  const m = coverMotion({ ...phone, ratio: tallPhoto, focus: 0.5, past: 800 }), screen = (at) => coverY(m.steps, at) - at;
  for (const at of [m.open, m.open + 400]) assert.ok(Math.abs(screen(at) - screen(at + 10) - 10 * FAR) < 1e-6, String(at));
  for (let at = m.open; at < m.open + 800; at += 5) assert.ok(coverY(m.steps, at) <= at, "per dalt sempre hi ha foto");
  for (const focus of [0, 0.3, 0.5, 1]) for (const room of [286, 657]) {
    const o = coverMotion({ ...phone, room, ratio: tallPhoto, focus }), pace = (coverY(o.steps, 0) - coverY(o.steps, o.open) + o.open) / o.open;
    assert.ok(pace > 0.19 && pace < 0.61, `obrint-la: ${focus} ${room} ${pace}`);
  }
  assert.equal(coverMotion({ ...phone, ratio: tallPhoto, focus: 0.5 }).steps.at(-1).at, m.open, "sense perspectiva, va amb la pàgina");
});

test("mai no es veu més enllà de la foto, i pujant sempre se'n veu més", () => {
  for (const focus of [0, 0.2, 0.5, 0.78, 1]) for (const ratio of [0.66, 1, tallPhoto]) {
    const m = coverMotion({ ...phone, ratio, focus });
    let last = 0;
    for (let at = m.open; at >= 0; at -= 1) {
      const [top, bottom] = seen(m, 176, at);
      assert.ok(top > -1e-6 && bottom < m.tall + 1e-6, `${focus} ${ratio} ${at}`);
      assert.ok(bottom - top > last);
      last = bottom - top;
    }
  }
});

test("oberta, deixa lloc per al logo i el nom, i una foto apaïsada surt sencera", () => {
  const tall = coverMotion({ ...phone, ratio: tallPhoto, focus: 0.5 }), wide = coverMotion({ ...phone, ratio: 1442 / 2200, focus: 0.5 });
  assert.equal(176 + tall.open, 657);
  assert.equal(176 + wide.open, Math.floor(wide.tall));
});

test("si no hi ha res per descobrir o no hi ha lloc, es queda com estava", () => {
  assert.equal(coverMotion({ ...phone, ratio: 0.3, focus: 0.5 }), null); // panoràmica
  const still = coverMotion({ ...phone, room: 150, ratio: tallPhoto, focus: 0.34 }); // mòbil de costat
  assert.equal(still.open, 0);
  assert.equal(still.steps.length, 1);
  assert.ok(Math.abs(seen(still, 176, 0)[0] - (still.tall - 176) * 0.34) < 1e-6); // el mateix retall, i a sota la foto continua
  assert.equal(coverY(still.steps, 300), still.steps[0].y);
  assert.equal(coverMotion({ ...phone, ratio: 0, focus: 0.5 }), null);
});

test("el punt triat surt de l'enquadrament desat", () => {
  assert.equal(coverFocus("50% 34%"), 0.34);
  assert.equal(coverFocus("50% 140%"), 1);
  assert.equal(coverFocus(""), 0.5);
  assert.equal(coverFocus(undefined), 0.5);
});

test("la foto s'obre fins que Equip comença a l'últim terç de la pantalla, al mòbil i a l'ordinador", () => {
  for (const [screen, card] of [[844, 129], [640, 129], [932, 121], [900, 193], [1080, 193]]) {
    const room = coverRoom({ screen, head: 57, name: 101, card });
    assert.ok(Math.abs(57 + room + card - (screen * 2) / 3) < 1e-6);
  }
  assert.equal(coverRoom({ screen: 844, head: 57, name: 101 }), 844 - 57 - 101 - 28); // sense fitxes
});

const { VIVID, coverFade, rimOf, vividOver } = await load("lib/cover.ts");
test("l'engranatge agafa un color que es distingeix del tros de foto que té al darrere", () => {
  const all = (c) => Array.from({ length: 50 }, () => c);
  for (const hex of VIVID) assert.notEqual(vividOver(all([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)))), hex);
  assert.equal(vividOver([]), VIVID[0]);
  assert.equal(rimOf("#ffd60a"), "#12121c");
  assert.equal(rimOf(VIVID[0]), "#fff");
  assert.ok(VIVID.includes(vividOver([...all([250, 250, 250]), ...all([20, 20, 20])])));
});
test("la foto s'esvaeix del tot al final i es veu sencera a dalt", () => {
  assert.deepEqual([coverFade(-1), coverFade(0), coverFade(1), coverFade(2)], [0, 0, 1, 1]);
  assert.ok(Math.abs(coverFade(0.4) - 0.55) < 1e-9);
});
