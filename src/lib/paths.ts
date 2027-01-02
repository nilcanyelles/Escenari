// Totes les adreces d'Escenari. Qui en necessita una la demana aquí: cap altre fitxer no n'escriu
// cap a mà (ho vigila tests/adreces.test.mjs). Sense dependències, perquè la fan servir el servidor,
// les pantalles, middleware.ts i el codi que corre sense cobertura (sw.js).
//
// Les carpetes (app)/concerts, (app)/grup, (app)/grups, (app)/contactes, (artist), f, conf, s, a, p i j ja no són cap adreça: hi
// queden les accions, que no es mouen perquè qui tingui l'app oberta quan es publica les pugui continuar fent servir.

/** L'adreça amb els paràmetres que tinguin valor, darrere dels que ja hi hagi. */
export function withParams(path: string, params: Record<string, string | null | undefined>): string {
  const q = Object.entries(params).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join("&");
  return q ? path + (path.includes("?") ? "&" : "?") + q : path;
}
const CODE = 6; // les lletres que identifiquen una carpeta
const one = (root: string) => (id: string) => `${root}/${encodeURIComponent(id)}`;

const EVENTS = "/esdeveniments", STAGE = "/mode-escenari", ACCOUNT = "/compte";

// ---- El codi curt d'un esdeveniment, una cançó o un rider ----

// És el que mana a l'adreça («festa-major-vic-13-febrer-2027-mjx3k9p2»): el nom del davant només és per llegir-lo.
// Surt de l'identificador, sense desar res enlloc. Els que es creen a l'app porten l'hora en xifres (c1798848131088),
// que en base 36 fan 8 lletres, i més (fins a 13) com més xifres duguin al darrere. Dels altres (17 lletres, amb 8 a l'atzar
// al final) són aquestes 8, i s'han de buscar (lib/find-id.ts). La resta, que ja són curts, es queden igual.
const TAIL = /^[0-9a-f]{8}$/;
export function codeOf(id: string): string {
  const n = /^[a-z]{1,2}([1-9]\d{12,19})$/.exec(id)?.[1], short = n && BigInt(n).toString(36);
  if (short && !TAIL.test(short)) return short;
  return /^[a-z][0-9a-z]{8}[0-9a-f]{8}$/.test(id) ? id.slice(-8) : id;
}
/** De qui és un codi. «prefix», com comencen els identificadors d'aquesta mena: c, sg o rd. */
export function readCode(prefix: string, code: string): { id: string } | { tail: string } {
  if (TAIL.test(code)) return { tail: code };
  if (/^[0-9a-z]{8,13}$/.test(code)) {
    const id = prefix + [...code].reduce((n, x) => n * BigInt(36) + BigInt(parseInt(x, 36)), BigInt(0));
    if (codeOf(id) === code) return { id };
  }
  return { id: code };
}

// Les pantalles del grup obert: cada pestanya i el que té a dins. Totes són la mateixa peça
// (app/(app)/(grup)/layout.tsx): passar de l'una a l'altra no demana res ni tanca res.
const PLACES = {
  inici: "/inici", cancons: "/cancons", equip: "/equip",
  recursos: "/documents", documents: "/documents/riders", cotxes: "/documents/vehicles", contactes: "/documents/contactes",
  config: "/configuracio", dades: "/configuracio/dades", permisos: "/configuracio/permisos", valors: "/configuracio/valors", diners: "/configuracio/diners",
} as const;
export type GroupPlace = keyof typeof PLACES;
// «Tots els grups» és l'agència de qui en té una: les mateixes adreces que un grup (Inici, Cançons, Equip, Documents i
// Configuració) i aquestes dues, que només són seves.
const GROUPS = "/grups", PLAN = PLACES.config + "/pla";
/** El que demana «Tots els grups» en un enllaç, com ?grup=<el grup>. */
export const ALL = "tots";

/** Un nom per posar-lo dins d'una adreça: «Festa Major '27» → «festa-major-27». */
export function slug(name: string, max = 60): string {
  const all = name.normalize("NFD").replace(/[\u0300-\u036f·]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return all.length <= max ? all : all.slice(0, max + 1).replace(/-[^-]*$/, "").slice(0, max); // per una paraula sencera
}
/** Una cosa amb el seu nom i, al final, el codi que la identifica. */
/** La guia de l'ajuda que hi ha en marxa (components/Help.tsx), a sessionStorage. */
export const GUIDE_KEY = "escenari:guia";
const named = (root: string, id: string, name: string) => `${root}/${[slug(name, 120), encodeURIComponent(codeOf(id))].filter(Boolean).join("-")}`;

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
  /** El Calendari, pel mes d'un dia i amb aquell dia triat (lib/events-calendar.ts). */
  calendar: (day = "") => withParams(EVENTS, { vista: "mes", dia: day }),
  /** Un esdeveniment, i quina pestanya («ubicacions»…). Amb el seu nom: eventPath (lib/event-screen.ts). */
  event: (id: string, name = "", at = "") => named(EVENTS, id, name) + (at && "/" + at),
  trips: "/rutes",
  stats: "/estadistiques",
  /** Tots els contactes, no només els del grup (aquests són home("contactes")). */
  contacts: (id = "") => withParams(PLACES.contactes + "/tots", { contacte: id }),
  subs: PLACES.equip + "/suplents",
  material: one("/material"),

  // Cançons, riders i el mode escenari. «back», on es torna en sortir-ne.
  song: (id: string, name = "", back = "", backLabel = "") => withParams(named(PLACES.cancons, id, name), { back, backLabel }),
  rider: (id: string, name = "") => named(PLACES.documents, id, name), newRider: (bandId: string) => withParams(PLACES.documents + "/nou", { band: bandId }),
  stage: (setlistId: string, more: { concert?: string; back?: string; song?: string } = {}) => withParams(one(STAGE)(setlistId), more),
  stageSong: one(STAGE + "/song"),
  stageSongs: (ids: string[]) => `${STAGE}/multi?ids=${ids.join(",")}`,

  // L'agència. «agency»: una pantalla seva que també tenen els grups; l'enllaç diu que és la de tots.
  agency: (place: GroupPlace = "inici") => withParams(PLACES[place], { grup: ALL }), newAgency: "/crea-agencia",
  groups: GROUPS, newGroupHere: GROUPS + "?crea=1", plan: PLAN,
  invoices: (id = "") => withParams("/facturacio", { factura: id }), people: "/base-de-dades",

  // El compte de cadascú.
  profile: "/perfil", library: "/biblioteca", practice: "/practica", availability: "/disponibilitat", subJobs: "/suplencies",
  newGroup: "/crea-grup",
  account: ACCOUNT, password: ACCOUNT + "/security",
  ai: "/ia", help: (task = "") => withParams("/ajuda", { tasca: task }),

  // El que s'envia a fora. El codi és secret: qui el té, hi entra.
  links: {
    form: one("/formulari"), confirm: one("/confirma"), sub: one("/suplencia"), contract: one("/contracte"), approve: one("/aprova"), pdf: one("/pdf"),
    person: one("/persona"), groupInvite: one("/invitacio"), groupCode: one("/uneix-te"), agencyInvite: one("/invitacio-agencia"),
  },
};

// El que s'obre sense compte (middleware.ts). Una per una: la resta demana haver entrat. Els
// enllaços que s'envien i els calendaris van amb el seu codi. /api/mcp (connector de ChatGPT i
// Claude) mira el seu token OAuth ell mateix i respon 401 sense: portar-lo a l'inici de sessió
// trencaria els clients. /.well-known són les metadades OAuth públiques, i /ia, la guia per
// connectar-s'hi. /api/hora només diu quina hora és; /sw.js i /sense-cobertura, el que surt sense
// connexió, no porten cap dada.
export const PUBLIC = [
  "/", "/onboarding(.*)", "/sign-in(.*)", "/sign-up(.*)", "/formulari/(.*)", "/confirma/(.*)", "/suplencia/(.*)", "/contracte/(.*)", "/aprova/(.*)", "/pdf/(.*)",
  "/persona/(.*)", "/invitacio/(.*)", "/uneix-te/(.*)", "/invitacio-agencia/(.*)",
  "/api/ics/(.*)", "/api/public-events/(.*)", "/api/cron/(.*)", "/api/file/(.*)", "/api/rider-pdf/(.*)", "/api/stripe/(.*)",
  "/api/hora", "/api/mcp", "/api/mcp/(.*)", "/.well-known/(.*)", "/ia", "/sw.js", "/sense-cobertura",
];

// ---- Les adreces d'abans ----

// N'hi ha en WhatsApps, correus i calendaris: cap no es pot trencar mai. Hi porta middleware.ts.
// Abans les pantalles de qui toca en un grup començaven per /artista, i les del grup eren /grup?tab=….
const OLD: [RegExp, string][] = [
  [/^$/, "/resum"],
  [/^\/concerts$/, EVENTS], [/^\/(?:agenda|calendari)$/, EVENTS + "?vista=mes"],
  [/^\/grup\/xarxes$/, "/xarxes"],
  [/^\/contactes$/, PLACES.contactes + "/tots"],
  [/^\/suplents$/, PLACES.equip + "/suplents"],
  [/^\/els-meus-grups$/, "/crea-grup"],
  [/^\/escenari-mode\//, STAGE + "/"],
  [/^\/rider\/new$/, PLACES.documents + "/nou"],
  // Els que s'envien a fora, que eren una lletra.
  [/^\/f\//, "/formulari/"], [/^\/conf\//, "/confirma/"], [/^\/s\//, "/suplencia/"], [/^\/ct\//, "/contracte/"], [/^\/a\//, "/aprova/"], [/^\/m\//, "/pdf/"],
  [/^\/p\//, "/persona/"], [/^\/i\//, "/invitacio/"], [/^\/u\//, "/uneix-te/"], [/^\/j\//, "/invitacio-agencia/"],
];
// Les d'una cosa portaven l'identificador sencer.
const THINGS: [RegExp, string][] = [
  [/^\/concerts\/([^/]+)(?:\/dia$|(\/editar)$|$)/, EVENTS],
  [/^\/canco\/([^/]+)$/, PLACES.cancons],
  [/^\/rider\/(?!new$)([^/]+)$/, PLACES.documents],
];
const plainText = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
/** On és ara el que hi havia en una adreça d'abans, amb tot el que porti al darrere; null si ja és la d'ara. */
export function moved(path: string, search = ""): string | null {
  const was = path.replace(/^\/artista(?=\/|$)/, "");
  if (was === "/agencia") return oldAgency(new URLSearchParams(search));
  if (was !== "/grup") {
    const thing = THINGS.find(([from]) => from.test(was)), old = OLD.find(([from]) => from.test(was));
    const [, id, more = ""] = thing?.[0].exec(was) || [];
    const to = thing ? `${thing[1]}/${encodeURIComponent(codeOf(plainText(id)))}${more}` : old ? was.replace(...old) : was;
    return to === path ? null : to + (to.includes("?") ? search.replace("?", "&") : search);
  }
  const q = new URLSearchParams(search), tab = q.get("tab") || "", folder = tab === "recursos" && q.get("carpeta");
  q.delete("tab"); q.delete("carpeta");
  const place = tab === "perill" ? "config" : Object.hasOwn(PLACES, tab) ? tab as GroupPlace : "inici";
  return PLACES[place] + (folder ? "/" + encodeURIComponent(folder) : "") + (q.size ? "?" + q : "");
}

// L'agència era una pantalla a part, amb pestanyes (?tab=…), i Stripe hi tornava després de pagar (?billing=…).
function oldAgency(q: URLSearchParams): string {
  const tab = q.get("tab") || "";
  q.delete("tab"); q.delete("grup");
  const at = q.has("billing") ? PLAN : tab === "grups" || q.has("crea") ? GROUPS : tab === "membres" ? PLACES.equip : tab === "contactes" ? PLACES.contactes : PLACES.inici;
  if (!onlyAgency(at)) q.set("grup", ALL);
  return at + (q.size ? "?" + q : "");
}

// ---- Llegir una adreça ----

/** Les pantalles que només té l'agència: amb un grup triat, s'hi passa. */
export const onlyAgency = (path: string) => path === GROUPS || path === PLAN;
/** On porta un enllaç a l'agència, sense el ?grup=tots; null si no n'és cap. Dins de l'app s'hi canvia abans d'anar-hi. */
export function toAgency(href: string): string | null {
  const [path, search = ""] = href.split("?"), q = new URLSearchParams(search);
  if (q.get("grup") !== ALL && !onlyAgency(path)) return null;
  q.delete("grup");
  return path + (q.size ? "?" + q : "");
}

/** El codi del final d'un tros d'adreça, porti el nom que porti; també si hi ha l'identificador sencer. */
const codeIn = (part: string) => { const all = plainText(part); return codeOf(all.split("-").filter(Boolean).pop() || all); };
/** Si és la pantalla «root» o una de dins. */
export const isIn = (path: string, root: string) => path === root || path.startsWith(root + "/");
const EVENT = new RegExp(`^${EVENTS}/([^/]+)(?:/(informacio|ubicacions|convocatoria|balanc|editar))?$`);
/** L'esdeveniment que hi ha obert (el seu codi: es compara amb codeOf) i què se'n mira: una pestanya o «editar».
 * També d'una adreça d'abans, perquè sense cobertura no passa pel servidor. */
export function eventAt(path: string): { code: string; at: string } | null {
  const [, part, at = ""] = EVENT.exec(moved(path) || path) || [];
  return part ? { code: codeIn(part), at } : null;
}
export const eventIn = (path: string): string => eventAt(path)?.code || "";
/** L'adreça amb què Next en fa la pantalla, sense el nom ni la pestanya: així, quan canvien, per a ell és la
 * mateixa pàgina i no torna a muntar res. Hi passa middleware.ts; a fora no surt mai. */
export function inside(path: string): string {
  const event = eventAt(path), thing = /^\/(cancons|documents\/riders)\/([^/]+)$/.exec(path), code = (c: string) => encodeURIComponent(c);
  if (event) return `${EVENTS}/${code(event.code)}${event.at === "editar" ? "/editar" : ""}`;
  return !thing ? path : thing[1] === "cancons" ? "/canco/" + code(codeIn(thing[2])) : "/rider/" + (thing[2] === "nou" ? "new" : code(codeIn(thing[2])));
}
/** Si totes dues obren la mateixa pantalla: el nom i la pestanya no hi compten; el formulari d'un esdeveniment és una altra. */
export const samePage = (a: string, b: string) => inside(a) === inside(b);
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
/** Si es pot passar de l'una a l'altra sense demanar res: són totes dues del grup obert, o la mateixa. A l'agència
 * (sense cap grup obert) cada pestanya es demana a part, però no el que té a dins, tret dels contactes. */
export function sameScreen(a: string, b: string, group = true): boolean {
  const of = (path: string) => { const at = placeIn(path); return at && (group ? "grup" : at === "contactes" ? at : path.split("/")[1]); };
  return a === b || (!!of(a) && of(a) === of(b));
}
export const isStage = (path: string) => isIn(path, STAGE);
/** Les pantalles que són sempre fosques: la portada, l'entrada i el mode escenari. */
export const ALWAYS_DARK = /^\/(?:$|sign-in|sign-up|onboarding|escull-usuari|mode-escenari)/;
