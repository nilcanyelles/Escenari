"use client";

import { useState } from "react";
import NumberField from "@/components/NumberField";
import { formatCurrency } from "@/lib/format";

// El caixet, que s'escriu allà mateix on es llegeix (Balanç econòmic): mentre no
// s'hi escriu, és el número de sempre, amb els milers separats. Ni la mida ni el
// lloc no canvien en començar, i un import llarg s'encongeix perquè hi càpiga sencer.
// No compta fins que se'n surt: així el repartiment només es refà un cop.
export default function FeeField({ value, sign, onCommit }: { value: string; sign: string; onCommit: (text: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const idle = formatCurrency(parseInt(value, 10) || 0).replace(/\s*€$/, "");
  const long = Math.max(idle.length, typed?.length || 0);
  return (
    <label className="cd-fee" style={long > 8 ? { fontSize: `${Math.max(0.5, 8 / long).toFixed(2)}em` } : undefined}>
      <span className="cd-fee-box">
        <b aria-hidden="true">{idle}</b>
        <i aria-hidden="true">{typed}</i>
        <NumberField showZero aria-label="Caixet" title="Canvia el caixet" value={value}
          onFocus={(e) => e.target.select()} onChange={(_, text) => setTyped(text)} onCommit={(_, text) => onCommit(text)} onBlur={() => setTyped(null)} />
      </span>
      <span aria-hidden="true">{sign}</span>
    </label>
  );
}
