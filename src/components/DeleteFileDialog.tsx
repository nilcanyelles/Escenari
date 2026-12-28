"use client";

import { useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { deleteFileAction } from "@/app/(app)/grup/songs-actions";

// Pregunta abans d'eliminar una partitura o un àudio: no es pot recuperar, i no
// espera que es desi la cançó.
export default function DeleteFileDialog({ bandId, file, onClose, onDeleted }: {
  bandId: string | null;
  file: { id: string; name: string };
  onClose: () => void;
  onDeleted: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function remove() {
    setBusy(true);
    setError(false);
    try { await deleteFileAction(bandId, file.id); }
    catch { setBusy(false); setError(true); return; }
    await onDeleted();
    onClose();
  }
  return (
    <ConfirmDialog
      title="Vols eliminar aquest fitxer?"
      message={<>
        <b className="cf-confirm-file">{file.name}</b>
        S&apos;elimina ara mateix i no es pot recuperar.
        {error && <div className="sh-error" role="alert">No s&apos;ha pogut eliminar. Torna-ho a provar.</div>}
      </>}
      busy={busy} onConfirm={remove} onCancel={onClose}
    />
  );
}
