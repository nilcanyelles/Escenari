// El grup triat, en cookies: les llegeix el servidor i les escriu el navegador.
export const BAND_COOKIE = "escenari_band";      // "" = tots els grups
export const LAST_BAND_COOKIE = "escenari_last"; // l'últim grup, encara que ara es mirin tots
export const BAND_YEAR = 31536000;

const write = (name: string, value: string) => { document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${BAND_YEAR}; samesite=lax`; };
/** Tria un grup ("" = tots). Només al navegador. */
export function chooseBand(id: string) {
  write(BAND_COOKIE, id);
  if (id) write(LAST_BAND_COOKIE, id);
}
/** Passa a un altre grup i obre-hi aquesta pantalla: ho fa AppShell, amb la pantalla de càrrega. */
export const GO_GROUP = "escenari:canvi-grup";
export const goGroup = (id: string, href: string) => { window.dispatchEvent(new CustomEvent(GO_GROUP, { detail: { id, href } })); };
export const chosenBand = () => decodeURIComponent(document.cookie.match(/(?:^|; )escenari_band=([^;]*)/)?.[1] || "");
