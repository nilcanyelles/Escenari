// Enllaços de Google Maps: on apunten i quina adreça hi ha.
import { geocodePlace } from "./geo-search";

export type LinkPlace = { address: string; lat: number; lon: number; name?: string }; // name: el nom del lloc, si l'enllaç el porta

const SHORT_LINK = /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//i;
const MAPS_LINK = /^https?:\/\/(\S+\.)?(google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps)/i;

export function isMapsLink(text: string): boolean {
  return MAPS_LINK.test((text || "").trim());
}

// Coordenades d'un enllaç: el punt del lloc (!3d…!4d…) si hi és, que el
// …/@lat,lon és el centre de la vista; si no, /search/lat,+lon o ?q=lat,lon.
export function coordsIn(link: string): { lat: number; lon: number } | null {
  // Si n'hi ha més d'un (un carrer proper i el lloc), el lloc és l'últim.
  const m = [...link.matchAll(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/g)].at(-1) || link.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)
    || link.match(/\/search\/(-?\d+\.\d+),(?:\+|%20)?(-?\d+\.\d+)/)
    || link.match(/[?&](?:q|query|ll)=(-?\d+\.\d+)(?:,|%2C)(?:\+|%20)?(-?\d+\.\d+)/i);
  return m ? { lat: Number(m[1]), lon: Number(m[2]) } : null;
}

// Un enllaç curt (maps.app.goo.gl) primer es desplega: el lloc de debò és on
// redirigeix. Només se'n segueixen d'aquests (mai una adreça qualsevol).
export async function resolveMapsLink(link: string): Promise<string> {
  let url = link.trim();
  for (let hop = 0; hop < 3 && !coordsIn(url) && SHORT_LINK.test(url); hop++) {
    const r = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5000) }).catch(() => null);
    const next = r?.headers.get("location");
    if (!next) break;
    url = next;
  }
  return url;
}

export async function linkCoords(link: string): Promise<{ lat: number; lon: number } | null> {
  return coordsIn(await resolveMapsLink(link));
}

// El nom o l'adreça que porta l'enllaç (…/place/NOM/…, …/search/TEXT/…, ?q=TEXT).
function placeText(url: string): string {
  const dec = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, " ")).trim(); } catch { return ""; } };
  const m = url.match(/\/maps\/(?:place|search)\/([^/@?]+)/i);
  let t = m ? dec(m[1]) : "";
  if (!t) { try { const u = new URL(url); t = (u.searchParams.get("q") || u.searchParams.get("query") || "").trim(); } catch { /* no és un URL */ } }
  return /^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(t) ? "" : t; // unes coordenades no són cap adreça
}

// El carrer (i número, si n'hi ha) i la població d'un punt. Un punt sense cap
// adreça a prop (un pàrquing, una plaça) dona el carrer més proper.
async function streetAt(lat: number, lon: number): Promise<string> {
  const url = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&lang=en&limit=1`;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return "";
    const p = (await r.json()).features?.[0]?.properties || {};
    const street = String(p.street || (p.type === "street" ? p.name : "") || "").trim();
    const num = String(p.housenumber || "").trim();
    const city = String(p.city || p.locality || "").trim();
    return [[street, num].filter(Boolean).join(", "), city].filter(Boolean).join(", ");
  } catch {
    return "";
  }
}

// L'adreça i el punt d'un enllaç de Google Maps, o null si no se'n treu res.
export async function addressFromMapsLink(link: string): Promise<LinkPlace | null> {
  if (!isMapsLink(link)) return null;
  const url = await resolveMapsLink(link);
  const text = placeText(url);
  const at = coordsIn(url) || (text ? await geocodePlace(text) : null);
  if (!at) return null;
  // Un nom sol ("Bar Centre") es completa amb el carrer d'on és el punt.
  const named = text && /,/.test(text) ? text : "";
  const name = text ? text.split(",")[0].trim() : "";
  if (named) return { address: named, name, ...at };
  const street = await streetAt(at.lat, at.lon);
  const address = [text, street].filter(Boolean).join(", ") || `${at.lat.toFixed(6)}, ${at.lon.toFixed(6)}`;
  return { address, name, ...at };
}
