// Enllaços de Google Maps enganxats a una casella d'adreça. Sense
// dependències, perquè ho fan servir les caselles del navegador; la lectura
// de l'enllaç és a src/lib/maps-link.ts.
const LINK = /(?:https?:\/\/)?(?:(?:www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl\/|goo\.gl\/maps\/)\S*/i;

// L'enllaç que hi ha en un text, o "" si no n'hi ha cap. En compartir des del
// mòbil, a vegades el nom i l'adreça venen enganxats al davant.
export function mapsLinkIn(text: string): string {
  const m = (text || "").match(LINK)?.[0] || "";
  return !m || /^https?:/i.test(m) ? m : "https://" + m;
}
