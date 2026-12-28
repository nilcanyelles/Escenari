// La veu de cadascú al mode escenari: quins instruments hi ha a la setlist, quin
// s'obre d'entrada i amb què s'obre cada cançó (partitura, lletra o res).
import { ALL_VOICES, BACKING_TRACK } from "./song-instruments";
import { instrumentBaseName, normalizeInstrumentAcrossGroup, sortInstrumentInstances } from "./tags";
import { normalize } from "./text";

export const VOICE = "Veu";
type VoiceSong = { scores: { instrument: string }[]; instruments: string[]; lyrics: string };

const same = (a: string, b: string) => normalize(a) === normalize(b);
const base = (a: string) => normalize(instrumentBaseName(a));
// Qui canta llegeix la lletra.
export const sings = (voice: string) => /^(veu|cors)$/.test(base(voice));

// Un botó per a cada instrument que surt a les cançons, amb «Totes les veus» al davant i la
// veu al final si hi ha cap lletra.
export function voicesOf(songs: VoiceSong[]): string[] {
  const found = songs.flatMap((s) => [...s.instruments, ...s.scores.map((x) => x.instrument)].map((name) => ({ name: name.trim() })))
    .filter((x) => x.name && !same(x.name, ALL_VOICES) && !same(x.name, BACKING_TRACK) && !same(x.name, VOICE));
  const named = normalizeInstrumentAcrossGroup(found, (x) => x.name), list: string[] = [];
  found.forEach((x) => { const n = named.get(x)!; if (!list.some((y) => same(y, n))) list.push(n); });
  return [
    ...(songs.some((s) => s.scores.some((x) => same(x.instrument, ALL_VOICES))) ? [ALL_VOICES] : []),
    ...sortInstrumentInstances(list, (x) => x),
    ...(songs.some((s) => s.lyrics.trim() || [...s.instruments, ...s.scores.map((x) => x.instrument)].some((n) => same(n, VOICE))) ? [VOICE] : []),
  ];
}

// La veu que s'obre: la que es va triar o, si no, la que un toca. Si la setlist no la té, la
// més semblant («Gralla» i «Gralla dolça»); si no, totes les veus.
export function myVoice(chosen: string | null, plays: string[], voices: string[]): string {
  const near = (a: string, b: string) => base(a) === base(b) || base(a).startsWith(base(b) + " ") || base(b).startsWith(base(a) + " ");
  const wanted = [...(chosen ? [chosen] : []), ...plays];
  for (const w of wanted) {
    const v = voices.find((x) => same(x, w)) || voices.find((x) => base(x) === base(w));
    if (v) return v;
  }
  for (const w of wanted) { const v = voices.find((x) => near(x, w)); if (v) return v; }
  return voices[0] || ALL_VOICES;
}

// Quina partitura s'obre d'una cançó: la de la veu; si no hi és, la del mateix instrument amb
// un altre número; si no, «Totes les veus» o la primera. -1 si no en té cap.
export function scoreFor(scores: { instrument: string }[], voice: string): number {
  if (!scores.length) return -1;
  for (const is of [(n: string) => same(n, voice), (n: string) => base(n) === base(voice), (n: string) => same(n, ALL_VOICES)]) {
    const i = scores.findIndex((x) => is(x.instrument));
    if (i >= 0) return i;
  }
  return 0;
}

// Si la cançó té la veu triada. «Clarinet 1» no és «Clarinet 2», però un «Clarinet» sense
// número val per a tots dos.
export function hasVoice(song: VoiceSong, voice: string): boolean {
  const plain = (n: string) => normalize(n) === base(n);
  return song.scores.some((x) => same(x.instrument, voice) || (base(x.instrument) === base(voice) && (plain(x.instrument) || plain(voice))))
    || (sings(voice) && !!song.lyrics.trim());
}

export type StageMode = "score" | "lyrics" | "none";
export function opensWith(song: VoiceSong, voice: string): StageMode {
  if (song.lyrics.trim() && (sings(voice) || !song.scores.length)) return "lyrics";
  return song.scores.length ? "score" : "none";
}
