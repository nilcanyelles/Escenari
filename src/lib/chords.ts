// Acords de la lletra (format ChordPro, entre claudàtors): llegir-los, escrits
// amb lletres (C, D, E) o en català (Do, Re, Mi), i transportar-los.
//
// Sense transportar, un acord surt tal com s'ha escrit. En transportar, cada
// acord guarda la distància que tenia amb el to de la cançó: en Do, un Bb és el
// setè grau, i pujat un to (en Re) és un C; mai un A# que ningú no escriuria.

const LETTERS = "CDEFGAB";
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
const SOLFEGE = ["Do", "Re", "Mi", "Fa", "Sol", "La", "Si"];
const SOLFEGE_LOWER = SOLFEGE.map((s) => s.toLowerCase());

const ROOT = "(Do|DO|do|Re|RE|re|Mi|MI|mi|Fa|FA|fa|Sol|SOL|sol|La|LA|la|Si|SI|si|[A-G])([#b♯♭]?)";
const QUALITY = "((?:maj|min|m[ia](?=\\d|$)|dim|aug|sus|add|omit|no(?=\\d)|alt|M|m|o(?=7)|Δ|ø|°|º|\\+|-|\\(|\\)|/(?=\\d)|[#b♯♭]?(?:1[0-3]|[2-9]))*)";
const CHORD_RE = new RegExp(`^${ROOT}${QUALITY}(?:/${ROOT})?$`);

// step: grau de l'escala de Do (0 = Do … 6 = Si); acc: -1 bemoll, 1 sostingut.
type Note = { step: number; acc: number; solfege: string };
type Chord = { root: Note; quality: string; bass: Note | null };

const mod = (n: number, m: number) => ((n % m) + m) % m;
const pitch = (n: { step: number; acc: number }) => mod(LETTER_PC[n.step] + n.acc, 12);

function readNote(name: string, acc: string): Note {
  const letter = LETTERS.indexOf(name);
  const solfege = letter < 0 || name.length > 1;
  return {
    step: solfege ? SOLFEGE_LOWER.indexOf(name.toLowerCase()) : letter,
    acc: acc === "#" || acc === "♯" ? 1 : acc === "b" || acc === "♭" ? -1 : 0,
    solfege: solfege ? name : "",
  };
}

export function parseChord(text: string): Chord | null {
  const m = CHORD_RE.exec(text.trim());
  if (!m) return null;
  return { root: readNote(m[1], m[2]), quality: m[3] || "", bass: m[4] ? readNote(m[4], m[5]) : null };
}

// El nom d'una nota, escrit com l'original: amb lletres o en català, i en
// majúscules o minúscules.
function writeNote(n: { step: number; acc: number }, like: Note): string {
  let name = LETTERS[n.step];
  if (like.solfege) {
    name = SOLFEGE[n.step];
    if (like.solfege === like.solfege.toLowerCase()) name = name.toLowerCase();
    else if (like.solfege === like.solfege.toUpperCase()) name = name.toUpperCase();
  }
  return name + (n.acc > 0 ? "#" : n.acc < 0 ? "b" : "");
}

export type SongKey = { step: number; acc: number; minor: boolean };

// El to de la cançó, tal com s'escriu a la fitxa: «Am», «La m», «Sib major»…
export function parseKey(text: string): SongKey | null {
  const written = (text || "").trim().replace(/\s*bemoll?\b/i, "b").replace(/\s*(sostingut|sostenido)\b/i, "#");
  const m = new RegExp(`^${ROOT}(.*)$`).exec(written);
  if (!m || /^(?!(m|min|maj|menor|major|minor|mayor)(?!\p{L}))\p{L}/iu.test(m[3])) return null;
  const rest = m[3].trim();
  const n = readNote(m[1], m[2]);
  return { step: n.step, acc: n.acc, minor: /^(m(?!aj|ay)|-)/.test(rest) || /^(min|men)/i.test(rest) };
}

export const keyPitch = (text: string): number | null => {
  const k = parseKey(text);
  return k ? pitch(k) : null;
};

// Com s'escriu normalment cada to, major i menor (Eb i no D#, C#m i no Dbm).
const MAJOR_KEYS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const MINOR_KEYS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];
const spell = (name: string) => ({ step: LETTERS.indexOf(name[0]), acc: name[1] === "#" ? 1 : name[1] === "b" ? -1 : 0 });

// El to amb què es transporta una lletra: el de la cançó o, si no en té, el del
// primer acord que hi surt.
export function keyOfLyrics(lyrics: string, songKey: string): SongKey | null {
  const own = parseKey(songKey);
  if (own) return own;
  for (const m of (lyrics || "").matchAll(/\[([^\]]+)\]/g)) {
    const c = parseChord(m[1].trim().split(/\s+/)[0]);
    if (c) return { step: c.root.step, acc: c.root.acc, minor: /^m(?!aj)|^-/.test(c.quality) };
  }
  return null;
}

function moveNote(n: Note, semitones: number, key: SongKey | null): string {
  const pc = mod(pitch(n) + semitones, 12);
  const usual = spell(MAJOR_KEYS[pc]);
  if (!key) return writeNote(usual, n);
  const target = spell((key.minor ? MINOR_KEYS : MAJOR_KEYS)[mod(pitch(key) + semitones, 12)]);
  const step = mod(n.step + target.step - key.step, 7);
  const acc = mod(pc - LETTER_PC[step] + 6, 12) - 6;
  // Dobles alteracions, o noms com E# i Cb: millor el nom de sempre.
  if (Math.abs(acc) > 1 || LETTER_PC.includes(pc)) return writeNote(usual, n);
  return writeNote({ step, acc }, n);
}

// El to de la cançó, pujat o baixat, escrit com l'original: «La m» pujat un to és «Si m».
export function transposeKey(text: string, semitones: number): string {
  const key = parseKey(text);
  if (!key || mod(semitones, 12) === 0) return text;
  const m = new RegExp(`^${ROOT}\\s*(?:bemoll?|sostingut|sostenido)?(.*)$`, "i").exec(text.trim());
  return m ? moveNote({ ...readNote(m[1], m[2]), acc: key.acc }, semitones, key) + m[3] : text;
}

const moveChord = (c: Chord, semitones: number, key: SongKey | null) =>
  moveNote(c.root, semitones, key) + c.quality + (c.bass ? "/" + moveNote(c.bass, semitones, key) : "");

// Transporta el que hi ha entre dos claudàtors. Hi pot haver més d'un acord
// («Am - F»); el que no és cap acord («Tornada», «N.C.») es queda com està.
export function transposeChord(text: string, semitones: number, key: SongKey | null = null): string {
  if (mod(semitones, 12) === 0) return text;
  const whole = parseChord(text);
  if (whole) return moveChord(whole, semitones, key);
  const parts = text.split(/([\s|,()*–-]+)/);
  const chords = parts.map((p) => (p ? parseChord(p) : null));
  if (parts.some((p, i) => !chords[i] && /\p{L}{3,}/u.test(p))) return text;
  return parts.map((p, i) => (chords[i] ? moveChord(chords[i]!, semitones, key) : p)).join("");
}

// Divideix una línia ChordPro en trossos {chord, text} per pintar els acords
// damunt de la lletra.
export type LyricChunk = { chord: string; text: string };

export function parseChordLine(line: string): LyricChunk[] {
  const chunks: LyricChunk[] = [];
  const re = /\[([^\]]+)\]/g;
  let last = 0;
  let pendingChord = "";
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    const text = line.slice(last, m.index);
    if (text || pendingChord) chunks.push({ chord: pendingChord, text });
    pendingChord = m[1];
    last = re.lastIndex;
  }
  chunks.push({ chord: pendingChord, text: line.slice(last) });
  return chunks;
}

export function hasChords(lyrics: string): boolean {
  return /\[[^\]]+\]/.test(lyrics);
}

// Els acords que ja surten a la lletra, per ordre i un sol cop: per posar-los amb un toc.
export function chordsUsed(lyrics: string): string[] {
  const all = Array.from(lyrics.matchAll(/\[([^\]\n]+)\]/g), (m) => m[1].trim());
  return all.filter((c, i) => !!parseChord(c) && all.indexOf(c) === i);
}

// Una línia, paraula per paraula: cada acord va damunt del tros de paraula que li toca. Així
// la línia es parteix entre paraules, mai a mitja, i dos acords seguits no es toquen.
// `null` és un espai entre paraules. Un acord `loose` té prou lloc fins al següent i pot
// sobresortir de la seva paraula; els altres l'eixamplen.
export type LyricWord = (LyricChunk & { loose?: boolean })[] | null;
export function chordWords(line: string): LyricWord[] {
  const out: LyricWord[] = [];
  let word: NonNullable<LyricWord> = [];
  const close = () => { if (word.length) out.push(word); word = []; };
  parseChordLine(line).forEach(({ chord, text }, at, all) => {
    const parts = text.split(/(\s+)/).filter(Boolean), own = chord ? { chord, loose: at === all.length - 1 || text.length >= chord.length + 2 } : { chord };
    if (chord && (!parts.length || /^\s/.test(parts[0]))) word.push({ ...own, text: "" });
    parts.forEach((part, i) => {
      if (/^\s/.test(part)) { close(); out.push(null); } else word.push({ ...(i ? { chord: "" } : own), text: part });
    });
  });
  close();
  return out;
}
