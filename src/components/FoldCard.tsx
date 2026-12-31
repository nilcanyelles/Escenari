"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Chevron } from "@/components/FoldTitle";
import { WarnIcon } from "@/components/RouteSheetFields";

// Com s'ha deixat cada bloc mentre dura l'edició, encara que es canviï de pestanya.
// El porta qui té el formulari: en tornar-hi a entrar, es torna a començar.
export const CardFolds = createContext<Map<string, boolean> | null>(null);

// Un bloc d'Hospitalitat (un restaurant o l'hotel) que es plega prement la capçalera.
// Plegat, en una línia: el títol i «line». D'entrada, obert només si encara no té lloc.
export default function FoldCard({ id, icon, title, line, done, warn, label, tools, children }: {
  id: string; icon: ReactNode; title: string; label: string;
  line: string[]; // el que se'n veu plegat
  done: boolean; // ja té lloc
  warn?: string; // un avís de dins, que plegat també s'ha de notar
  tools?: ReactNode; children: ReactNode;
}) {
  const folds = useContext(CardFolds);
  const [open, setOpen] = useState(() => folds?.get(id) ?? !done);
  // Un cop obert del tot, els suggeriments d'una adreça poden sortir del bloc.
  const [still, setStill] = useState(open);
  useEffect(() => {
    folds?.set(id, open);
    if (!open) return;
    const t = window.setTimeout(() => setStill(true), 260);
    return () => window.clearTimeout(t);
  }, [folds, id, open]);
  return (
    <div className="rs-meal" role="group" aria-label={label}>
      <div className="rs-meal-head fold">
        <button type="button" className="rs-meal-fold" aria-expanded={open} onClick={() => { setStill(false); setOpen(!open); }}>
          {icon}
          <span><b>{title}</b>{!open && line.filter(Boolean).map((t, i) => <span key={i}> · {t}</span>)}</span>
          {!open && warn && <span className="rs-meal-warn" title={warn}><WarnIcon /><span className="sr-only">{warn}</span></span>}
        </button>
        {tools}
        <Chevron />
      </div>
      <div className={"rs-meal-body" + (open ? " open" : "") + (still ? " still" : "")}><div>{children}</div></div>
    </div>
  );
}
