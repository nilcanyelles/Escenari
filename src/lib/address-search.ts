import { photonSearch } from "./geo-search";
import { normalize } from "./text";

// Cerca d'adreces reals amb serveis oberts, que permeten desar-ne el resultat:
//  - ICGC: el cercador oficial de Catalunya, amb números de portal
//  - CartoCiudad (IGN): la resta d'Espanya
//  - Photon (OpenStreetMap): llocs amb nom i altres països
// Si un falla, els altres continuen funcionant.

export type AddressHit = { label: string; lat: number; lon: number };

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} ha respost ${res.status}`);
  return res.json();
}

async function icgc(q: string): Promise<AddressHit[]> {
  const d = (await getJson(`https://eines.icgc.cat/geocodificador/autocompletar?text=${encodeURIComponent(q)}&size=6`)) as
    { features?: { geometry?: { coordinates?: number[] }; properties?: { etiqueta?: string } }[] };
  return (d.features || []).map((f) => ({
    label: (f.properties?.etiqueta || "").replace(/\s*-?\s*\[.*?\]/g, ""), lon: Number(f.geometry?.coordinates?.[0]), lat: Number(f.geometry?.coordinates?.[1]),
  }));
}

const CATALONIA = "09";
export const STREET = /^(c|c\/|calle|carrer|av|avda|avenida|avinguda|avd|plaza|pla[cç]a|paseo|passeig|rambla|ronda|travessera|travesia|cami|camino|carretera|ctra|autovia|glorieta|cuesta|urbanizacion|poligono)\b|^c\//;
// CartoCiudad dona els carrers en majúscules: "CALLE GRAN VIA 28, Madrid".
const tidyCase = (s: string) => s.replace(/\p{Lu}{2,}/gu, (w) => w[0] + w.slice(1).toLowerCase());
async function cartoCiudad(q: string): Promise<AddressHit[]> {
  const number = q.match(/\b\d{1,4}\b/)?.[0];
  // Sense "calle" al davant no troba bé carrers com "Gran Vía 28".
  const query = number && !STREET.test(normalize(q)) ? "calle " + q : q;
  const d = (await getJson(`https://www.cartociudad.es/geocoder/api/geocoder/candidates?q=${encodeURIComponent(query)}&limit=10`)) as
    { type?: string; address?: string; province?: string; comunidadAutonomaCode?: string; portalNumber?: number; lat?: number; lng?: number }[];
  return (Array.isArray(d) ? d : [])
    // Les adreces catalanes ja les dona l'ICGC, i en català. Amb número, només
    // aquell portal: si no, omple la llista amb els del costat.
    .filter((c) => c.comunidadAutonomaCode !== CATALONIA && (!number || c.type !== "portal" || String(c.portalNumber) === number) && !/\[/.test(c.address || ""))
    .map((c) => {
      const address = tidyCase(c.address || "");
      const province = (c.province || "").split("/")[0];
      const extra = province && !normalize(address).includes(normalize(province)) ? `, ${province}` : "";
      return { label: address + extra, lat: Number(c.lat), lon: Number(c.lng) };
    });
}

async function photon(q: string): Promise<AddressHit[]> {
  // photonSearch no té límit de temps propi, i no ha de fer esperar els altres.
  const found = await Promise.race([photonSearch(q), new Promise<never>((_, no) => setTimeout(() => no(new Error("photon no ha respost a temps")), 4000))]);
  return found.map((r) => {
    const street = [r.street, r.housenumber].filter(Boolean).join(" ");
    return { label: street ? [r.name, street, r.city].filter(Boolean).join(", ") : r.description, lat: Number(r.lat), lon: Number(r.lon) };
  });
}

// Quantes paraules importants de la cerca surten al resultat: els cercadors
// són molt tolerants i barregen coincidències bones amb d'altres que no hi
// tenen res a veure. Les paraules es comparen senceres; l'última pot estar a mig escriure.
const FILLER = new Set(["a", "c", "d", "l", "s", "n", "de", "del", "dels", "la", "las", "les", "el", "els", "los", "i", "y", "calle", "carrer"]);
const tokens = (s: string) => normalize(s).split(/[^a-z0-9ç]+/).filter(Boolean);
function score(label: string, words: string[]): number {
  const l = tokens(label);
  return words.filter((w, i) => l.includes(w) || (i === words.length - 1 && l.some((x) => x.startsWith(w)))).length;
}

export async function searchAddresses(query: string): Promise<AddressHit[]> {
  const q = (query || "").trim().slice(0, 200);
  if (q.length < 3) return [];
  const settled = await Promise.allSettled([icgc(q), photon(q), cartoCiudad(q)]);
  const seen = new Set<string>();
  const hits: AddressHit[] = [];
  for (const s of settled) {
    if (s.status === "rejected") { console.error("searchAddresses:", s.reason); continue; }
    for (const h of s.value) {
      const key = normalize(h.label);
      if (!h.label || !Number.isFinite(h.lat) || !Number.isFinite(h.lon) || (h.lat === 0 && h.lon === 0) || seen.has(key)) continue;
      seen.add(key);
      hits.push(h);
    }
  }
  const raw = tokens(q), strong = raw.filter((w) => !FILLER.has(w));
  const words = strong.length ? strong : raw;
  return hits.map((h, i) => ({ h, i, s: score(h.label, words) })).filter((x) => x.s > 0 && x.s >= words.length - 1)
    .sort((a, b) => b.s - a.s || a.i - b.i).slice(0, 8).map((x) => x.h);
}
