"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/Icon";

type Choice = { text: string; sub: string };

// Pregunta en sortir d'un formulari amb canvis: «Vols desar els canvis?».
// La majoria de formularis no tenen botó de desar a part: només el de tirar enrere
// (o tancar), i és aquí on tries. «Sí» desa i surt; «No, sortir sense desar» se'n va i prou.
// Tocar fora del diàleg o prémer Esc no fa ni una cosa ni l'altra: et
// quedes al formulari, tal com estaves.
export default function SaveChangesDialog({ busy = false, error = "", yes, make, also, onSave, onDiscard, onStay }: {
  busy?: boolean;
  error?: string; // no s'ha pogut desar: es queda oberta, i s'hi pot tornar
  make?: { ask: string; yes: string }; // en sortir de crear una cosa nova: «Crear el bolo?», «Crea'l» o «Descarta»
  yes?: Choice; // si «Sí» no diu prou què es desa
  also?: Choice & { onClick: () => void }; // una altra manera de desar-ho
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
        <div className="cf-confirm-title" id="save-changes-title">{make ? make.ask : "Vols desar els canvis?"}</div>
        {error && <div className="sh-error" role="alert">{error}</div>}
        <div className={"modal-actions cf-confirm-actions cf-confirm-save" + (yes ? " choice" : "")}>
          <button type="button" className="btn-save" disabled={busy} onClick={onSave} data-help="desar-si">
            {yes ? <span><b>{busy ? "Desant…" : yes.text}</b><small>{yes.sub}</small></span> : make ? <>{busy ? "Creant…" : make.yes}</> : <><Icon name="save" size={17} />{busy ? "Desant…" : "Sí"}</>}
          </button>
          {also && <button type="button" className="btn-outline" disabled={busy} onClick={also.onClick} data-help="desar-aqui"><span><b>{also.text}</b><small>{also.sub}</small></span></button>}
          <button type="button" className="btn-outline" disabled={busy} onClick={onDiscard}>{make ? "Descarta" : "No, sortir sense desar"}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
