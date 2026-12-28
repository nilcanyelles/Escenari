// Detecta línies formades només per acords (el format clàssic de "acords a
// sobre de la lletra", en solfeig o en notació anglosaxona) i les
// converteix al format ChordPro [Acord] que fa servir l'app, fusionant-les
// amb la línia de lletra de sota, a la posició exacta on cauen. Els acords es
// queden tal com estan escrits.
//
// Perquè una paraula normal de la lletra (p. ex. "sol", "fa", "la", "si",
// totes paraules catalanes molt comunes que també són noms de nota) mai es
// confongui amb un acord, NOMÉS es tracta com a línia d'acords quan TOTA la
// línia hi encaixa — n'hi ha prou que un sol token no sigui un acord vàlid
// perquè es descarti la línia sencera.

import { parseChord } from "./chords";

// Només amb la primera lletra en majúscula: ni «sol» ni «SOL», que en una lletra
// solen ser paraules.
const isChord = (word: string) => /^[A-G]|^(Do|Re|Mi|Fa|Sol|La|Si)/.test(word) && !/^(DO|FA)/.test(word) && !!parseChord(word);

type ChordToken = { chord: string; start: number };

// Si la línia sencera és una seqüència d'acords espaiats, retorna els
// acords amb la seva posició dins la línia; si hi ha cap
// paraula que no sigui un acord, o si no hi ha prou espaiat, retorna null.
function detectChordLine(line: string): ChordToken[] | null {
  if (!line.trim()) return null;
  const matches = [...line.matchAll(/\S+/g)];
  if (matches.length < 2) return null;
  const tokens: ChordToken[] = [];
  for (const m of matches) {
    if (!isChord(m[0])) return null;
    tokens.push({ chord: m[0], start: m.index ?? 0 });
  }
  const nonSpace = matches.reduce((s, m) => s + m[0].length, 0);
  if (nonSpace / line.length > 0.7) return null; // massa atapeït per ser una línia d'acords
  return tokens;
}

function mergeIntoLyric(lyricLine: string, tokens: ChordToken[]): string {
  let result = lyricLine;
  for (let i = tokens.length - 1; i >= 0; i--) {
    const pos = Math.min(tokens[i].start, result.length);
    result = result.slice(0, pos) + `[${tokens[i].chord}]` + result.slice(pos);
  }
  return result;
}

// Converteix un text (lletra pegada des d'algun lloc, típicament amb acords
// en línies separades) al format ChordPro intern. Si no hi detecta cap
// línia d'acords, retorna el text tal qual.
export function convertChordLyrics(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  let i = 0;
  let converted = false;
  while (i < lines.length) {
    const tokens = detectChordLine(lines[i]);
    if (tokens) {
      const next = lines[i + 1];
      if (next !== undefined && next.trim() && !detectChordLine(next)) {
        out.push(mergeIntoLyric(next, tokens));
        i += 2;
      } else {
        // Línia d'acords sola, sense lletra a sota (p. ex. una intro instrumental).
        out.push(tokens.map((t) => `[${t.chord}]`).join(" "));
        i += 1;
      }
      converted = true;
    } else {
      out.push(lines[i]);
      i += 1;
    }
  }
  return converted ? out.join("\n") : text;
}
