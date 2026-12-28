// Els instruments d'una cançó i els seus fitxers. Cada partitura o àudio porta
// escrit el nom de l'instrument («Clarinet»), i quan n'hi ha dos d'iguals es
// numeren («Clarinet 1», «Clarinet 2»): aquí es decideix com es diuen i on va
// cada fitxer, perquè segueixi sempre el seu instrument i no en quedi mai cap
// d'amagat.
import { instrumentBaseName, sortInstrumentInstances } from "./tags";

// Noms reservats: les partitures de tothom i les pistes que no són de ningú.
export const ALL_VOICES = "Totes les veus";
export const BACKING_TRACK = "Backing track";

type SongFileRef = { id: string; instrument: string };
export type InstrumentRename = { from: string; to: string };
export type InstrumentChange = { list: string[]; rename: InstrumentRename | null };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const isNumbered = (name: string) => instrumentBaseName(name) !== name.trim();
const sorted = (list: string[]) => sortInstrumentInstances(list, (x) => x);
const instancesOf = (list: string[], name: string) => list.filter((x) => same(instrumentBaseName(x), instrumentBaseName(name)));
const swap = (list: string[], from: string, to: string) => list.map((x) => (x === from ? to : x));

function freeNumber(list: string[], base: string, taken = 0): number {
  let n = 1;
  while (n === taken || list.some((x) => same(x, `${base} ${n}`))) n++;
  return n;
}

// Un instrument més. Si ja n'hi ha un d'igual, es numeren tots dos.
export function addInstrument(list: string[], name: string): InstrumentChange {
  if (!name.trim()) return { list, rename: null };
  const twins = instancesOf(list, name);
  if (!twins.length) return { list: sorted([...list, name.trim()]), rename: null };
  const base = instrumentBaseName(twins[0]);
  if (twins.length === 1 && !isNumbered(twins[0])) {
    const rename = { from: twins[0], to: `${base} 1` };
    return { list: sorted([...swap(list, rename.from, rename.to), `${base} 2`]), rename };
  }
  return { list: sorted([...list, `${base} ${freeNumber(list, base)}`]), rename: null };
}

// Un instrument menys. Si només en queda un d'igual, perd el número; però no si
// el que se'n va tenia fitxers, que continuen a la cançó amb el seu nom i es
// confondrien amb els de l'altre.
export function removeInstrument(list: string[], name: string, hasFiles: boolean): InstrumentChange {
  if (!list.includes(name)) return { list, rename: null };
  const rest = list.filter((x) => x !== name), twins = instancesOf(rest, name);
  if (hasFiles || twins.length !== 1 || !isNumbered(twins[0])) return { list: sorted(rest), rename: null };
  const rename = { from: twins[0], to: instrumentBaseName(twins[0]) };
  return { list: sorted(swap(rest, rename.from, rename.to)), rename };
}

// Torna a la llista un instrument que té fitxers i no hi és.
export function restoreInstrument(list: string[], name: string): InstrumentChange {
  if (list.some((x) => same(x, name))) return { list, rename: null };
  const base = instrumentBaseName(name), plain = instancesOf(list, name).find((x) => !isNumbered(x));
  if (isNumbered(name) && plain) {
    const rename = { from: plain, to: `${base} ${freeNumber(list, base, Number(/\d+$/.exec(name.trim())![0]))}` };
    return { list: sorted([...swap(list, rename.from, rename.to), name]), rename };
  }
  if (!isNumbered(name) && instancesOf(list, name).length) {
    const rename = { from: name, to: `${base} ${freeNumber(list, base)}` };
    return { list: sorted([...list, rename.to]), rename };
  }
  return { list: sorted([...list, name]), rename: null };
}

// De quin instrument és ara cada fitxer (per id). «moved» són els que han
// canviat de nom i encara no s'han desat. Un «Clarinet» sense número, d'abans que
// n'hi hagués dos, és del primer.
export function filesByInstrument(list: string[], files: SongFileRef[], moved: Record<string, string> = {}): Record<string, string> {
  return Object.fromEntries(files.map((f) => {
    const name = (moved[f.id] ?? f.instrument ?? "").trim() || ALL_VOICES;
    const first = isNumbered(name) ? undefined : list.find((x) => same(x, `${name} 1`));
    return [f.id, [ALL_VOICES, BACKING_TRACK].find((x) => same(x, name)) || list.find((x) => same(x, name)) || first || name];
  }));
}

// Els fitxers d'un instrument, amb el nom nou.
export function moveFiles(list: string[], files: SongFileRef[], moved: Record<string, string>, rename: InstrumentRename | null): Record<string, string> {
  if (!rename) return moved;
  const now = filesByInstrument(list, files, moved);
  return { ...moved, ...Object.fromEntries(files.filter((f) => same(now[f.id], rename.from)).map((f) => [f.id, rename.to])) };
}

// Instruments amb fitxers que no són a la llista de la cançó.
export function strayInstruments(list: string[], files: SongFileRef[], moved: Record<string, string> = {}): string[] {
  const names = Object.values(filesByInstrument(list, files, moved)).filter((n) => n !== ALL_VOICES && n !== BACKING_TRACK && !list.includes(n));
  return sorted(names.filter((n, i) => names.findIndex((x) => same(x, n)) === i));
}

// Treu un instrument amb els seus fitxers: o passen a ser de totes les veus («keep»), o
// l'instrument se'n va i qui crida els elimina. Els que queden, amb el nom que toca.
export function dropInstrument(list: string[], files: SongFileRef[], moved: Record<string, string>, name: string, keep: boolean): { list: string[]; moved: Record<string, string> } {
  const own = filesByInstrument(list, files, moved), rest = keep ? files : files.filter((f) => own[f.id] !== name);
  const shifted = keep ? moveFiles(list, files, moved, { from: name, to: ALL_VOICES }) : moved;
  const change = removeInstrument(list, name, false);
  return { list: change.list, moved: moveFiles(list, rest, shifted, change.rename) };
}

// El que cal escriure als fitxers en desar la cançó: només els que canvien de nom.
export function filesToRename(list: string[], files: SongFileRef[], moved: Record<string, string> = {}): Record<string, string> {
  const now = filesByInstrument(list, files, moved);
  return Object.fromEntries(files.filter((f) => f.instrument.trim() && now[f.id] !== f.instrument).map((f) => [f.id, now[f.id]]));
}
