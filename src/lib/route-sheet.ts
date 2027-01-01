import type { Concert } from "./types";
import { mapsHrefFor } from "./nav-app";
import { mainPhaseIndex, mainStart, withMainStart, writtenHour, type HourOf } from "./event-hour";
import { cleanMeals, dietesIndex, type MealPlace } from "./meals";
import { isConcertPhase } from "./phase-times";
import { asCurrency, type Currency } from "./format";
import { normalize } from "./text";

export const RS_SECTION_ICONS: Record<string, string> = {
  "Informació general": '<circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line>',
  "Lloc": '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle>',
  "Contactes": '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle>',
  "Horaris": '<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>',
  "Hospitalitat": '<path d="M18 8h1a4 4 0 0 1 0 8h-1"></path><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path><line x1="6" y1="1" x2="6" y2="4"></line><line x1="10" y1="1" x2="10" y2="4"></line><line x1="14" y1="1" x2="14" y2="4"></line>',
  "Detalls": '<path d="M4 6h16"></path><path d="M4 11h16"></path><path d="M4 16h10"></path>',
  "Detalls tècnics": '<circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>',
};

export const RS_LLOC_ICONS: Record<string, string> = {
  "adreça": '<path d="M12 1a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v1a7 7 0 0 1-14 0v-1"></path><line x1="12" y1="18" x2="12" y2="22"></line><line x1="8" y1="22" x2="16" y2="22"></line>',
  "descàrrega": '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line>',
  "parking": '<circle cx="12" cy="12" r="9.5"></circle><text x="12" y="16.3" text-anchor="middle" font-size="12.5" font-weight="700" font-family="Inter,sans-serif" stroke="none" fill="currentColor">P</text>',
};
RS_LLOC_ICONS["actuació"] = RS_LLOC_ICONS["adreça"];
RS_LLOC_ICONS["pàrquing"] = RS_LLOC_ICONS["parking"];

// Els tres llocs fixos del full de ruta. "Adreça" i "Parking" són els noms
// d'abans d'"Actuació" i "Pàrquing": es reconeixen igual.
export type LlocKind = "actuacio" | "descarrega" | "parking" | "";
export function llocKind(label?: string | null): LlocKind {
  const l = (label || "").trim().toLowerCase();
  return l === "actuació" || l === "adreça" ? "actuacio" : l === "descàrrega" ? "descarrega" : l === "pàrquing" || l === "parking" ? "parking" : "";
}


// "link" és propi de Descàrrega/Parking (l'enllaç de Google Maps, separat
// dels detalls de text lliure que ja hi havia a "value").
// "address", "lat" i "lon": l'adreça triada del cercador (comprovada) d'un
// lloc fix. A l'Actuació, l'adreça és la del concert: les coordenades només
// valen mentre "address" hi coincideixi.
export type LlocItem = {
  // Identificador fix de la fila: el destí d'un viatge hi queda vinculat, i no
  // canvia encara que se li canviï el nom o l'adreça (vegeu withLlocIds).
  id?: string;
  label: string; value: string; plates?: string; link?: string; address?: string; lat?: number; lon?: number; placeId?: string;
  // La fila de l'actuació (l'adreça del concert): es reconeix per aquesta
  // marca, no pel nom, que es pot canviar.
  actuacio?: boolean;
  // El pàrquing dels vehicles, amb la mateixa idea. El número de vehicles n'és
  // una extensió: va en una fila a part de la llista, però fan un sol bloc
  // (vegeu packLloc).
  parking?: boolean;
  // La icona triada per al grup o el bolo; sense, la que toca pel tipus de lloc (vegeu llocIcon).
  icon?: LlocIcon;
  // El color del punt al mapa; sense, lila a l'actuació i groc a la resta.
  color?: LlocColor;
};
// Les icones que pot tenir un lloc, amb el nom de cadascuna.
export const LLOC_ICONS = {
  gig: "Actuació", load: "Descàrrega", parking: "Pàrquing", door: "Accés", hanger: "Camerino", music: "Escenari", flag: "Bandera", bus: "Autocar",
  coffee: "Bar", meal: "Menjar", hotel: "Dormir", ticket: "Taquilla", store: "Magatzem", info: "Informació", star: "Destacat", dot: "Punt",
  meetup: "Punt de trobada", map: "Mapa", pin: "Xinxeta", van: "Furgoneta", car: "Cotxe", train: "Tren", plane: "Avió", fuel: "Benzinera", charge: "Càrrega elèctrica", wc: "Lavabos", shower: "Dutxa", aid: "Farmaciola", key: "Clau", camera: "Càmera", house: "Casa", beach: "Platja", lift: "Ascensor", stairs: "Escales", shirt: "Marxandatge",
} as const;
export type LlocIcon = keyof typeof LLOC_ICONS;
// Els colors que pot tenir. Clars, perquè la icona fosca de dins s'hi llegeixi i
// es vegin tant al mapa fosc com, amb la vora blanca, al clar.
export const LLOC_COLORS = {
  groc: { name: "Groc", hex: "#f0b45c" },
  taronja: { name: "Taronja", hex: "#ff8a4c" },
  vermell: { name: "Vermell", hex: "#ff7070" },
  rosa: { name: "Rosa", hex: "#ff8fc7" },
  lila: { name: "Lila", hex: "#a490ff" },
  blau: { name: "Blau", hex: "#6cb6ff" },
  turquesa: { name: "Turquesa", hex: "#46d3c4" },
  verd: { name: "Verd", hex: "#8fd45a" },
} as const;
export type LlocColor = keyof typeof LLOC_COLORS;
export type ContactItem = { role: string; name: string; phone: string; company: string };
export type ScheduleItem = { phase: string; start: string; end: string; highlight?: boolean; notes?: string; auto?: "placed" | "moved"; main?: boolean }; // main: la de l'esdeveniment, que en porta l'hora (vegeu event-hour.ts); highlight: ressaltada, surt en negreta; notes: comentaris de la fase; auto: creada sola per un restaurant i encara sense hora (vegeu withMealPhases)
export type HospitalitatItem = {
  label: string; value: string; included?: boolean;
  // location: l'adreça; lat/lon, si s'ha triat del cercador o d'un enllaç.
  phone?: string; location?: string; lat?: number; lon?: number; placeId?: string; parkingAvailable?: boolean; parkingPlates?: string;
  checkIn?: string; checkOut?: string; breakfastAvailable?: boolean; breakfastTime?: string;
  // Qui gestiona l'allotjament — al formulari públic de regidor, si és el
  // grup, només se'n veu el nom (vegeu HotelBlock a RouteSheetFields.tsx).
  arrangedBy?: "grup" | "promotor";
  hidden?: string[]; // només al formulari del promotor (vegeu promoterView)
  // La fila de Dietes (es reconeix per la marca, no pel nom, que es pot canviar)
  // i els seus restaurants: vegeu meals.ts.
  dietes?: boolean;
  meals?: MealPlace[];
  // S'hi queden a dormir: la nit a l'allotjament surt al recorregut dels viatges
  // del bolo, entre el bolo i la tornada (vegeu setHotelStayAction).
  stay?: boolean;
};
// "status" només s'usa per al camp especial "Contra rider": l'estat
// d'aprovació, en un cicle de 3 (mai desat com a opció predeterminada, és
// propi de cada concert — vegeu stripSectionForDefault).
// counterFile*: el document de contrarider que el promotor penja des del
// formulari públic de regidor (mai l'estat/notes, que és cosa de
// l'agència) — vegeu HotelBlock/FieldRow per l'ús.
export type TecnicItem = {
  label: string; value: string; included?: boolean; status?: "aprovat" | "no-rebut" | "esperant-canvis";
  counterFileUrl?: string; counterFileMime?: string; counterFileName?: string;
};

export type RouteSheet = {
  venuePoint?: VenuePoint; // el punt del recinte (vegeu venuePointOf)
  // Un bolo nou creat sense triar el dia: porta el d'avui només perquè en necessita un. Es
  // treu quan algú en posa un al formulari (saveConcertAction, dayChosen).
  dayPending?: boolean;
  // Ocult: la resta del grup no el veu, només qui el pot editar (vegeu lib/hidden-events.ts).
  hidden?: boolean;
  currency?: Currency; // en quina moneda són els imports, si no són euros
  lloc: LlocItem[];
  contacts: ContactItem[];
  schedule: ScheduleItem[];
  hospitalitat: HospitalitatItem[];
  tecnic: TecnicItem[];
  // Etiquetes de camps "sempre presents per defecte" (Allotjament, Pantalla
  // LED, Número de vehicles, Backline) que s'han eliminat expressament en
  // aquest concert — sense això, normalizeRouteSheet els tornaria a afegir
  // cada cop que es torna a carregar la pàgina (vegeu més avall).
  removedDefaults?: Partial<Record<"lloc" | "contacts" | "schedule" | "hospitalitat" | "tecnic", string[]>>;
  // Detalls de tot el Lloc, en una sola casella al final de la secció.
  llocNotes?: string;
};

// Plantilla de "només opcions" que un grup pot desar per secció (etiquetes,
// fases, càrrecs i interruptors — mai valors, telèfons, enllaços o dates,
// que són propis de cada concert). Es fa servir per inicialitzar el full de
// ruta de concerts nous d'aquell grup en comptes de la plantilla genèrica.
// «none»: els apartats que el grup ha deixat sense cap camp (un de buit que no hi surti té
// els de sèrie). «currency»: la moneda amb què neixen els bolos nous.
export type DefaultsSection = "lloc" | "contacts" | "schedule" | "hospitalitat" | "tecnic";
export type RouteSheetDefaults = Partial<RouteSheet> & { none?: DefaultsSection[] };

export function defaultRouteSheet(c: { venue?: string; time?: string }, bandDefault?: RouteSheetDefaults | null): RouteSheet {
  const base: RouteSheet = {
    // El recinte i la població ja es mostren sempre a dalt de tot, en
    // directe des de la pestanya Informació (mai com a camp lliure que es
    // pugui desincronitzar) — aquí només queden els detalls que sí que són
    // propis del full de ruta.
    lloc: [
      { label: "Actuació", value: "" },
      { label: "Descàrrega", value: "" },
      { label: "Pàrquing", value: "", plates: "" },
      { label: "Número de vehicles", value: "", plates: "" },
    ],
    contacts: [{ role: "", name: "", phone: "", company: "" }],
    schedule: [
      { phase: "Arribada", start: "", end: "" },
      { phase: "Muntatge", start: "", end: "" },
      { phase: "Proves de so", start: "", end: "" },
      { phase: "Concert", start: writtenHour(c.time), end: "" },
    ],
    // "included" es queda sense definir (ni sí ni no) fins que es cliqui
    // explícitament un dels dos botons (tick/creu) — no ha d'aparèixer cap
    // opció ja activada o desactivada per defecte.
    hospitalitat: [
      { label: "Dietes", value: "" },
      { label: "Catering", value: "" },
      { label: "Camerino", value: "" },
      { label: "Allotjament", value: "", phone: "", location: "", parkingPlates: "", checkIn: "", checkOut: "", breakfastTime: "" },
    ],
    tecnic: [
      { label: "Mesures escenari", value: "" },
      { label: "Tarimes", value: "" },
      { label: "Contra rider", value: "" },
      { label: "Backline", value: "" },
      { label: "Pantalla LED", value: "" },
    ],
  };
  if (bandDefault) {
    if (bandDefault.lloc && bandDefault.lloc.length) base.lloc = JSON.parse(JSON.stringify(bandDefault.lloc));
    if (bandDefault.contacts && bandDefault.contacts.length) base.contacts = JSON.parse(JSON.stringify(bandDefault.contacts));
    if (bandDefault.schedule && bandDefault.schedule.length) {
      base.schedule = (JSON.parse(JSON.stringify(bandDefault.schedule)) as ScheduleItem[]).map((ph) => (isConcertPhase(ph) ? { ...ph, start: writtenHour(c.time) } : ph));
    }
    if (bandDefault.hospitalitat && bandDefault.hospitalitat.length) base.hospitalitat = JSON.parse(JSON.stringify(bandDefault.hospitalitat));
    if (bandDefault.tecnic && bandDefault.tecnic.length) base.tecnic = JSON.parse(JSON.stringify(bandDefault.tecnic));
    for (const k of bandDefault.none || []) if (Array.isArray(base[k])) base[k] = [];
  }
  return base;
}

// Retalla una secció a només les "opcions" que en defineixen l'estructura
// (etiqueta/fase/càrrec i interruptors sí/no), descartant qualsevol detall o
// enllaç propi d'aquell concert en concret (valors, telèfons, adreces,
// matrícules, hores, noms de contacte...).
export function stripSectionForDefault<K extends keyof RouteSheet>(section: K, items: RouteSheet[K]): RouteSheet[K] {
  if (section === "lloc") {
    return (items as LlocItem[]).map((it) => ({
      label: it.label, value: "",
      // Amb un altre nom, la marca diu quin lloc és.
      ...(it.actuacio && llocKind(it.label) !== "actuacio" ? { actuacio: true } : {}),
      ...(it.parking && llocKind(it.label) !== "parking" ? { parking: true } : {}),
      ...(llocIcon(it) !== llocIcon({ ...it, icon: undefined }) ? { icon: llocIcon(it) } : {}),
      ...(llocColor(it) ? { color: llocColor(it) } : {}),
    })) as RouteSheet[K];
  }
  if (section === "contacts") {
    return (items as ContactItem[]).map((it) => ({ role: it.role, name: "", phone: "", company: "" })) as RouteSheet[K];
  }
  if (section === "schedule") {
    return (items as ScheduleItem[]).filter((it) => (it.phase || "").trim()).map((it) => ({ phase: it.phase, start: "", end: "", ...(it.highlight ? { highlight: true } : {}), ...(it.main && normalize(it.phase).trim() !== "concert" ? { main: true } : {}) })) as RouteSheet[K];
  }
  if (section === "hospitalitat") {
    return (items as HospitalitatItem[]).map((it) => ({
      label: it.label, value: "", included: it.included,
      parkingAvailable: it.parkingAvailable, breakfastAvailable: it.breakfastAvailable,
      // Els restaurants són d'aquest bolo: no es copien.
      ...(it.dietes && normalize(it.label || "").trim() !== "dietes" ? { dietes: true } : {}),
    })) as RouteSheet[K];
  }
  return (items as TecnicItem[]).map((it) => ({ label: it.label, value: "", included: it.included })) as RouteSheet[K];
}

export function rsBlankItem(section: keyof RouteSheet) {
  if (section === "contacts") return { role: "", name: "", phone: "", company: "" };
  if (section === "schedule") return { phase: "", start: "", end: "" };
  if (section === "hospitalitat") return { label: "", value: "", phone: "", location: "", parkingPlates: "", checkIn: "", checkOut: "", breakfastTime: "" };
  return { label: "", value: "" };
}

export function normalizeRouteSheet(rs: RouteSheet | null | undefined, c: { venue?: string; time?: string }, bandDefault?: RouteSheetDefaults | null): RouteSheet {
  const def = defaultRouteSheet(c, bandDefault);
  if (!rs) return { ...def, lloc: withLlocIds(def.lloc) };
  const out: RouteSheet = JSON.parse(JSON.stringify(rs));
  out.lloc = out.lloc && out.lloc.length ? out.lloc : def.lloc;
  // Noms d'abans: "Adreça" ara és "Actuació" i "Parking", "Pàrquing".
  out.lloc.forEach((it) => { const k = llocKind(it.label); if (k === "actuacio") it.label = "Actuació"; else if (k === "parking") it.label = "Pàrquing"; });
  // Una sola fila és l'actuació, i ho continua sent encara que se li canviï el nom.
  const act = out.lloc.findIndex((it) => it.actuacio === true) >= 0 ? out.lloc.findIndex((it) => it.actuacio === true)
    : out.lloc.findIndex((it) => it.actuacio === undefined && llocKind(it.label) === "actuacio");
  out.lloc.forEach((it, i) => { it.actuacio = i === act; });
  // La resta de files són llocs amb adreça (vegeu isPlaceItem). El text que hi
  // hagués d'abans: un enllaç va a l'enllaç; a la Descàrrega i el Pàrquing, als
  // Detalls del Lloc; a qualsevol altra fila, és la seva adreça.
  const notes = out.llocNotes ? [out.llocNotes] : [];
  out.lloc.forEach((it) => {
    const v = (it.value || "").trim();
    if (!isPlaceItem(it) || !v) return;
    const k = llocKind(it.label);
    if (/^https?:\/\//i.test(v)) { if (!it.link) it.link = v; }
    else if (k !== "descarrega" && k !== "parking" && !(it.address || "").trim()) it.address = v;
    else notes.push(`${it.label}: ${v}`);
    it.value = "";
  });
  out.llocNotes = notes.join("\n");
  // Una secció desada sense cap camp és que s'han esborrat tots expressament
  // (no hi ha res a dir): es queda buida, sense tornar-hi els de per defecte.
  const cleared = (k: "contacts" | "schedule" | "hospitalitat" | "tecnic") => Array.isArray(out[k]) && out[k].length === 0;
  const wasCleared = { hospitalitat: cleared("hospitalitat"), tecnic: cleared("tecnic") };
  out.contacts = Array.isArray(out.contacts) ? out.contacts : def.contacts;
  out.schedule = Array.isArray(out.schedule) ? out.schedule : def.schedule;
  out.hospitalitat = Array.isArray(out.hospitalitat) ? out.hospitalitat : def.hospitalitat;
  out.tecnic = Array.isArray(out.tecnic) ? out.tecnic : def.tecnic;

  // Abans de tornar a afegir qualsevol d'aquests camps "sempre presents per
  // defecte" que falti, es comprova que no s'hagi eliminat expressament —
  // si l'usuari l'ha esborrat, es queda esborrat per a aquest concert.
  const removed = out.removedDefaults || {};
  const isRemoved = (section: keyof typeof removed, label: string) =>
    (removed[section] || []).some((l) => l.trim().toLowerCase() === label.trim().toLowerCase());

  out.hospitalitat.forEach((it) => { if (it.label && it.label.trim().toLowerCase() === "hotel") it.label = "Allotjament"; });
  // Una sola fila és la de Dietes, i ho continua sent encara que se li canviï el nom.
  const dietes = dietesIndex(out.hospitalitat);
  out.hospitalitat = out.hospitalitat.map(({ dietes: _, meals, ...it }, i) => ({
    ...it, ...(i === dietes ? { dietes: true } : normalize(it.label || "").trim() === "dietes" ? { dietes: false } : {}),
    ...(i === dietes && Array.isArray(meals) ? { meals: cleanMeals(meals) } : {}),
  }));
  // Si el grup els ha tret dels seus camps predeterminats, no hi tornen.
  const named = <T extends { label: string }>(list: T[], label: string) => list.filter((it) => (it.label || "").trim().toLowerCase() === label).slice(0, 1);
  let seenAllotjament = false;
  out.hospitalitat = out.hospitalitat.filter((it) => {
    const isAllotjament = it.label && it.label.trim().toLowerCase() === "allotjament";
    if (!isAllotjament) return true;
    if (seenAllotjament) return false;
    seenAllotjament = true;
    return true;
  });
  if (!seenAllotjament && !wasCleared.hospitalitat && !isRemoved("hospitalitat", "allotjament")) out.hospitalitat = out.hospitalitat.concat(named(def.hospitalitat, "allotjament"));

  let seenPantallaLed = false;
  out.tecnic = out.tecnic.filter((it) => {
    const isLed = it.label && it.label.trim().toLowerCase() === "pantalla led";
    if (!isLed) return true;
    if (seenPantallaLed) return false;
    seenPantallaLed = true;
    return true;
  });
  if (!seenPantallaLed && !wasCleared.tecnic && !isRemoved("tecnic", "pantalla led")) out.tecnic = out.tecnic.concat(named(def.tecnic, "pantalla led"));

  // Camps nous que un full de ruta ja desat abans de la seva existència no
  // té: s'afegeixen (un cop) al final, mai duplicats — tret que l'usuari ja
  // els hagi esborrat expressament per a aquest concert.
  out.lloc = withLlocIds(packLloc(out.lloc));
  const hasBackline = out.tecnic.some((it) => it.label && it.label.trim().toLowerCase() === "backline");
  if (!hasBackline && !wasCleared.tecnic && !isRemoved("tecnic", "backline")) {
    const def3 = def.tecnic.find((it) => it.label.trim().toLowerCase() === "backline");
    if (def3) out.tecnic = out.tecnic.concat([def3]);
  }

  return out;
}

// Posa identificador a les files de Lloc que encara no en tenen. Surt del nom
// (i sempre és el mateix mentre no es desi), de manera que els bolos d'abans no
// s'han de tocar: en desar el full de ruta ja queda escrit.
export function withLlocIds(items: LlocItem[]): LlocItem[] {
  const used = new Set<string>();
  const taken = new Set(items.map((it) => it.id).filter(Boolean));
  return items.map((it) => {
    if (it.id && !used.has(it.id)) { used.add(it.id); return it; }
    const base = normalize(it.label || "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "lloc";
    let id = base;
    for (let n = 2; used.has(id) || taken.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return { ...it, id };
  });
}

// L'"Adreça" del full de ruta és el mateix camp que "Informació general"
// (mai un text lliure propi seu — vegeu RouteSheetEditor), així que
// qualsevol comprovació de completesa o vista n'ha de fer servir sempre la
// del concert, mai el valor que hi hagués desat abans de vincular-los (que
// quedaria congelat).
export function withLiveAddress(lloc: LlocItem[] | undefined, address: string): LlocItem[] {
  return (lloc || []).map((it) =>
    isActuacioItem(it) ? { ...it, value: address || it.value } : it
  );
}

// La fila de l'actuació: la que en porta la marca; en un full de ruta que
// encara no s'ha normalitzat, la que es diu Actuació/Adreça.
export function isActuacioItem(it: LlocItem): boolean {
  return it.actuacio === true || (it.actuacio === undefined && llocKind(it.label) === "actuacio");
}
// La icona d'un lloc: la triada o, si no, la del tipus que és.
export function llocIcon(it: LlocItem): LlocIcon {
  if (it.icon && Object.hasOwn(LLOC_ICONS, it.icon)) return it.icon;
  return isActuacioItem(it) ? "gig" : isParkingItem(it) ? "parking" : llocKind(it.label) === "descarrega" ? "load" : "dot";
}
// El color triat, si n'hi ha.
export function llocColor(it: Pick<LlocItem, "color">): LlocColor | undefined {
  return it.color && Object.hasOwn(LLOC_COLORS, it.color) ? it.color : undefined;
}
// Canviar el nom d'un lloc no el fa canviar de tipus ni d'icona.
export function renameLloc(it: LlocItem, label: string): LlocItem {
  return { ...it, label, ...(isActuacioItem(it) ? { actuacio: true } : isParkingItem(it) ? { parking: true } : !it.icon && llocIcon(it) !== "dot" ? { icon: llocIcon(it) } : {}) };
}
// Com es diu el lloc de l'esdeveniment: el nom que se li ha posat al full de
// ruta o, si no se li ha canviat, "" (cada pantalla hi posa el seu).
export function gigSpot(lloc: LlocItem[]): { name: string; icon: LlocIcon; color?: LlocColor } {
  const it = lloc.find(isActuacioItem), name = (it?.label || "").trim(), color = it && llocColor(it);
  return { name: llocKind(name) === "actuacio" ? "" : name, icon: it ? llocIcon(it) : "gig", ...(color ? { color } : {}) };
}
// El Pàrquing i el Número de vehicles són un sol bloc: sempre van junts, i el
// número no hi és mai sense el pàrquing. Si un bolo antic només té el número, es
// torna a posar el pàrquing; si no hi ha res escrit, no es mostra cap dels dos.
export const isVehicleCount = (it: LlocItem): boolean => (it.label || "").trim().toLowerCase() === "número de vehicles";
export const isParkingItem = (it: LlocItem): boolean => it.parking === true || (it.parking === undefined && llocKind(it.label) === "parking");
export function packLloc(items: LlocItem[]): LlocItem[] {
  const count = items.find(isVehicleCount), rest = items.filter((it) => it !== count);
  let at = rest.findIndex((it) => it.parking === true);
  if (at < 0) at = rest.findIndex(isParkingItem);
  if (at < 0) {
    if (!count || !(String(count.value || "").trim() || (count.plates || "").trim())) return rest;
    at = items.indexOf(count);
    rest.splice(at, 0, { label: "Pàrquing", value: "" });
  }
  return rest.flatMap((it, i) => (i === at ? [{ ...it, parking: true }, count || { label: "Número de vehicles", value: "", plates: "" }] : [it.parking ? { ...it, parking: undefined } : it]));
}
// Què diu el bloc dels vehicles al full de ruta: «2 vehicles» i les matrícules.
export function parkingInfo(lloc: LlocItem[]): { count: string; plates: string[] } {
  const rows = [lloc.find(isParkingItem), lloc.find(isVehicleCount)];
  const n = String(rows[1]?.value || "").trim();
  const plates = rows.flatMap((it) => (it?.plates || "").split(/[,;\n]+/)).map((p) => p.trim()).filter(Boolean);
  return { count: !n ? "" : /^\d+$/.test(n) ? `${n} ${n === "1" ? "vehicle" : "vehicles"}` : n, plates: [...new Set(plates)] };
}
// El punt exacte del recinte, desat en triar-lo d'una llista o d'un enllaç. Va
// lligat a l'adreça: si s'ha canviat després, ja no val. És el que obren els
// mapes, que buscant-lo pel nom en poden sortir uns quants.
export type VenuePoint = { address: string; lat: number; lon: number; placeId?: string };
export function cleanVenuePoint(p: unknown): VenuePoint | null {
  const v = p as Partial<VenuePoint> | null | undefined, address = String(v?.address || "").trim().slice(0, 300);
  return address && Number.isFinite(v?.lat) && Number.isFinite(v?.lon) && Math.abs(v!.lat!) <= 90 && Math.abs(v!.lon!) <= 180 ? { address, lat: v!.lat!, lon: v!.lon!, ...(/^[\w-]{10,200}$/.test(v!.placeId || "") ? { placeId: v!.placeId } : {}) } : null;
}
export function venuePointOf(c: { address?: string; routeSheet?: unknown }): { lat: number; lon: number; placeId?: string } | null {
  const rs = c.routeSheet as Partial<RouteSheet> | null | undefined, address = (c.address || "").trim();
  if (!rs || !address) return null;
  const act = Array.isArray(rs.lloc) ? rs.lloc.find(isActuacioItem) : undefined;
  const p = [rs.venuePoint, act].find((x) => x && typeof x.lat === "number" && typeof x.lon === "number" && (x.address || "").trim() === address);
  return p ? { lat: p.lat!, lon: p.lon!, ...(p.placeId ? { placeId: p.placeId } : {}) } : null;
}
// Una fila de Lloc amb adreça (Descàrrega, Pàrquing o qualsevol altra, es digui
// com es digui): totes menys l'actuació, el Número de vehicles i el Recinte.
export function isPlaceItem(it: LlocItem): boolean {
  return !isActuacioItem(it) && !isVehicleCount(it) && (it.label || "").trim().toLowerCase() !== "recinte";
}

// Enllaç de Google Maps d'un camp de Lloc (Descàrrega/Parking): l'"Enllaç"
// desat si n'hi ha, si no un de construït a partir del text de "Detalls" —
// mateix criteri que RouteSheetPreviewDoc, per si cal en algun altre lloc
// (com la vista del dia de bolo). Retorna "" si no hi ha res d'aprofitable.
export function llocItemMapsHref(item: LlocItem | undefined, navApp?: string): string {
  if (!item) return "";
  // Una adreça triada del cercador mana: és la comprovada.
  if (item.address && item.address.trim()) return mapsHrefFor(navApp, item.address.trim(), item);
  const value = item.value || "";
  const legacyValueIsLink = !item.link && !!value && /^https?:\/\//i.test(value.trim());
  const link = item.link && item.link.trim() ? item.link.trim() : legacyValueIsLink ? value.trim() : "";
  if (link) return link;
  const text = legacyValueIsLink ? "" : value;
  return text.trim() ? mapsHrefFor(navApp, text) : "";
}

// Què compta per tenir el full de ruta complet, secció per secció. Un sol
// criteri per a tot arreu: el comptador de cada secció de l'editor (i del
// formulari compartit), la barra de dalt de la fitxa ("què falta" i el %),
// el % de la llista i la marca de complet.
//  - Lloc: l'actuació, la seva adreça (la d'Informació general); cada lloc
//    (Descàrrega, Pàrquing...), la seva ubicació. El número de vehicles i les
//    matrícules són informació addicional: no compten.
//  - Contactes: una fila feta quan té càrrec, nom, telèfon i empresa.
//  - Horaris: una fase feta quan té nom i alguna hora (la del Concert, l'hora exacta).
//  - Hospitalitat: un detall escrit o el sí/no ja marcat.
//  - Tècnic: un detall escrit; la Pantalla LED, el sí/no; el Contra rider, aprovat.
// Una secció sense cap camp (0/0) és completa: no hi ha res a dir.
// Els camps que no viuen a les files: l'adreça i l'hora de l'esdeveniment.
export type RsLive = HourOf & { address?: string };
export type RsCheck = { label: string; done: boolean };
export function rsSectionChecks(rs: Partial<RouteSheet> | null | undefined, section: keyof RouteSheet, live: RsLive): RsCheck[] {
  if (!rs) return [];
  const has = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== "";
  if (section === "lloc") {
    return ((rs.lloc || []) as LlocItem[])
      .filter((it) => !isVehicleCount(it))
      .map((it) => ({
        label: it.label || "Lloc",
        done: isActuacioItem(it) ? has(live.address) || has(it.address) || has(it.value)
          : isPlaceItem(it) ? has(it.address) || has(it.link) || has(it.value) : has(it.value),
      }));
  }
  if (section === "contacts") {
    return ((rs.contacts || []) as ContactItem[]).map((it) => ({
      label: "Contacte" + (it.role || it.name ? ": " + (it.role || it.name) : ""),
      done: has(it.role) && has(it.name) && has(it.phone) && has(it.company),
    }));
  }
  if (section === "schedule") {
    return withMainStart(rs.schedule as ScheduleItem[] | undefined, live).map((it) => ({
      label: "Horari: " + (it.phase || "fase"), done: has(it.phase) && (has(it.start) || has(it.end)),
    }));
  }
  if (section === "hospitalitat") {
    return ((rs.hospitalitat || []) as HospitalitatItem[]).map((it) => ({ label: it.label || "Hospitalitat", done: has(it.value) || it.included !== undefined }));
  }
  if (section === "tecnic") {
    return ((rs.tecnic || []) as TecnicItem[]).map((it) => {
      const label = (it.label || "").trim().toLowerCase();
      const done = label === "pantalla led" ? it.included !== undefined : has(it.value) || (label === "contra rider" && it.status === "aprovat");
      return { label: it.label || "Detall tècnic", done };
    });
  }
  return [];
}
export const RS_SECTIONS = ["lloc", "contacts", "schedule", "hospitalitat", "tecnic"] as const;
export function rsSectionStats(rs: Partial<RouteSheet> | null | undefined, section: keyof RouteSheet, live: RsLive): { filled: number; total: number } {
  const checks = rsSectionChecks(rs, section, live);
  return { filled: checks.filter((x) => x.done).length, total: checks.length };
}

// Percentatge del full de ruta (0-100): les mateixes comprovacions de totes
// les seccions, sumades.
export function rsCompletionPercent(c: Concert): number {
  const rs = c.routeSheet as RouteSheet | null | undefined;
  if (!rs || !Array.isArray(rs.lloc)) return 0;
  const all = RS_SECTIONS.flatMap((s) => rsSectionChecks(rs, s, c));
  if (!all.length) return 100;
  return Math.round((all.filter((x) => x.done).length / all.length) * 100);
}

export function rsIsComplete(c: Concert): boolean {
  const rs = c.routeSheet as RouteSheet | null | undefined;
  if (!rs || !Array.isArray(rs.lloc)) return false; // encara sense full de ruta
  return RS_SECTIONS.every((s) => rsSectionChecks(rs, s, c).every((x) => x.done));
}

export function formatPhoneDisplay(phone?: string): string {
  if (!phone) return "";
  const digits = phone.replace(/[^\d]/g, "");
  if (!digits) return phone;
  const hasPlus = phone.trim().indexOf("+") === 0;
  let cc = "", rest = digits;
  if (hasPlus || digits.length > 9) {
    const ccLen = digits.length - 9;
    if (ccLen > 0 && ccLen <= 3) { cc = digits.slice(0, ccLen); rest = digits.slice(ccLen); }
  }
  const groups = rest.match(/.{1,3}/g) || [rest];
  return (cc ? "+" + cc + " " : "") + groups.join(" ");
}

// Té alguna cosa escrita aquesta fila del full de ruta? Per demanar
// confirmació abans d'eliminar-la — una fila buida s'esborra directament.
// L'etiqueta/fase/càrrec no compta (ve preomplerta per defecte); sí els
// valors, telèfons, enllaços, hores, matrícules, interruptors ja marcats...
// "live" són els camps compartits amb Informació general (l'Adreça i l'hora
// exacta de la fase "Concert"), que no viuen dins la fila.
export function rsItemHasContent(section: keyof RouteSheet, item: unknown, live?: RsLive): boolean {
  if (!item || typeof item !== "object") return false;
  const it = item as Record<string, unknown>;
  const has = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== "";
  const label = String(it.label || it.phase || "").trim().toLowerCase();
  if (section === "lloc") return has(it.value) || has(it.link) || has(it.plates) || has(it.address) || (isActuacioItem(it as unknown as LlocItem) && has(live?.address));
  if (section === "contacts") return has(it.name) || has(it.phone) || has(it.company);
  // Una fase nova neix amb hora: mentre no té nom, no hi ha res escrit.
  if (section === "schedule") return !label ? has(it.notes) : has(it.end) || has(mainPhaseIndex([it as unknown as ScheduleItem], { kind: live?.kind }) === 0 ? mainStart(it as { start?: string }, live || {}) : it.start);
  if (section === "hospitalitat") {
    return has(it.value) || it.included !== undefined || has(it.phone) || has(it.location) || has(it.checkIn) || has(it.checkOut)
      || has(it.breakfastTime) || has(it.parkingPlates) || it.parkingAvailable !== undefined || it.breakfastAvailable !== undefined || has(it.arrangedBy)
      || (Array.isArray(it.meals) && it.meals.length > 0);
  }
  if (section === "tecnic") return has(it.value) || it.included !== undefined || has(it.status) || has(it.counterFileName);
  return false;
}

// Què s'elimina en treure una fila del full de ruta: "la fase «Arribada»",
// "el contacte «Marta»"... "short" és el mateix sense el nom, per al botó.
export function rsRemoveLabel(section: string, item: unknown): { full: string; short: string } {
  const it = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
  const short = section === "contacts" ? "el contacte" : section === "schedule" ? "la fase" : "el camp";
  const name = String((section === "contacts" ? it.name || it.role : it.phase || it.label) || "").trim();
  return { short, full: name ? `${short} «${name}»` : short };
}

export function rsFormatDuration(start?: string, end?: string): string {
  if (!start || !end) return "";
  const sp = start.split(":").map(Number), ep = end.split(":").map(Number);
  const sMin = sp[0] * 60 + sp[1], eMin = ep[0] * 60 + ep[1];
  const diff = (eMin - sMin + 1440) % 1440;
  if (diff === 0) return "";
  const h = Math.floor(diff / 60), m = diff % 60;
  return h > 0 ? h + "h " + String(m).padStart(2, "0") + "'" : m + "'";
}

// "Es queden a dormir" (HospitalitatItem.stay) només es canvia des dels viatges
// del bolo: en desar el full de ruta sencer, l'allotjament conserva el que ja
// hi havia desat, encara que l'editor s'hagués obert abans de canviar-ho.
// El punt del recinte (vegeu venuePointOf), si falta triar el dia, si és ocult i la moneda tampoc no són cosa de l'editor.
export function keepHotelStay(sent: unknown, current: unknown): unknown {
  const { venuePoint, dayPending, hidden, currency } = (current as RouteSheet | null) || ({} as Partial<RouteSheet>);
  const incoming = sent && typeof sent === "object" ? { ...sent, venuePoint, dayPending, hidden, currency } : sent;
  const isHotel = (it: { label?: string } | null) => ["allotjament", "hotel"].includes(String(it?.label || "").trim().toLowerCase());
  const list = (rs: unknown) => (rs && typeof rs === "object" && Array.isArray((rs as RouteSheet).hospitalitat) ? (rs as RouteSheet).hospitalitat : null);
  const now = list(current)?.find(isHotel)?.stay === true;
  const next = list(incoming);
  if (!next) return incoming;
  return { ...(incoming as object), hospitalitat: next.map((it) => {
    if (!isHotel(it)) return it;
    const { stay: _, ...rest } = it;
    return now ? { ...rest, stay: true } : rest;
  }) };
}

/** En quina moneda són els imports d'un esdeveniment. */
export const currencyOf = (c: { routeSheet?: unknown }): Currency => asCurrency((c.routeSheet as RouteSheet | null | undefined)?.currency);
/** Si un esdeveniment és ocult per a la resta del grup. */
export const isHidden = (c: { routeSheet?: unknown }): boolean => (c.routeSheet as RouteSheet | null | undefined)?.hidden === true;

/** Si d'un esdeveniment encara no se n'ha triat el dia (vegeu RouteSheet.dayPending). */
export const dayPending = (c: { routeSheet?: unknown }): boolean => (c.routeSheet as RouteSheet | null | undefined)?.dayPending === true;
