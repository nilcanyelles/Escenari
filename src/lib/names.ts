import { normalize } from "./text";

// Noms compactes: el nom i la inicial del primer cognom («Maria P.»). Només
// canvien com es veu el nom, mai la dada.
//
// A l'app, nom i cognoms van en un sol camp. Es compta com a nom la primera
// paraula, i també les altres dels noms compostos més habituals: «Maria del Mar
// Puig» és «Maria del Mar P.» i «Josep Maria Vila», «Josep Maria V.».

const LINKS = new Set(["de", "del", "dels", "la", "les", "el", "els", "i", "y", "d'", "d’"]);
// Noms que poden dur-ne un altre al darrere...
const FIRST = new Set(["maria", "josep", "jose", "joan", "juan", "anna", "ana", "rosa", "francesc", "pere", "lluis", "luis", "jordi", "marc", "carles", "carlos", "miquel", "miguel", "antoni", "antonio", "manel", "jaume", "ramon", "mª", "m."]);
// ...i els que solen anar segon. Un cognom que també és nom (Joan Miquel) només
// compta com a nom si al darrere encara hi ha un cognom.
const SECOND = new Set(["maria", "mª", "josep", "jose", "joan", "juan", "antoni", "anton", "antonio", "carles", "carlos", "ramon", "lluis", "luis", "manel", "manuel", "miquel", "miguel", "angel", "angels", "angeles", "francesc", "jordi", "pau", "ignasi", "xavier", "enric", "teresa", "rosa", "lluisa", "luisa", "isabel", "elena", "helena", "cristina", "dolors", "merce", "montserrat", "neus", "carme", "carmen", "pilar", "eulalia", "antonia", "victoria", "roser"]);
// Les advocacions: «Maria del Mar», «Maria de la Mercè».
const OF_MARY = new Set(["mar", "carme", "carmen", "pilar", "roser", "rosari", "rosario", "merce", "mercedes", "remei", "tura", "montserrat", "neus", "nieves", "dolors", "angels", "socors", "consol", "claustre", "lledo", "gracia"]);

export function splitName(full: string): { first: string; rest: string[] } {
  const w = full.trim().split(/\s+/).filter(Boolean);
  if (w.length < 2) return { first: w[0] || "", rest: [] };
  const n = w.map((x) => normalize(x));
  let end = 1;
  if (n[0] === "maria" || n[0] === "mª" || n[0] === "m.") {
    let k = 1;
    while (k < w.length && LINKS.has(n[k])) k++;
    if (k > 1 && OF_MARY.has(n[k])) end = k + 1;
  }
  if (end === 1 && FIRST.has(n[0]) && SECOND.has(n[1]) && (w.length > 2 || n[1] === "maria")) end = 2;
  return { first: w.slice(0, end).join(" "), rest: w.slice(end) };
}

// Els cognoms sense les partícules: «de la Torre Vila» són «Torre» i «Vila».
const surnames = (rest: string[]) => rest.map((x) => x.replace(/^d['’]/i, "")).filter((x) => x && !LINKS.has(x.toLowerCase()));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// "n": quantes lletres del primer cognom. Passat el cognom sencer, s'hi
// afegeixen les del segon.
function compact(full: string, n: number): string {
  const { first, rest } = splitName(full), s = surnames(rest);
  if (!s.length) return first || full.trim();
  const [a, b = ""] = s;
  if (n < a.length) return `${first} ${cap(a.slice(0, n))}.`;
  const extra = b.slice(0, Math.max(0, n - a.length));
  return `${first} ${cap(a)}${extra ? ` ${cap(extra)}${extra.length < b.length ? "." : ""}` : ""}`;
}

// La versió compacta de cada nom d'una llista. Si dues persones quedarien
// igual, s'hi afegeixen lletres fins que es distingeixen: «Maria Pu.» i «Maria Po.».
export function compactNames(names: string[]): (name: string) => string {
  const people = [...new Map(names.filter((n) => n?.trim()).map((n) => [normalize(n), n])).values()];
  const letters = new Map(people.map((n) => [n, 1]));
  const seen = (n: string) => normalize(compact(n, letters.get(n)!)).replace(/\.$/, ""); // un punt no les distingeix
  for (let turn = 0; turn < 40; turn++) {
    const groups = new Map<string, string[]>();
    people.forEach((n) => groups.set(seen(n), [...(groups.get(seen(n)) || []), n]));
    const same = [...groups.values()].filter((g) => g.length > 1).flat();
    if (!same.length) break;
    same.forEach((n) => letters.set(n, letters.get(n)! + 1));
  }
  const out = new Map(people.map((n) => [normalize(n), compact(n, letters.get(n)!)]));
  return (name) => out.get(normalize(name)) ?? compact(name, 1);
}
