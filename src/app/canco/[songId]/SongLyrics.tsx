"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import LyricsView from "@/components/LyricsView";
import { chordsUsed } from "@/lib/chords";
import { convertChordLyrics } from "@/lib/chords-detect";

// La lletra amb els acords entre claudàtors, i com queda. Amb lloc, l'una al costat de l'altra.
export default function SongLyrics({ lyrics, songKey, wide, onChange, onTyping }: { lyrics: string; songKey: string; wide: boolean; onChange: (lyrics: string) => void; onTyping: (on: boolean) => void }) {
  const [reading, setReading] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  // A pantalla ampla el quadre s'allarga el que calgui i baixa amb la pàgina: només hi ha un scroll.
  useLayoutEffect(() => {
    const t = box.current, page = t?.closest<HTMLElement>(".cs-body");
    if (!t || !page) return;
    if (!wide) { t.style.height = ""; return; }
    const y = page.scrollTop;
    t.style.height = "0";
    t.style.height = `${Math.max(t.scrollHeight + 4, page.clientHeight - 120)}px`;
    page.scrollTop = y;
  }, [lyrics, wide, reading]);

  // Escriu al cursor com si es fes amb el teclat: també es pot desfer amb Ctrl+Z.
  function type(text: string, caret = text.length, over = false) {
    const t = box.current;
    if (!t) return;
    t.focus();
    if (!over) t.setSelectionRange(t.selectionStart, t.selectionStart);
    const at = t.selectionStart;
    if (!document.execCommand("insertText", false, text)) {
      t.setRangeText(text, at, t.selectionEnd, "end");
      t.dispatchEvent(new Event("input", { bubbles: true }));
    }
    t.setSelectionRange(at + caret, at + caret);
  }

  const view = lyrics.trim() ? <LyricsView lyrics={lyrics} songKey={songKey} /> : <p className="me-empty"><Icon name="lyrics" size={28} />Aquí es veurà la lletra amb els acords a sobre</p>;
  return (
    <>
      {!wide && <div className="me-seg cs-views">{[false, true].map((r) => <button key={String(r)} type="button" aria-pressed={reading === r} onClick={() => setReading(r)}>{r ? "Com queda" : "Escriu"}</button>)}</div>}
      <div className={"cs-ly" + (wide ? " two" : "")}>
        {(wide || !reading) && (
          <div className="cs-write">
            <textarea ref={box} className="me-field" value={lyrics} spellCheck={false} aria-label="Lletra i acords" placeholder="[Am]Quan surt el [F]sol a la pla[C]ça…"
              onChange={(e) => onChange(e.target.value)} onFocus={() => onTyping(true)} onBlur={() => onTyping(false)}
              onPaste={(e) => {
                // Els acords en una línia a part, damunt de la lletra, s'hi ajunten sols.
                const pasted = e.clipboardData.getData("text"), joined = convertChordLyrics(pasted);
                if (!pasted || joined === pasted) return;
                e.preventDefault();
                type(joined, joined.length, true);
              }} />
            <div className="cs-chords" role="toolbar" aria-label="Acords" onPointerDown={(e) => e.preventDefault()}>
              <button type="button" aria-label="Un acord nou" title="Un acord nou" onClick={() => type("[]", 1)}>[ ]</button>
              {chordsUsed(lyrics).map((c) => <button key={c} type="button" title={`Posa ${c} al cursor`} onClick={() => type(`[${c}]`)}>{c}</button>)}
            </div>
          </div>
        )}
        {(wide || reading) && <div className="cs-look">{view}</div>}
      </div>
    </>
  );
}
