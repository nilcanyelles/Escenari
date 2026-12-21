// Si un text és un enllaç de Google Maps sencer (el que s'enganxa a una
// casella d'adreça). Sense dependències, perquè ho fan servir les caselles
// del navegador; la lectura de l'enllaç és a src/lib/maps-link.ts.
export const MAPS_LINK_TEXT = /^https?:\/\/(\S+\.)?(google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps)\S*$/i;
