// Totes les adreces d'Escenari. Qui en necessita una la demana aquí: cap altre fitxer no n'escriu
// cap a mà (ho vigila tests/adreces.test.mjs). Sense dependències, perquè la fan servir el servidor,
// les pantalles, middleware.ts i el codi que corre sense cobertura (sw.js).
//
// Les carpetes (app)/concerts, (app)/grup, (app)/grups, (app)/contactes i (artist) ja no són cap adreça: hi
// queden les accions, que no es mouen perquè qui tingui l'app oberta quan es publica les pugui continuar fent servir.

/** L'adreça amb els paràmetres que tinguin valor, darrere dels que ja hi hagi. */
export function withParams(path: string, params: Record<string, string | null | undefined>): string {
  const q = Object.entries(params).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join("&");
  return q ? path + (path.includes("?") ? "&" : "?") + q : path;
}
const CODE = 6; // les lletres que identifiquen una carpeta
const one = (root: string) => (id: string) => `${root}/${encodeURIComponent(id)}`;

const EVENTS = "/esdeveniments", STAGE = "/mode-escenari", ACCOUNT = "/compte";

// Les pantalles del grup obert: cada pestanya i el que té a dins. Totes són la mateixa peça
// (app/(app)/(grup)/layout.tsx): passar de l'una a l'altra no demana res ni tanca res.
const PLACES = {
  inici: "/inici", cancons: "/cancons", equip: "/equip",
  recursos: "/documents", documents: "/documents/riders", cotxes: "/documents/vehicles", contactes: "/documents/contactes",
  config: "/configuracio", dades: "/configuracio/dades", permisos: "/configuracio/permisos", valors: "/configuracio/valors", diners: "/configuracio/diners",
} as const;
export type GroupPlace = keyof typeof PLACES;

/** Un nom per posar-lo dins d'una adreça: «Festa Major '27» → «festa-major-27». */
export const slug = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f·]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-|-$/g, "");

export const paths = {
  // Entrar a l'app. «entry» és per on obre l'app instal·lada: només hi passa, i porta on toca.
  landing: "/", entry: "/resum", offline: "/sense-cobertura",
  onboarding: (next = "") => withParams("/onboarding", { next }), username: "/escull-usuari",
  signIn: (back = "") => withParams("/sign-in", { redirect_url: back }), signUp: (back = "") => withParams("/sign-up", { redirect_url: back }),

  // El grup obert. Una sola adreça per a cada cosa, la miri qui la miri: el servidor decideix si toca la
  // pantalla de qui porta el grup o la de qui hi toca (lib/my-groups-data.ts).
  home: (place: GroupPlace = "inici"): string => PLACES[place],
  /** Una carpeta de Documents: el nom i, al final, el que la identifica (folderAt). */
  folder: (id: string, name: string) => `${PLACES.recursos}/${[slug(name), id.slice(-CODE)].filter(Boolean).join("-")}`,
  socials: "/xarxes",
  events: EVENTS,
  event: one(EVENTS),
  eventForm: (id: string) => one(EVENTS)(id) + "/editar",
  trips: "/rutes",
  stats: "/estadistiques",
  /** Tots els contactes, no només els del grup (aquests són home("contactes")). */
  contacts: (id = "") => withParams(PLACES.contactes + "/tots", { contacte: id }),
  subs: PLACES.equip + "/suplents",
  material: one("/material"),

  // Cançons, riders i el mode escenari. «back», on es torna en sortir-ne.
  song: (id: string, back = "", backLabel = "") => withParams(one("/canco")(id), { back, backLabel }),
  rider: one("/rider"), newRider: (bandId: string) => withParams("/rider/new", { band: bandId }),
  stage: (setlistId: string, more: { concert?: string; back?: string; song?: string } = {}) => withParams(one(STAGE)(setlistId), more),
  stageSong: one(STAGE + "/song"),
  stageSongs: (ids: string[]) => `${STAGE}/multi?ids=${ids.join(",")}`,

  // L'agència.
  agency: (tab = "") => withParams("/agencia", { tab }), newAgency: "/crea-agencia",
  invoices: (id = "") => withParams("/facturacio", { factura: id }), people: "/base-de-dades",

  // El compte de cadascú.
  profile: "/perfil", library: "/biblioteca", practice: "/practica", availability: "/disponibilitat", subJobs: "/suplencies",
  joinGroup: (code = "") => withParams("/crea-grup", { code }),
  account: ACCOUNT, password: ACCOUNT + "/security",
  ai: "/ia", help: (task = "") => withParams("/ajuda", { tasca: task }),

  // El que s'envia a fora. El codi és secret: qui el té, hi entra.
  links: {
    form: one("/f"), confirm: one("/conf"), sub: one("/s"), contract: one("/ct"), approve: one("/a"), pdf: one("/m"),
    person: one("/p"), groupInvite: one("/i"), groupCode: one("/u"), agencyInvite: one("/j"),
  },
};

// El que s'obre sense compte (middleware.ts). Una per una: la resta demana haver entrat. Els
// enllaços que s'envien i els calendaris van amb el seu codi. /api/mcp (connector de ChatGPT i
// Claude) mira el seu token OAuth ell mateix i respon 401 sense: portar-lo a l'inici de sessió
// trencaria els clients. /.well-known són les metadades OAuth públiques, i /ia, la guia per
// connectar-s'hi. /api/hora només diu quina hora és; /sw.js i /sense-cobertura, el que surt sense
// connexió, no porten cap dada.
export const PUBLIC = [
  "/", "/onboarding(.*)", "/sign-in(.*)", "/sign-up(.*)", "/f/(.*)", "/m/(.*)", "/a/(.*)", "/p/(.*)", "/j/(.*)", "/i/(.*)", "/u/(.*)", "/ct/(.*)", "/conf/(.*)", "/s/(.*)",
  "/api/ics/(.*)", "/api/public-events/(.*)", "/api/cron/(.*)", "/api/file/(.*)", "/api/rider-pdf/(.*)", "/api/stripe/(.*)",
  "/api/hora", "/api/mcp", "/api/mcp/(.*)", "/.well-known/(.*)", "/ia", "/sw.js", "/sense-cobertura",
];

// ---- Les adreces d'abans ----

// N'hi ha en WhatsApps, correus i calendaris: cap no es pot trencar mai. Hi porta middleware.ts.
// Abans les pantalles de qui toca en un grup començaven per /artista, i les del grup eren /grup?tab=….
const OLD: [RegExp, string][] = [
  [/^$/, "/resum"],
  [/^\/(?:concerts|agenda|calendari)$/, EVENTS],
  [/^\/concerts\/([^/]+)\/dia$/, EVENTS + "/$1"],
  [/^\/concerts\//, EVENTS + "/"],
  [/^\/grups$/, PLACES.inici],
  [/^\/grup\/xarxes$/, "/xarxes"],
  [/^\/contactes$/, PLACES.contactes + "/tots"],
  [/^\/suplents$/, PLACES.equip + "/suplents"],
  [/^\/els-meus-grups$/, "/crea-grup"],
  [/^\/escenari-mode\//, STAGE + "/"],
];
/** On és ara el que hi havia en una adreça d'abans, amb tot el que porti al darrere; null si ja és la d'ara. */
export function moved(path: string, search = ""): string | null {
  const was = path.replace(/^\/artista(?=\/|$)/, "");
  if (was !== "/grup") {
    const old = OLD.find(([from]) => from.test(was)), to = old ? was.replace(...old) : was;
    return to === path ? null : to + search;
  }
  const q = new URLSearchParams(search), tab = q.get("tab") || "", folder = tab === "recursos" && q.get("carpeta");
  q.delete("tab"); q.delete("carpeta");
  const place = tab === "perill" ? "config" : Object.hasOwn(PLACES, tab) ? tab as GroupPlace : "inici";
  return PLACES[place] + (folder ? "/" + encodeURIComponent(folder) : "") + (q.size ? "?" + q : "");
}

// ---- Llegir una adreça ----

const plainText = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
/** Si és la pantalla «root» o una de dins. */
export const isIn = (path: string, root: string) => path === root || path.startsWith(root + "/");
/** L'esdeveniment que hi ha obert, o "": també d'una adreça d'abans (sense cobertura no passa pel servidor). */
export const eventIn = (path: string): string => plainText(new RegExp(`^${EVENTS}/([^/]+)`).exec(moved(path) || path)?.[1] || "");
/** El tros de l'adreça que diu quina carpeta de Documents hi ha oberta, o "". */
const folderPart = (path: string): string => Object.values<string>(PLACES).includes(path) ? "" : plainText(/^\/documents\/([^/]+)$/.exec(path)?.[1] || "");
/** La carpeta oberta: undefined si no n'hi ha cap a l'adreça, null si la que diu no hi és. */
export function folderAt<F extends { id: string }>(path: string, folders: F[]): F | null | undefined {
  const at = folderPart(path);
  return at ? folders.find((f) => f.id === at || f.id.slice(-CODE) === at.split("-").pop()) || null : undefined;
}
/** La pantalla del grup que és aquesta adreça, o null. */
export const placeIn = (path: string): GroupPlace | null =>
  (Object.keys(PLACES) as GroupPlace[]).find((k) => PLACES[k] === path) || (folderPart(path) ? "recursos" : null);
/** Si es pot passar de l'una a l'altra sense demanar res: són totes dues del grup, o la mateixa. */
export const sameScreen = (a: string, b: string) => a === b || (!!placeIn(a) && !!placeIn(b));
export const isStage = (path: string) => isIn(path, STAGE);
/** Les pantalles que són sempre fosques: la portada, l'entrada i el mode escenari. */
export const ALWAYS_DARK = /^\/(?:$|sign-in|sign-up|onboarding|escull-usuari|mode-escenari)/;
