"use client";

import { useState } from "react";
import { deleteDriveFileAction, deleteDriveFolderAction, editDriveFileAction, saveDriveFolderAction } from "@/app/(app)/grup/drive-actions";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import Sheet from "@/components/Sheet";
import type { DriveFile, DriveFolder } from "@/lib/drive";

type Answer = { ok: boolean; error?: string };
// Desar o eliminar, i dir per què no s'ha pogut.
function useTry() {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function run<T extends Answer>(what: () => Promise<T>, then: (r: T) => void) {
    setBusy(true); setError("");
    const r = await what().catch((): Answer => ({ ok: false, error: "No s'ha pogut desar. Mira la connexió" }));
    setBusy(false);
    if (r.ok) then(r as T); else setError(r.error || "No s'ha pogut desar");
  }
  return { busy, error, run };
}
const Fail = ({ children }: { children: string }) => (children ? <p className="dv-full" role="alert"><Icon name="alert" size={18} />{children}</p> : null);

// El nom i la carpeta d'un fitxer, i eliminar-lo.
export function FileSheet({ bandId, file, folders, onClose, onDone }: { bandId: string; file: DriveFile; folders: DriveFolder[]; onClose: () => void; onDone: (gone: boolean) => void }) {
  const dot = file.name.lastIndexOf("."), [name, setName] = useState(dot > 0 ? file.name.slice(0, dot) : file.name), [folderId, setFolder] = useState(file.folderId), [removing, setRemoving] = useState(false);
  const { busy, error, run } = useTry();
  return (
    <>
      <Sheet alone title={file.kind === "foto" ? "Edita la foto" : file.kind === "video" ? "Edita el vídeo" : "Edita el document"} onClose={() => { if (!busy) onClose(); }}>
        <Fail>{removing ? "" : error}</Fail>
        <div className="gs-form">
          <input className="field-input" aria-label="Nom" placeholder="Nom" maxLength={150} value={name} onChange={(e) => setName(e.target.value)} />
          {folders.length > 0 && (
            <div className="gs-chips" role="group" aria-label="Carpeta">
              {[{ id: null, name: "Fora de carpetes" }, ...folders].map((f) => (
                <button key={f.id || "cap"} type="button" className={"ev-chip" + (folderId === f.id ? " on" : "")} aria-pressed={folderId === f.id} onClick={() => setFolder(f.id)}>{f.id && <Icon name="folder" />}{f.name}</button>
              ))}
            </div>
          )}
          <div className="te-sheet-foot two">
            <button type="button" className="btn-danger-outline" disabled={busy} onClick={() => setRemoving(true)}>Elimina</button>
            <button type="button" className="btn-save" disabled={busy || !name.trim()} onClick={() => run(() => editDriveFileAction(bandId, file.id, { name, folderId }), () => onDone(false))}>{busy ? "Desant…" : "Desa"}</button>
          </div>
        </div>
      </Sheet>
      {removing && (
        <ConfirmDialog title={file.kind === "foto" ? "Eliminar la foto?" : file.kind === "video" ? "Eliminar el vídeo?" : "Eliminar el document?"} busy={busy}
          message={error || <><strong>{file.name}</strong> s&apos;eliminarà per a tot el grup i no es podrà recuperar.</>}
          onCancel={() => setRemoving(false)} onConfirm={() => run(() => deleteDriveFileAction(bandId, file.id), () => onDone(true))} />
      )}
    </>
  );
}

// Una carpeta nova, o canviar-li el nom i eliminar-la. El que hi ha a dins no s'esborra mai.
export function FolderSheet({ bandId, folder, onClose, onDone }: { bandId: string; folder: DriveFolder | null; onClose: () => void; onDone: (id: string | null, name: string) => void }) {
  const [name, setName] = useState(folder?.name || ""), [removing, setRemoving] = useState(false), { busy, error, run } = useTry();
  return (
    <>
      <Sheet alone title={folder ? "Edita la carpeta" : "Carpeta nova"} onClose={() => { if (!busy) onClose(); }}>
        <Fail>{removing ? "" : error}</Fail>
        <form className="gs-form" onSubmit={(e) => { e.preventDefault(); if (name.trim() && !busy) void run(() => saveDriveFolderAction(bandId, folder?.id || null, name), (r) => { if (r.ok) onDone(r.id, name.trim()); }); }}>
          <input className="field-input" autoFocus aria-label="Nom de la carpeta" placeholder="Festa Major, logos, fotos de portada…" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <div className={"te-sheet-foot" + (folder ? " two" : "")}>
            {folder && <button type="button" className="btn-danger-outline" disabled={busy} onClick={() => setRemoving(true)}>Elimina</button>}
            <button type="submit" className="btn-save" disabled={busy || !name.trim()}>{busy ? "Desant…" : "Desa"}</button>
          </div>
        </form>
      </Sheet>
      {removing && folder && (
        <ConfirmDialog title="Eliminar la carpeta?" busy={busy} message={error || <>El que hi ha a <strong>{folder.name}</strong> no s&apos;esborra: quedarà a Documents, fora de la carpeta.</>}
          onCancel={() => setRemoving(false)} onConfirm={() => run(() => deleteDriveFolderAction(bandId, folder.id), () => onDone(null, ""))} />
      )}
    </>
  );
}
