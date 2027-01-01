"use client";

import { useEffect, useState, type ComponentProps, type MutableRefObject } from "react";
import { createPortal } from "react-dom";
import SaveButton from "@/components/SaveButton";
import { useSaveQuestion } from "@/components/useSaveQuestion";

/** Qui vol sortir d'una pantalla de la configuració: si hi ha canvis, primer es pregunta. */
export type LeaveAsk = MutableRefObject<((go: () => void) => void) | null>;
export const SAVE_SLOT = "gr-save";

// El botó de desar d'una pantalla de la configuració del grup, a la capçalera (GroupBar), i la
// pregunta en sortir-ne amb canvis. «onSave» diu si s'ha pogut desar tot.
export default function SaveInBar({ leaving, onSave, ...button }: Omit<ComponentProps<typeof SaveButton>, "onSave"> & { leaving: LeaveAsk; onSave: () => Promise<boolean> }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const { leave, dialog } = useSaveQuestion({ dirty: button.dirty, saving: button.saving, onSave });
  useEffect(() => setSlot(document.getElementById(SAVE_SLOT)), []);
  useEffect(() => {
    leaving.current = leave;
    return () => { leaving.current = null; };
  });
  return (
    <>
      {slot && createPortal(<SaveButton {...button} onSave={() => void onSave()} />, slot)}
      {dialog}
    </>
  );
}
