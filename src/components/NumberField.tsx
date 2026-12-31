"use client";

import { useRef, useState, type InputHTMLAttributes } from "react";
import { useDraftCommit } from "@/lib/draft-field";
import { cleanNumber, numberOf, numberText } from "@/lib/number-text";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "inputMode"> & {
  value: number | string | null | undefined;
  decimals?: number;
  showZero?: boolean; // el 0 és una resposta, no una casella buida
  onChange?: (value: number, text: string) => void;
  onCommit?: (value: number, text: string) => void; // en sortir-ne o amb Retorn, si ha canviat; amb Esc, no
};

// Casella numèrica de tota l'app. Mentre s'hi escriu, mana el que s'ha escrit:
// es pot esborrar tot (compta com a 0) i no hi queda cap 0 sobrer al davant.
export default function NumberField({ value, decimals = 0, showZero = false, onChange, onCommit, onFocus, onBlur, onKeyDown, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = numberText(value, decimals, showZero);
  const box = useRef<HTMLInputElement>(null), undone = useRef(false);
  const commit = () => { if (draft !== null && draft !== shown && !undone.current) onCommit?.(numberOf(draft), draft); };
  useDraftCommit(box, commit);
  return (
    <input ref={box} data-draft={onCommit ? "" : undefined} {...rest} type="text" inputMode={decimals ? "decimal" : "numeric"} autoComplete="off" value={draft ?? shown}
      onFocus={(e) => { undone.current = false; setDraft(shown); onFocus?.(e); }}
      onChange={(e) => { const t = cleanNumber(e.target.value, decimals); setDraft(t); onChange?.(numberOf(t), t); }}
      onBlur={(e) => { commit(); setDraft(null); onBlur?.(e); }}
      onKeyDown={(e) => {
        if (onCommit && e.key === "Enter") e.currentTarget.blur();
        // Esc deixa el que hi havia, sense tancar també la finestra on és.
        if (onCommit && e.key === "Escape" && draft !== null) { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); undone.current = true; e.currentTarget.blur(); }
        onKeyDown?.(e);
      }} />
  );
}
