// On va una llista de suggeriments: just a sota del camp on s'escriu, sempre dins del que es veu (amb el teclat del
// mòbil obert, el tros de sobre). Tot aquí, sense pantalla: vegeu components/SuggestBox.tsx i tests/suggeriments.test.mjs.

const GAP = 6, EDGE = 8, MIN = 120, MAX = 330;

export type Box = { left: number; top: number; bottom: number; width: number };
// El que es veu de la pantalla (visualViewport) i l'amplada de la pàgina.
export type View = { top: number; height: number; wide: number };

/** «field» és on mesura el camp, i «zero», on mesura una cosa fixada a dalt a l'esquerra de tot. A l'iPhone, amb el
 * teclat obert, no és 0: el Safari mesura des del que es veu, però fixa les coses des de dalt de la pàgina. Sense
 * comptar-ho, la llista surt més amunt del compte, tant com el teclat ha fet pujar la pàgina.
 * «up»: a sota no hi cap i a sobre hi ha més lloc; llavors «top» és on acaba. */
export function underField(field: Box, zero: { left: number; top: number }, view: View): { left: number; top: number; width: number; max: number; up: boolean } {
  const start = view.top + zero.top, end = start + view.height;
  const below = end - field.bottom - GAP - EDGE, above = field.top - start - GAP - EDGE, up = below < MIN && above > below;
  const width = Math.min(Math.max(field.width, 300), view.wide - 2 * EDGE);
  const left = Math.max(EDGE, Math.min(field.left - zero.left, view.wide - EDGE - width));
  return { left, width, up, top: (up ? field.top - GAP : field.bottom + GAP) - zero.top, max: Math.max(96, Math.min(MAX, up ? above : below)) };
}

/** Quant ha de pujar la pàgina perquè a sota del camp hi càpiga una llista d'aquesta alçada, sense que el camp surti per dalt. */
export function roomFor(field: Box, zero: { top: number }, view: View, tall: number): number {
  const start = view.top + zero.top, need = field.bottom + GAP + Math.min(tall, MAX) + EDGE - (start + view.height);
  return Math.max(0, Math.min(Math.ceil(need), Math.floor(field.top - start - 84)));
}
