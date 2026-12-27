"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/Icon";

// Pregunta en sortir d'un formulari amb canvis: «Vols desar els canvis?».
// Els formularis ja no tenen botó de desar a part: només el de tirar enrere
// (o tancar), i és aquí on tries. «Sí» desa i surt; «No, sortir sense desar» se'n va i prou.
// Tocar fora del diàleg o prémer Esc no fa ni una cosa ni l'altra: et
// quedes al formulari, tal com estaves.
export default function SaveChangesDialog({ busy = false, onSave, onDiscard, onStay }: {
  busy?: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onStay: () => void;
}) {
  // Esc tanca només aquesta pregunta: s'atura aquí (fase de captura) perquè
  // no arribi a la finestra o el formulari de sota, que també es tanquen amb Esc.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (!busy) onStay();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, onStay]);

  return createPortal(
    <div className="modal-overlay cf-confirm-overlay" onClick={(e) => { e.stopPropagation(); if (!busy) onStay(); }}>
      <div className="modal cf-confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="save-changes-title" onClick={(e) => e.stopPropagation()}>
        <div className="cf-confirm-title" id="save-changes-title">Vols desar els canvis?</div>
        <div className="modal-actions cf-confirm-actions cf-confirm-save">
          <button type="button" className="btn-save" disabled={busy} onClick={onSave} data-help="desar-si"><Icon name="save" size={17} />{busy ? "Desant…" : "Sí"}</button>
          <button type="button" className="btn-outline" disabled={busy} onClick={onDiscard}>No, sortir sense desar</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
