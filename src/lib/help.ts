// L'ajuda «?»: què es pot fer a Escenari, com es troba escrivint i qui veu
// cada cosa. Pur (sense base de dades ni Next): el fan servir el botó «?», el
// cercador, la guia que assenyala cada pas, l'eina `ajuda` del connector d'IA
// i les proves (scripts/test-help.mts).
//
// Cada pas pot assenyalar un element de la pantalla pel seu `data-help`: la
// guia el rodeja i, en prémer-lo, passa al següent. Les tasques són a
// help-tasks.ts. És l'ajuda d'ACTO portada a Escenari (vegeu
// docs/ayuda-guiada.md a LLM Manager).

export type HelpStep = {
  text: string;
  /** El `data-help` de l'element que assenyala. Sense, el pas només es llegeix. */
  help?: string;
  /** La pantalla on és, si no és la de la tasca («Vés-hi» si no es troba). */
  route?: string;
};

/** Les seccions on s'agrupen les tasques a la llista, en aquest ordre. */
/** Obre el menú del compte (l'avatar de dalt a la dreta): l'envia «Només porta-m'hi» de l'ajuda. */
export const OPEN_PROFILE_MENU = "escenari:perfil-menu";

export const HELP_SECTIONS = {
  general: "General",
  agencia: "Agència",
  grup: "Grup",
  agenda: "Calendari",
  concerts: "Esdeveniments",
  rutes: "Rutes i gires",
  material: "Repertori i material",
  estadistiques: "Estadístiques",
  facturacio: "Facturació",
  contactes: "Contactes",
  suplencies: "Suplències",
  perfil: "Perfil i compte",
} as const;
export type HelpSection = keyof typeof HELP_SECTIONS;

export type HelpTask = {
  /** a-z, 0-9 i guions; únic. */
  id: string;
  /** Verb en infinitiu: és el que més pesa en cercar. */
  title: string;
  /** Altres maneres de dir-ho, per trobar-la escrivint (també en castellà i anglès). */
  words: string[];
  section: HelpSection;
  /** Qui la pot fer: la vista de gestió, la de músic o totes dues. */
  who: "manager" | "artist" | "all";
  /** A més de la vista, un permís de l'agència. */
  requires?: "owner" | "createGroups";
  /** Encara no s'obre (lib/soon.ts): no surt a l'ajuda. */
  soon?: true;
  /** On comença (pot portar ?tab=…). */
  route: string;
  summary: string;
  steps: HelpStep[];
};

/** El que pot fer qui pregunta: la vista on és i els permisos d'agència. */
export type HelpAccess = { view: "manager" | "artist"; owner: boolean; createGroups: boolean };

export function taskVisible(t: HelpTask, a: HelpAccess): boolean {
  if (t.who !== "all" && t.who !== a.view) return false;
  if (t.requires === "owner" && !(a.view === "manager" && a.owner)) return false;
  if (t.requires === "createGroups" && !(a.view === "manager" && a.createGroups)) return false;
  return true;
}

/** En minúscules, sense accents ni signes: «Com faig un bolo?» → «com faig un bolo». */
export const flat = (s: string) =>
  s
    .replace(/·/g, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// El que no diu què es vol fer (en català, castellà i anglès).
const STOP = new Set(
  (
    "a al als amb com de del dels el els en es esta aquest aquesta fer faig fa la les li lo los las me mi mis meu meva " +
    "per perque pot puc puedo que qui quin quina se si sa son su sus seu seva teu teva tinc tengo un una uns unes unos y i o ja " +
    "hi ha hay on donde quan cuando vull quiero necessito necesito voldria ver veure como cual cuales how do i to the an in on of what where can my"
  ).split(" "),
);

// Qui pregunta en anglès o en castellà (a la seva IA, per exemple): les paraules més fetes servir, a la forma d'aquí.
const OTHER: Record<string, string> = {
  create: "crear", new: "nou", add: "afegir", delete: "esborrar", remove: "treure", edit: "editar", change: "canviar",
  gig: "bolo", gigs: "bolo", concert: "bolo", concerts: "bolo", show: "bolo", event: "esdeveniment", events: "esdeveniment",
  rehearsal: "assaig", rehearsals: "assaig", band: "grup", bands: "grup", group: "grup", groups: "grup", member: "membre",
  members: "membre", musician: "music", musicians: "music", user: "usuari", users: "usuari", password: "contrasenya",
  calendar: "calendari", contact: "contacte", contacts: "contacte", song: "canco", songs: "canco", invoice: "factura",
  invoices: "factura", contract: "contracte", route: "ruta", tour: "gira", substitute: "suplent", availability: "disponibilitat",
  attendance: "assistencia", share: "compartir", print: "imprimir", export: "exportar", import: "importar", payment: "pagament",
  fee: "catxet", stats: "estadistiques", statistics: "estadistiques", profile: "perfil", photo: "foto", invite: "convidar",
  agency: "agencia", subscription: "pla", theme: "tema", dark: "fosc", light: "clar", logout: "sessio",
  concierto: "bolo", conciertos: "bolo", actuacion: "bolo", actuaciones: "bolo", bolos: "bolo", ensayo: "assaig", ensayos: "assaig",
  grupo: "grup", grupos: "grup", miembro: "membre", miembros: "membre", musico: "music", musicos: "music", usuario: "usuari",
  usuarios: "usuari", contrasena: "contrasenya", calendario: "calendari", contacto: "contacte", contactos: "contacte",
  cancion: "canco", canciones: "canco", nuevo: "nou", nueva: "nou", anadir: "afegir", borrar: "esborrar", cambiar: "canviar",
  suplente: "suplent", suplentes: "suplent", disponibilidad: "disponibilitat", asistencia: "assistencia", cache: "catxet",
  contrato: "contracte", invitar: "convidar", cerrar: "tancar", sesion: "sessio", estadisticas: "estadistiques",
};

/** Treu plurals i terminacions verbals comunes: «factures» i «factura», «cançons» i «cançó», «crear» i «creo». */
function stem(p: string): string {
  if (p.length < 4) return p;
  const r = p.replace(/ons$/, "o").replace(/(acions|acio|ament|ar|er|ir|re|es|s|a|o|e)$/, "");
  return r.length >= 3 ? r : p;
}

/**
 * Les tasques que millor casen amb el que s'escriu, de més a menys. Compta
 * cada paraula (sense les buides) que surt al títol (val més, i més encara si
 * el comença), a les altres maneres de dir-ho, al resum o als passos. Una
 * tasca que només ho anomena al seu text no surt. Sense text, totes en ordre.
 */
export function searchTasks<T extends HelpTask>(tasks: readonly T[], text: string): T[] {
  const keys = flat(text)
    .split(" ")
    .map((p) => OTHER[p] ?? p)
    .filter((p) => p && !STOP.has(p))
    .map(stem)
    .filter(Boolean);
  if (!keys.length) return [...tasks];
  // «Què és…?» / «Qué es…?» / «What is…?»: primer les tasques que ho expliquen (que-es-…).
  const asksWhat = /^(que|what)\s+(es|son|is|are|vol\s+dir|significa)\b/.test(flat(text).trim());
  const scored = tasks.map((t, i) => {
    const title = flat(t.title);
    const words = flat(t.words.join(" "));
    const rest = flat(`${t.summary} ${t.steps.map((p) => p.text).join(" ")}`);
    let points = 0;
    let found = 0;
    let strong = false;
    for (const k of keys) {
      const p = (title.includes(k) ? 4 : 0) + (title.startsWith(k) ? 2 : 0) + (words.includes(k) ? 3 : 0) + (rest.includes(k) ? 1 : 0);
      if (p) found++;
      if (p >= 3) strong = true;
      points += p;
    }
    const explains = asksWhat && t.id.startsWith("que-") ? 1 : 0;
    return { t, i, points, found, strong, explains };
  });
  // Primer les que tenen més paraules de les escrites; després, les que expliquen el que es pregunta; després, més punts; després, el seu ordre.
  return scored
    .filter((x) => x.strong && x.found >= Math.min(keys.length, Math.ceil(keys.length / 2)))
    .sort((a, b) => b.found - a.found || b.explains - a.explains || b.points - a.points || a.i - b.i)
    .map((x) => x.t);
}

/** L'adreça que obre la tasca a la web i comença la guia. Les tasques de l'inici ("/resum", les del
 * menú del compte) passen per /ajuda, que tria l'inici de la vista de qui l'obre sense perdre el ?ajuda=. */
export const helpLink = (t: Pick<HelpTask, "id" | "route">) =>
  t.route === "/resum" ? `/ajuda?tasca=${encodeURIComponent(t.id)}` : `${t.route}${t.route.includes("?") ? "&" : "?"}ajuda=${encodeURIComponent(t.id)}`;
