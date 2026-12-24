"use client";

import { useState, type InputHTMLAttributes } from "react";
import { cleanNumber, numberOf, numberText } from "@/lib/number-text";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "inputMode"> & {
  value: number | string | null | undefined;
  decimals?: number;
  showZero?: boolean; // el 0 és una resposta, no una casella buida
  onChange?: (value: number, text: string) => void;
  onCommit?: (value: number) => void; // en sortir-ne, si ha canviat
};

// Casella numèrica de tota l'app. Mentre s'hi escriu, mana el que s'ha escrit:
// es pot esborrar tot (compta com a 0) i no hi queda cap 0 sobrer al davant.
export default function NumberField({ value, decimals = 0, showZero = false, onChange, onCommit, onFocus, onBlur, onKeyDown, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = numberText(value, decimals, showZero);
  return (
    <input {...rest} type="text" inputMode={decimals ? "decimal" : "numeric"} autoComplete="off" value={draft ?? shown}
      onFocus={(e) => { setDraft(shown); onFocus?.(e); }}
      onChange={(e) => { const t = cleanNumber(e.target.value, decimals); setDraft(t); onChange?.(numberOf(t), t); }}
      onBlur={(e) => { if (draft !== null && draft !== shown) onCommit?.(numberOf(draft)); setDraft(null); onBlur?.(e); }}
      onKeyDown={(e) => { if (onCommit && e.key === "Enter") e.currentTarget.blur(); onKeyDown?.(e); }} />
  );
}
