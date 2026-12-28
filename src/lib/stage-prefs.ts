// El que el mode escenari recorda en aquest aparell: com es veu, la veu de cadascú i, de
// cada cançó, el transport.
export type SongPrefs = { tr?: number };
export type StagePrefs = {
  format: 0 | 1 | 2; // 0: com quedi millor
  zoom: number; // l'ampliació de les partitures, la mateixa per a totes; 0, la pàgina sencera
  speed: number;
  seen: boolean; // ja s'ha ensenyat on s'ha de tocar
  dark: boolean | null; // null: la partitura en clar i la lletra en fosc
  size: number; // mida de la lletra; 0, la de sempre
  // La veu triada, segons el que un toca: si en un bolo s'hi va d'un altre instrument, no hi mana.
  voices: Record<string, string>;
  songs: Record<string, SongPrefs>;
};

const KEY = "escenari.visor", MOST = 300;
export const START_PREFS: StagePrefs = { format: 0, zoom: 1, speed: 3, seen: false, dark: null, size: 0, voices: {}, songs: {} };

export function readPrefs(): StagePrefs {
  try { return { ...START_PREFS, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return START_PREFS; }
}
// Les últimes que s'han tocat, i prou: no ha de créixer per sempre.
const last = <T>(all: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(all).slice(-MOST));
export function keepPrefs(p: Partial<StagePrefs>): StagePrefs {
  const next = { ...readPrefs(), ...p };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* sense memòria al navegador */ }
  return next;
}
export function keepSong(id: string, p: SongPrefs): StagePrefs {
  const all = { ...readPrefs().songs }, own = { ...all[id], ...p };
  delete all[id];
  if (own.tr) all[id] = own;
  return keepPrefs({ songs: last(all) });
}
export function keepVoice(plays: string[], voice: string): StagePrefs {
  const all = { ...readPrefs().voices }, id = plays.join("|");
  delete all[id];
  return keepPrefs({ voices: last({ ...all, [id]: voice }) });
}
export const chosenVoice = (p: StagePrefs, plays: string[]): string | null => p.voices[plays.join("|")] || null;
