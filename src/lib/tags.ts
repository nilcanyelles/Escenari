import { groupInitials } from "./nav";
export function uniqueTags(items: { tags?: string[] }[]): string[] {
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  items.forEach((it) => {
    (it.tags || []).forEach((t) => {
      if (t && !seen[t]) { seen[t] = true; out.push(t); }
    });
  });
  return out.sort();
}

export const TAG_PRESETS = ["Rock", "Pop", "Indie", "Electrònica", "Jazz", "Flamenc/Rumba", "Hip-hop", "Folk/Tradicional"];

// Splits a free-text role like "guitarra, veu i cors" into its parts. Used as
// a fallback wherever a person has no explicit `instruments` array saved yet.
export function splitInstruments(role: string): string[] {
  return (role || "")
    .split(/[,/]| i /i)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function instrumentsFor(p: { role: string; instruments?: string[] }): string[] {
  return p.instruments && p.instruments.length ? p.instruments : splitInstruments(p.role);
}

// "Saxofon tenor 2" -> "Saxofon tenor" (per agrupar instàncies numerades
// del mateix instrument arreu — cançons, partitures, tria de veu...).
export function instrumentBaseName(name: string): string {
  return name.replace(/\s+\d+$/, "").trim();
}

// Reordena una llista perquè les instàncies d'un mateix instrument
// (p. ex. "Clarinet 1" i "Clarinet 2") quedin sempre una darrere l'altra,
// sense canviar l'ordre relatiu entre instruments diferents (es conserva
// la posició on apareix cada instrument per primer cop).
export function sortInstrumentInstances<T>(list: T[], nameOf: (item: T) => string): T[] {
  const order: string[] = [];
  const groups: Record<string, T[]> = {};
  list.forEach((item) => {
    const base = instrumentBaseName(nameOf(item));
    if (!groups[base]) { groups[base] = []; order.push(base); }
    groups[base].push(item);
  });
  const numSuffix = (s: string) => parseInt(/\s+(\d+)$/.exec(s)?.[1] || "0", 10);
  return order.flatMap((base) => groups[base].slice().sort((a, b) => numSuffix(nameOf(a)) - numSuffix(nameOf(b))));
}

// Quan es combinen les partitures de diverses cançons (p. ex. per triar
// quines imprimir), algunes poden tenir un instrument numerat ("Gralla
// dolça 1", "Gralla dolça 2") i d'altres el mateix instrument sense
// número (una cançó que només en porta un, "Gralla dolça" a soles) — això
// no ha de sortir com un "instrument" diferent, sinó comptar com la
// primera instància. Només es renombra quan de veres hi ha alguna
// instància numerada enlloc del conjunt; si no n'hi ha cap, es queda tal
// qual (no té sentit dir-ne "1" si mai n'hi haurà un "2").
export function normalizeInstrumentAcrossGroup<T>(items: T[], nameOf: (item: T) => string): Map<T, string> {
  const hasNumbered = new Set<string>();
  items.forEach((item) => {
    const raw = nameOf(item);
    if (raw !== instrumentBaseName(raw)) hasNumbered.add(instrumentBaseName(raw));
  });
  const out = new Map<T, string>();
  items.forEach((item) => {
    const raw = nameOf(item);
    const base = instrumentBaseName(raw);
    out.set(item, raw === base && hasNumbered.has(base) ? `${base} 1` : raw);
  });
  return out;
}

export const INSTRUMENT_PRESETS = [
  "Acordió cromàtic", "Acordió diatònic", "Arpa", "Baix elèctric", "Balalaica", "Bandúrria", "Banjo", "Bateria",
  "Bombardó", "Bombo", "Bongos", "Caixa de percussió", "Caixa de ritmes", "Caixó", "Campanes tubulars", "Castanyoles",
  "Celesta", "Címbals", "Clarinet", "Contrabaix", "Contrafagot", "Contrasurdo", "Corn anglès", "Cornamusa", "Corneta",
  "Darbukka", "Dolçaina", "Fagot", "Fiscorn", "Flabiol", "Flabiol i tamborí", "Flauta", "Flauta travessera", "Flautí",
  "Gaita", "Glockenspiel", "Gong", "Gralla seca", "Gralla dolça", "Gralla baixa", "Guitarra", "Guitarra acústica",
  "Guitarra espanyola", "Guitarra elèctrica", "Guitarró", "Harmònica", "Llaüt", "Mandolina", "Maraques", "Melòdica",
  "Metal·lòfon", "Oboè", "Ocarina", "Orgue", "Pandereta", "Pandero", "Piano", "Piccolo", "Plats", "Platerets",
  "Sac de gemecs", "Saxofon soprano", "Saxofon alto", "Saxofon tenor", "Saxofon baríton", "Sintetitzador", "Surdo",
  "Tabal", "Tamborí", "Tarota", "Tenora", "Tible", "Timbal", "Timbala", "Triangle", "Trombó", "Trompeta", "Tuba",
  "Ukelele", "Vibràfon", "Viola", "Violí", "Violoncel", "Xequeré", "Xilòfon", "Xiulet",
];

// Icona de cada instrument (public/instruments/). Els que encara no tenen
// una il·lustració pròpia fan servir la de l'instrument més semblant de la
// mateixa família (còpia del fitxer amb el seu propi nom, per poder-la
// substituir per una de dibuixada sense tocar res més).
const INSTRUMENT_ICON_FILES: Record<string, string> = {
  "trompeta": "trompeta.png",
  "trombó": "trombo.png",
  "tuba": "tuba.png",
  "gralla": "gralla.png",
  "gralla seca": "gralla.png",
  "gralla dolça": "gralla.png",
  "gralla baixa": "gralla.png",
  "tarota": "tarota.png",
  "tenora": "tenora.png",
  "tible": "tible.png",
  "cornamusa": "cornamusa.png",
  "gaita": "gaita.png",
  "flautí": "flauti.png",
  "xiulet": "xiulet.png",
  "ocarina": "ocarina.png",
  "flabiol i tamborí": "flabiol-i-tambori.png",
  "harmònica": "harmonica.png",
  "melòdica": "melodica.png",
  "guitarra": "guitarra.png",
  "guitarra espanyola": "guitarra.png",
  "guitarró": "guitarra.png",
  "ukelele": "ukelele.png",
  "mandolina": "mandolina.png",
  "viola": "viola.png",
  "violoncel": "violoncel.png",
  "orgue": "orgue.png",
  "celesta": "celesta.png",
  "glockenspiel": "glockenspiel.png",
  "metal·lòfon": "metallofon.png",
  "xilòfon": "xilofon.png",
  "vibràfon": "vibrafon.png",
  "campanes tubulars": "campanes-tubulars.png",
  "contrasurdo": "contrasurdo.png",
  "darbukka": "darbukka.png",
  "pandereta": "pandereta.png",
  "pandero": "pandero.png",
  "tabal": "tabal.png",
  "tabal fondo": "tabal-fondo.png",
  "tabal valencià": "tabal-valencia.png",
  "timbal": "timbal.png",
  "timbala": "timbala.png",
  "timbal de llautó": "timbal-de-llauto.png",
  "plats": "plats.png",
  "platerets": "plats.png",
  "címbals": "plats.png",
  "gong": "gong.png",
  "triangle": "triangle.png",
  "maraques": "maraques.png",
  "xequeré": "xequere.png",
  "saxofon baríton": "saxo-bariton.png",
  "cors": "cors.png",
  "acordió": "acordio.png",
  "acordió cromàtic": "acordio.png",
  "acordió diatònic": "acordio.png",
  "arpa": "arpa.png",
  "baix elèctric": "baix.png",
  "guitarra acústica": "guitarra-acustica.png",
  "piano": "piano.png",
  "sintetitzador": "sintetitzador.png",
  "balalaica": "balalaica.png",
  "bandúrria": "bandurria.png",
  "banjo": "banjo.png",
  "bateria": "bateria.png",
  "bombardó": "bombardo.png",
  "bombo": "bombo.png",
  "bongos": "bongos.png",
  "caixa de ritmes": "caixa-de-ritmes.png",
  "caixa de percussió": "caixa.png",
  "clarinet": "clarinet.png",
  "contrabaix": "contrabaix.png",
  "corn anglès": "corn-angles.png",
  "corneta": "corneta.png",
  "fagot": "fagot.png",
  "fiscorn": "fiscorn.png",
  "flabiol": "flabiol.png",
  "flauta": "flauta.png",
  "piccolo": "piccolo.png",
  "sac de gemecs": "sac-de-gemecs.png",
  "surdo": "surdo.png",
  "tamborí": "tambori.png",
  "caixó": "caixo.png",
  "castanyoles": "castanyoles.png",
  "contrafagot": "contrafagot.png",
  "dolçaina": "dolcaina.png",
  "flauta travessera": "flauta-travessera.png",
  "guitarra elèctrica": "guitarra-electrica.png",
  "veu": "veu.png",
  "violí": "violi.png",
  "llaüt": "llaut.png",
  "clarinet baix": "clarinet-baix.png",
  "oboè": "oboe.png",
  "saxofon soprano": "saxo-soprano.png",
  "saxofon alto": "saxo-alto.png",
  "saxofon tenor": "saxo-tenor.png",
};

// Nota musical genèrica per als instruments que encara no tenen una icona
// pròpia dibuixada (p. ex. "Gralla dolça", "Trombó"...) — així totes les
// bombolles d'instrument en tenen sempre una, mai en queda cap sense.
const GENERIC_INSTRUMENT_ICON = "data:image/svg+xml;utf8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>'
);

// Instruments personalitzats (afegits des del selector amb la icona d'un
// altre instrument): registre en memòria que l'app omple en carregar-se —
// al servidor i al client — a partir de la taula custom_instruments.
export type CustomInstrument = { name: string; icon: string };
const CUSTOM_INSTRUMENTS = new Map<string, CustomInstrument>();
export function registerCustomInstruments(list: CustomInstrument[]) {
  list.forEach((c) => { if (c.name && c.name.trim()) CUSTOM_INSTRUMENTS.set(c.name.trim().toLowerCase(), { name: c.name.trim(), icon: c.icon || "" }); });
}
// Els personalitzats són propis de cada compte: el layout (servidor) hi
// crida a cada petició amb NOMÉS els de qui ha fet la petició — buidant
// abans el registre, si no, en un procés Node reutilitzat entre peticions
// (habitual a producció) hi quedarien acumulats per sempre els d'altres
// comptes que hi haguessin passat abans. registerCustomInstruments() es
// manté additiu perquè l'InstrumentPicker (client) l'usa per afegir-ne un
// de nou sense perdre la resta que ja tenia carregada.
export function resetCustomInstruments(list: CustomInstrument[]) {
  CUSTOM_INSTRUMENTS.clear();
  registerCustomInstruments(list);
}
export function customInstrumentList(): CustomInstrument[] {
  return Array.from(CUSTOM_INSTRUMENTS.values()).sort((a, b) => a.name.localeCompare(b.name, "ca"));
}

export function instrumentIconFor(name: string): string {
  const key = (name || "").trim().toLowerCase();
  const file = INSTRUMENT_ICON_FILES[key] || CUSTOM_INSTRUMENTS.get(key)?.icon;
  return file ? "/instruments/" + file : GENERIC_INSTRUMENT_ICON;
}

// Com s'encaixa la icona dins la rodona d'una formació:
//   cut   el dibuix ja està tallat en rodó i l'omple, amb la punta sortint-ne;
//   flat  no té punta (percussió, teclats): hi va sencer, sense tocar la vora;
//   tip   la resta: sencer, amb la punta sortint una mica per dalt a la dreta.
const ICON_CUT = new Set(["clarinet", "clarinet-baix", "contrafagot", "dolcaina", "fagot", "flauti", "gralla", "oboe", "piccolo", "saxo-alto", "saxo-bariton", "saxo-soprano", "saxo-tenor", "tarota", "tenora", "tible", "trombo", "trompeta"]);
const ICON_FLAT = new Set(["acordio", "bateria", "bombo", "bongos", "caixa", "caixa-de-ritmes", "caixo", "campanes-tubulars", "castanyoles", "celesta", "contrasurdo", "darbukka", "glockenspiel", "gong", "harmonica", "maraques", "melodica", "metallofon", "orgue", "pandereta", "pandero", "piano", "plats", "sintetitzador", "surdo", "tabal", "tabal-fondo", "tabal-valencia", "tambori", "timbal", "timbal-de-llauto", "timbala", "triangle", "vibrafon", "xequere", "xilofon"]);
export function instrumentIconFit(src: string): "cut" | "tip" | "flat" {
  const file = /^\/instruments\/(.+)\.png$/.exec(src)?.[1];
  return !file || ICON_FLAT.has(file) ? "flat" : ICON_CUT.has(file) ? "cut" : "tip";
}

// Icones entre les quals triar per a un instrument personalitzat: una per
// fitxer, etiquetada amb el primer instrument que la fa servir.
export const INSTRUMENT_ICON_CHOICES: { file: string; label: string }[] = (() => {
  const seen = new Map<string, string>();
  Object.entries(INSTRUMENT_ICON_FILES).forEach(([k, f]) => { if (!seen.has(f)) seen.set(f, k.charAt(0).toUpperCase() + k.slice(1)); });
  return Array.from(seen, ([file, label]) => ({ file, label })).sort((a, b) => a.label.localeCompare(b.label, "ca"));
})();

export const TAG_HUE: Record<string, number> = {
  "Rock": 290, "Pop": 340, "Indie": 250, "Electrònica": 200, "Jazz": 170, "Flamenc/Rumba": 25, "Hip-hop": 60, "Folk/Tradicional": 110,
};

// Els gèneres predefinits (TAG_HUE) tenen un to triat a mà; qualsevol altra
// etiqueta (lliure, com les de les cançons) en treu un de derivat del seu
// nom — estable sempre i diferent per a cada nom diferent.
export function tagColors(tag: string): { color: string; bg: string } {
  const h = TAG_HUE.hasOwnProperty(tag) ? TAG_HUE[tag] : hashStr(tag) % 360;
  return { color: `oklch(var(--tag-l) 0.14 ${h})`, bg: `oklch(0.72 0.14 ${h} / 0.16)` };
}

const TAG_ICON_PATHS: Record<string, string> = {
  "Rock": '<path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle>',
  "Pop": '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v1a7 7 0 0 1-14 0v-1"></path><line x1="12" y1="18" x2="12" y2="22"></line><line x1="8" y1="22" x2="16" y2="22"></line>',
  "Indie": '<path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle>',
  "Electrònica": '<path d="M3 18v-6a9 9 0 0 1 18 0v6"></path><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"></path>',
  "Jazz": '<circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="3"></circle>',
  "Flamenc/Rumba": '<path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle>',
  "Hip-hop": '<path d="M3 18v-6a9 9 0 0 1 18 0v6"></path><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"></path>',
  "Folk/Tradicional": '<circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="3"></circle>',
};

function bandInitials(name: string): string {
  const words = String(name || "").split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

function xmlEscape(str: string): string {
  return String(str == null ? "" : str).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[ch] as string));
}

function hashStr(str: string): number {
  const s = str || "";
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  // Mesclador d'avalanxa (estil Murmur3) perquè cadenes similars com "b1"/"b2" acabin ben repartides.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return Math.abs(h);
}

// Cada grup té un color propi (derivat del seu id), independent del gènere/etiqueta.
export function bandColorHue(id: string): number {
  return hashStr(id) % 360;
}

export function bandColor(id: string): { color: string; bg: string } {
  const h = bandColorHue(id);
  return { color: `oklch(0.72 0.14 ${h})`, bg: `oklch(0.72 0.14 ${h} / 0.16)` };
}

/** Un grup sense logo: les inicials sobre els seus colors, com en crear-lo; si no en té, sobre uns de propis. */
export function bandPhotoDataUri(b: { id: string; name: string; tags?: string[]; color1?: string; color2?: string }): string {
  const primaryTag = (b.tags && b.tags[0]) || "";
  const h = bandColorHue(b.id);
  const icon = TAG_ICON_PATHS.hasOwnProperty(primaryTag) ? TAG_ICON_PATHS[primaryTag] : TAG_ICON_PATHS["Rock"];
  const h2 = (h + 35 + (hashStr(b.id + "x") % 25)) % 360, own = !!(b.color1 && b.color2);
  const svg = (
    `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${own ? xmlEscape(b.color1!) : `hsl(${h},55%,38%)`}"/>` +
    `<stop offset="1" stop-color="${own ? xmlEscape(b.color2!) : `hsl(${h2},50%,20%)`}"/>` +
    `</linearGradient></defs>` +
    `<rect width="300" height="300" fill="url(#g)"/>` +
    `<g transform="translate(150,150)" opacity="0.18">` +
    `<g transform="translate(-70,-70) scale(5.8)" fill="none" stroke="#fff" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">${icon}</g>` +
    `</g>` +
    `<text x="150" y="168" font-family="Space Grotesk,Arial,sans-serif" font-size="72" font-weight="700" fill="white" fill-opacity="0.92" text-anchor="middle">${xmlEscape(groupInitials(b.name))}</text>` +
    `</svg>`
  );
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

// Cada persona té un color propi (derivat del seu nom), en el mateix estil que els grups.
export function personColorHue(name: string): number {
  return hashStr(name) % 360;
}

// Variant amb els colors del grup (per a les targetes chroma de l'equip).
export function personPhotoDataUriColored(name: string, c1: string, c2: string): string {
  const svg = (
    `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${xmlEscape(c1)}"/>` +
    `<stop offset="1" stop-color="${xmlEscape(c2)}"/>` +
    `</linearGradient></defs>` +
    `<rect width="300" height="300" fill="url(#g)"/>` +
    `<text x="150" y="172" font-family="Space Grotesk,Arial,sans-serif" font-size="86" font-weight="700" fill="white" fill-opacity="0.95" text-anchor="middle">${xmlEscape(bandInitials(name))}</text>` +
    `</svg>`
  );
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

export function personPhotoDataUri(name: string): string {
  const h = personColorHue(name);
  const h2 = (h + 35 + (hashStr(name + "x") % 25)) % 360;
  const svg = (
    `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="hsl(${h},55%,40%)"/>` +
    `<stop offset="1" stop-color="hsl(${h2},50%,22%)"/>` +
    `</linearGradient></defs>` +
    `<rect width="300" height="300" fill="url(#g)"/>` +
    `<text x="150" y="172" font-family="Space Grotesk,Arial,sans-serif" font-size="86" font-weight="700" fill="white" fill-opacity="0.95" text-anchor="middle">${xmlEscape(bandInitials(name))}</text>` +
    `</svg>`
  );
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}
