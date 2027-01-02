"use client";

import { useCallback, useRef, useState, type ComponentProps, type ReactNode } from "react";
import SaveChangesDialog from "@/components/SaveChangesDialog";
import { useDraftQuestion } from "@/lib/leave-question";

// «Vols desar els canvis?» en sortir d'una finestra o d'una pantalla amb canvis: amb la creu,
// Esc, tocant a fora, l'«enrere» del navegador, el gest del mòbil o un enllaç. «onSave» diu si
// s'ha pogut desar; si no, s'hi queda. «close» és com es tanca, si és una finestra; sense, és
// una pantalla i es va on s'anava. «make»: en crear una cosa nova, què es pregunta en comptes de si es desa.
// «back»: en una pantalla per passos, l'«enrere» torna al d'abans; diu si n'hi havia cap.
export function useSaveQuestion({ dirty, saving, onSave, close, back, make }: {
  dirty: boolean; saving: boolean; onSave: () => Promise<boolean>; close?: () => void; back?: () => boolean; make?: ComponentProps<typeof SaveChangesDialog>["make"];
}): {
  leave: (go?: () => void) => void; dialog: ReactNode;
  done: () => void; // tancar sense preguntar res: ja és desat, o eliminat
  free: () => Promise<void>; // abans d'anar a una altra pàgina havent-ho desat
} {
  const [asking, setAsking] = useState<{ go?: () => void } | null>(null);
  const step = useRef(back);
  step.current = back;
  const ask = useCallback((go?: () => void, isBack?: boolean) => { if (!isBack || !step.current?.()) setAsking({ go }); }, []), release = useDraftQuestion(dirty, ask);
  const out = async (go?: () => void) => { setAsking(null); await release(); (close || go)?.(); };
  const leave = (go?: () => void) => {
    if (saving) return;
    if (asking) setAsking(null); else if (dirty) ask(go); else void out(go);
  };
  return {
    leave, done: () => void out(), free: release,
    dialog: asking && <SaveChangesDialog busy={saving} make={make} onStay={() => setAsking(null)} onDiscard={() => void out(asking.go)}
      onSave={async () => { if (await onSave()) void out(asking.go); else setAsking(null); }} />,
  };
}
