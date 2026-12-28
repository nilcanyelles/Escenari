import { Fragment } from "react";
import { chordWords, hasChords, keyOfLyrics, transposeChord } from "@/lib/chords";

// La lletra amb els acords [Am] damunt del text, amb transposició. El to de la cançó decideix
// com s'escriuen els acords transportats (Eb o D#).
export default function LyricsView({ lyrics, semitones = 0, songKey = "" }: { lyrics: string; semitones?: number; songKey?: string }) {
  const key = keyOfLyrics(lyrics, songKey);
  return (
    <div className="lyrics-view">
      {lyrics.replace(/\r/g, "").split("\n").map((line, i) => !hasChords(line)
        ? <div key={i} className="lyrics-line">{line || " "}</div>
        : (
          <div key={i} className={"lyrics-line lyrics-line-chords" + (line.replace(/\[[^\]]+\]/g, "").trim() ? "" : " bare")}>
            {chordWords(line).map((word, j) => word ? (
              <span key={j} className="lyrics-word">
                {word.map((c, k) => (
                  <span key={k} className="lyrics-chunk">
                    <span className={"lyrics-chord" + (c.chord && !c.loose ? "" : " loose")}>{c.chord ? transposeChord(c.chord, semitones, key) : " "}</span>
                    <span>{c.text || " "}</span>
                  </span>
                ))}
              </span>
            ) : <Fragment key={j}> </Fragment>)}
          </div>
        ))}
    </div>
  );
}
