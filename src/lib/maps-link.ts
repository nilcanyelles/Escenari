// Enllaços de Google Maps: on apunten i quina adreça hi ha.
import { searchAddresses, STREET } from "./address-search";
import { photonSearch } from "./geo-search";
import { haversineKm } from "./geocode";
import { mapsLinkIn } from "./maps-url";
import { normalize } from "./text";

type Point = { lat: number; lon: number };
// name: el nom del lloc, si l'enllaç el porta. street i city: l'adreça per
// parts. Sense lat/lon, el text és bo però no se sap del cert on és. placeId:
// l'identificador de Google, que n'obre la fitxa exacta.
export type LinkPlace = { address: string; name?: string; street?: string; city?: string; lat?: number; lon?: number; placeId?: string };

const SHORT_LINK = /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//i;

// El punt exacte que porta un enllaç: !3d…!4d…, /search/lat,+lon o ?q=lat,lon.
// El …/@lat,lon no hi compta: és el centre de la vista (vegeu areaIn).
export function coordsIn(link: string): { lat: number; lon: number } | null {
  // Si n'hi ha més d'un (un carrer proper i el lloc), el lloc és l'últim.
  const m = [...link.matchAll(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/g)].at(-1) || link.match(/\/search\/(-?\d+\.\d+),(?:\+|%20)?(-?\d+\.\d+)/)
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

// La zona on és el lloc, quan l'enllaç no en porta el punt: el centre de la
// vista o l'identificador del lloc (ftid=0x…:0x…), que comença amb una cel·la
// S2 de per allà a prop. Pot anar errat de metres o d'un parell de quilòmetres:
// serveix per triar entre llocs amb el mateix nom, no per marcar-ne cap.
export function areaIn(link: string): Point | null {
  const v = link.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (v) return { lat: Number(v[1]), lon: Number(v[2]) };
  const id = link.match(/(?:ftid=|!1s)0x([0-9a-f]{1,16})(?::|%3A)0x[0-9a-f]+/i)?.[1];
  return id && !/^0+$/.test(id) ? s2Point(id) : null;
}

// L'identificador públic d'un lloc de Google ("ChIJ…") és el mateix que porta
// l'enllaç (0x…:0x…), escrit d'una altra manera.
export function placeIdIn(link: string): string | undefined {
  const m = link.match(/(?:ftid=|!1s)0x([0-9a-f]{1,16})(?::|%3A)0x([0-9a-f]{1,16})/i);
  if (!m || /^0+$/.test(m[1])) return undefined;
  const le = (hex: string) => Buffer.from(hex.padStart(16, "0"), "hex").reverse();
  return Buffer.concat([Buffer.from([0x0a, 0x12, 0x09]), le(m[1]), Buffer.from([0x11]), le(m[2])]).toString("base64url");
}

// Cel·la S2 (hexadecimal) → coordenades del seu lloc. Cada parell de bits
// tria un quadrant seguint una corba de Hilbert sobre una cara d'un cub.
function s2Point(hex: string): Point | null {
  const bits = Array.from(hex.padStart(16, "0"), (h) => parseInt(h, 16).toString(2).padStart(4, "0")).join("");
  const face = parseInt(bits.slice(0, 3), 2);
  if (face > 5) return null;
  const QUAD = [[0, 1, 3, 2], [0, 2, 3, 1], [3, 2, 0, 1], [3, 1, 0, 2]], TURN = [1, 0, 0, 3];
  const end = bits.lastIndexOf("1");
  let turn = face & 1, s = 0, t = 0, size = 1;
  for (let k = 3; k + 1 < end; k += 2) {
    const pos = parseInt(bits.slice(k, k + 2), 2), q = QUAD[turn][pos];
    size /= 2; s += (q >> 1) * size; t += (q & 1) * size;
    turn ^= TURN[pos];
  }
  const uv = (x: number) => (x >= 0.5 ? (4 * x * x - 1) / 3 : (1 - 4 * (1 - x) * (1 - x)) / 3);
  const u = uv(s + size / 2), v = uv(t + size / 2);
  const [x, y, z] = [[1, u, v], [-u, 1, v], [-u, -v, 1], [-1, -v, -u], [v, -1, -u], [v, u, -1]][face];
  return { lat: (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI, lon: (Math.atan2(y, x) * 180) / Math.PI };
}

export async function linkCoords(link: string): Promise<Point | null> {
  const p = await addressFromMapsLink(link);
  return p && p.lat != null && p.lon != null ? { lat: p.lat, lon: p.lon } : null;
}

// El nom o l'adreça que porta l'enllaç (…/place/NOM/…, …/search/TEXT/…, ?q=TEXT).
function placeText(url: string): string {
  const dec = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, " ")).trim(); } catch { return ""; } };
  const m = url.match(/\/maps\/(?:place|search)\/([^/@?]+)/i);
  let t = m ? dec(m[1]) : "";
  if (!t) { try { const u = new URL(url); t = (u.searchParams.get("q") || u.searchParams.get("query") || "").trim(); } catch { /* no és un URL */ } }
  return /^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(t) ? "" : t; // unes coordenades no són cap adreça
}

// "Nom, Carrer, 12, Barri, 08018 Barcelona, Província" → les seves parts. El
// número 0 és com Google escriu "sense número".
export function splitAddress(text: string): { name: string; street: string; city: string; full: string } {
  const parts = text.split(",").map((x) => x.trim()).filter((x, i) => x && !(i > 0 && /^(0|s\/?n)$/i.test(x)));
  const isStreet = (x = "") => STREET.test(normalize(x));
  const cityAt = parts.findIndex((x, i) => i > 0 && /^(AD)?\d{3,5}(-\d{3,4})?\s+\D/i.test(x));
  const city = cityAt > 0 ? parts[cityAt].replace(/^\S+\s+/, "") : "";
  // El primer tros és el nom, si no és ja el carrer ("Rambla Nova, 3, …").
  const named = parts.length > 0 && (!isStreet(parts[0]) || isStreet(parts[1])) && !/^\d|\d$/.test(parts[0]);
  const from = named ? 1 : 0, before = parts.slice(from, cityAt > 0 ? cityAt : from + 2);
  const number = /^\d{1,4}\s?[a-z]?([-/]\d{1,4})?$/i.test(before[1] || "") ? before[1] : "";
  const street = before[0] && (isStreet(before[0]) || number || /\d/.test(before[0]) || cityAt > from) ? [before[0], number].filter(Boolean).join(" ") : "";
  return { name: named ? parts[0] : "", street, city, full: parts.join(", ") };
}

// Nominatim (OpenStreetMap), la reserva quan Photon no respon.
type OsmPlace = { lat: string; lon: string; name?: string; address?: Record<string, string> };
async function nominatim<T>(path: string, params: Record<string, string>): Promise<T | null> {
  const url = `https://nominatim.openstreetmap.org/${path}?${new URLSearchParams({ format: "jsonv2", addressdetails: "1", ...params })}`;
  try {
    const r = await fetch(url, { headers: { "User-Agent": "EscenariApp/1.0 (enllaços de mapes)" }, signal: AbortSignal.timeout(5000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

// El carrer (i número, si n'hi ha) i la població d'un punt. Un punt sense cap
// adreça a prop (un pàrquing, una plaça) dona el carrer més proper.
async function streetAt(at: Point): Promise<{ street: string; city: string }> {
  const join = (street?: unknown, num?: unknown) => [street, num].map((x) => String(x || "").trim()).filter(Boolean).join(" ");
  try {
    const r = await fetch(`https://photon.komoot.io/reverse?lat=${at.lat}&lon=${at.lon}&lang=en&limit=1`, { signal: AbortSignal.timeout(4000) });
    const p = r.ok ? (await r.json()).features?.[0]?.properties : null;
    if (p) return { street: join(p.street || (p.type === "street" ? p.name : ""), p.housenumber), city: String(p.city || p.locality || "").trim() };
  } catch { /* prova Nominatim */ }
  const a = (await nominatim<OsmPlace>("reverse", { lat: String(at.lat), lon: String(at.lon) }))?.address || {};
  return { street: join(a.road || a.pedestrian || a.square, a.house_number), city: a.city || a.town || a.village || a.municipality || "" };
}

// Llocs que es diuen així, a prop de la zona si se sap.
async function placesNamed(query: string, area: Point | null): Promise<(Point & { name: string })[]> {
  const late = new Promise<never[]>((ok) => setTimeout(() => ok([]), 4000));
  const found = (await Promise.race([photonSearch(query, area), late])).flatMap((r) => (r.lat != null && r.lon != null ? [{ name: r.name, lat: r.lat, lon: r.lon }] : []));
  if (found.length) return found;
  const box = area ? { viewbox: [area.lon - 0.15, area.lat + 0.1, area.lon + 0.15, area.lat - 0.1].join(",") } : undefined;
  const rows = await nominatim<OsmPlace[]>("search", { q: query, limit: "8", ...box });
  return (rows || []).map((r) => ({ name: r.name || "", lat: Number(r.lat), lon: Number(r.lon) }));
}

const AREA_KM = 10; // el que pot anar errada la zona de l'enllaç
const SAME_KM = 0.3; // dos punts així de junts són el mateix lloc
const closest = <T extends Point>(list: T[], to: Point) => list.reduce((a, b) => (haversineKm(b, to) < haversineKm(a, to) ? b : a));

// On és el lloc que diu l'enllaç, buscant-lo pel carrer o pel nom. La zona de
// l'enllaç descarta els que es diuen igual en un altre lloc; si tot i així en
// queden de diferents i no se sap quin és, val més no dir-ne cap.
async function findPlace(a: { name: string; street: string; city: string; full: string }, area: Point | null): Promise<Point | null> {
  const inArea = <T extends Point>(list: T[]) => (area ? list.filter((p) => haversineKm(p, area) <= AREA_KM) : list);
  if (a.street) {
    const hits = inArea(await searchAddresses([a.street, a.city].filter(Boolean).join(", ")).catch(() => []));
    if (hits.length) {
      if (/\d/.test(a.street) || !area) return hits[0]; // amb el número de portal, el primer ja és el bo
      // Un carrer sense número pot ser llarg: si passa per la zona, mana la zona.
      const near = closest(hits, area);
      return haversineKm(near, area) <= 0.5 ? area : near;
    }
  }
  const name = a.name || a.full;
  const all = await placesNamed([name, a.city].filter(Boolean).join(", "), area);
  const same = inArea(all.filter((p) => normalize(p.name) === normalize(name)));
  if (!same.length) return null;
  if (area) return closest(same, area);
  return same.every((p) => haversineKm(p, same[0]) <= SAME_KM) ? same[0] : null;
}

// L'adreça i el punt d'un enllaç de Google Maps, o null si no se'n treu res.
export async function addressFromMapsLink(text: string): Promise<LinkPlace | null> {
  const link = mapsLinkIn(text);
  if (!link) return null;
  const url = await resolveMapsLink(link);
  const a = splitAddress(placeText(url));
  const area = areaIn(url), placeId = placeIdIn(url);
  const at = coordsIn(url) || (a.full ? await findPlace(a, area) : area);
  if (!at) return a.full ? { address: a.full, name: a.name, street: a.street, city: a.city, placeId } : null;
  // Un nom sol ("Bar Centre") es completa amb el carrer d'on és el punt.
  const here = a.street ? { street: a.street, city: a.city } : await streetAt(at);
  const city = a.city || here.city;
  const address = a.street ? a.full : [a.name, here.street, city].filter(Boolean).join(", ") || a.full || `${at.lat.toFixed(6)}, ${at.lon.toFixed(6)}`;
  return { address, name: a.name, street: here.street, city, lat: at.lat, lon: at.lon, placeId };
}
