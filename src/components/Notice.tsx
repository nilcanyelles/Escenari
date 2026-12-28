"use client";

import { useCallback, useEffect, useState } from "react";
import Icon from "@/components/Icon";

type Note = { text: string; undo?: () => void; over?: () => void };

// Un avís curt a baix de tot, amb «Desfés» quan es pot. `over` es crida quan s'acaba el temps.
export function useNotice() {
  const [note, setNote] = useState<Note | null>(null);
  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => { note.over?.(); setNote(null); }, note.undo ? 7000 : 3200);
    return () => window.clearTimeout(t);
  }, [note]);
  const say = useCallback((text: string, undo?: () => void, over?: () => void) => setNote({ text, undo, over }), []);
  const hush = useCallback(() => setNote(null), []);
  return {
    say, hush,
    notice: (
      <div className={"me-note" + (note ? " on" : "")} role="status">
        {note && <span>{note.text}</span>}
        {note?.undo && <button type="button" onClick={() => { setNote(null); note.undo!(); }}><Icon name="undo" size={16} />Desfés</button>}
      </div>
    ),
  };
}
