"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";

// Diàleg de confirmació propi (mai el confirm() del navegador), amb el
// mateix aspecte que els de ConcertModal (.cf-confirm-*). "danger" pinta
// el botó de confirmar en vermell (eliminar, treure...).
export default function ConfirmDialog({ title, message, confirmLabel = "Elimina", cancelLabel = "Cancel·la", danger = true, busy = false, blocked = false, stacked = false, also, onConfirm, onCancel }: {
  title?: string;
  message: React.ReactNode;
  confirmLabel?: React.ReactNode;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  blocked?: boolean; // encara falta triar alguna cosa
  stacked?: boolean; // el botó sol, al mig, i a sota «Cancel·la», només el text
  also?: { label: string; onClick: () => void }; // una altra manera de fer-ho
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  // Portal al body: si el botó que l'obre és dins d'una taula amb scroll
  // horitzontal (com la llista de concerts), un "position: fixed" imbricat
  // en un ancestor amb overflow es renderitza mal en alguns navegadors
  // (apareix centrat respecte al contenidor amb scroll, no a la pantalla).
  return createPortal(
    <div className="modal-overlay cf-confirm-overlay" onClick={(e) => { e.stopPropagation(); if (!busy) onCancel(); }}>
      <div className="modal cf-confirm-modal" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {title && <div className="cf-confirm-title">{title}</div>}
        <div className="cf-confirm-message">{message}</div>
        <div className={"modal-actions cf-confirm-actions" + (also ? " three" : "") + (stacked ? " stacked" : "")}>
          <button type="button" className="btn-outline" disabled={busy} onClick={onCancel}>{cancelLabel}</button>
          {also && <button type="button" className="btn-outline" disabled={busy} onClick={also.onClick}>{also.label}</button>}
          {/* Sense autofocus al botó de confirmar: un Enter distret no ha
              d'eliminar res. */}
          <button type="button" className={danger ? "btn-danger-outline" : "btn-save"} disabled={busy || blocked} onClick={onConfirm} data-help="dialeg-confirma">
            {busy ? "Un moment…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
