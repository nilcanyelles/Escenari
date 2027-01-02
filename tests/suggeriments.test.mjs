// On surt la llista de suggeriments: a sota del camp, també amb el teclat del mòbil obert.
import test from "node:test";
import assert from "node:assert/strict";
import { roomFor, underField } from "../src/lib/under-field.ts";

const field = (top, left = 20, width = 350) => ({ left, top, bottom: top + 44, width }), none = { left: 0, top: 0 };
const phone = { top: 0, height: 800, wide: 390 };

test("just a sota del camp, dins de la pantalla", () => {
  assert.deepEqual(underField(field(200), none, phone), { left: 20, width: 350, up: false, top: 250, max: 330 });
  const narrow = underField(field(200, 210, 160), none, phone); // un camp estret, a la dreta: la llista no en surt
  assert.deepEqual([narrow.width, narrow.left], [300, 82]);
  assert.equal(underField({ left: 0, top: 0, bottom: 10, width: 900 }, none, phone).width, 374);
});

test("a l'iPhone, amb el teclat obert, el Safari mesura des del que es veu: la llista hi segueix enganxada", () => {
  // La pàgina ha pujat 260 px i se'n veuen 420. El camp es veu a 150, és a dir, a 410 de dalt de la pàgina.
  const view = { top: 260, height: 420, wide: 390 }, safari = underField(field(150), { left: 0, top: -260 }, view);
  assert.deepEqual([safari.up, safari.top], [false, 410 + 44 + 6]);
  assert.equal(safari.max, 420 - 194 - 14);
  // Els altres navegadors mesuren des de dalt de la pàgina, i queda al mateix lloc.
  assert.deepEqual(underField(field(410), none, view), safari);
});

test("si a sota no hi cap, primer puja la pàgina; si no pot, la llista va a sobre, tocant el camp", () => {
  const view = { top: 0, height: 420, wide: 390 }, low = field(340);
  assert.equal(roomFor(low, none, view, 230), 340 + 44 + 6 + 230 + 8 - 420);
  assert.equal(roomFor(field(100), none, view, 230), 0);
  assert.ok(roomFor(field(120), none, { ...view, height: 200 }, 900) <= 36, "el camp no surt per dalt");
  const up = underField(low, none, view);
  assert.deepEqual([up.up, up.top, up.max], [true, 334, 326]);
});
