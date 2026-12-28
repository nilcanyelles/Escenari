"use client";

import Icon from "@/components/Icon";
import RowMenu from "@/components/RowMenu";
import { VoiceIcon } from "@/components/stage/StagePanels";
import { ALL_VOICES } from "@/lib/song-instruments";
import type { SongFile } from "@/lib/songs";
import { instrumentBaseName } from "@/lib/tags";

export const fileSize = (bytes: number) => (bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// Una sola llista: cada instrument de la cançó amb les seves partitures.
export default function SongScores({ instruments, strays, filesOf, uploading, onUpload, onOpen, onDelete, onAdd, onTwin, onRemove, onRestore }: {
  instruments: string[]; strays: string[]; // strays: tenen partitures i ja no són a la llista
  filesOf: (instrument: string) => SongFile[]; uploading: string;
  onUpload: (instrument: string) => void; onOpen: (f: SongFile) => void; onDelete: (f: SongFile) => void;
  onAdd: () => void; onTwin: (instrument: string) => void; onRemove: (instrument: string) => void; onRestore: (instrument: string) => void;
}) {
  const row = (ins: string, stray = false) => {
    const files = filesOf(ins);
    return (
      <li key={ins} className={"cs-in" + (stray ? " stray" : "")}>
        <div>
          <VoiceIcon name={ins} size={36} />
          <b>{ins}{stray && <small>No és a la llista d&apos;instruments</small>}</b>
          {stray ? <button type="button" className="me-btn soft" onClick={() => onRestore(ins)}>Torna&apos;l a posar</button> : (
            <>
              <button type="button" className="me-round soft" disabled={!!uploading} aria-label={`Afegeix una partitura a ${ins}`} title="Afegeix una partitura" onClick={() => onUpload(ins)}>{uploading === ins ? <span className="me-spin" /> : <Icon name="plus" size={20} />}</button>
              {ins === ALL_VOICES ? <i /> : <RowMenu name={ins} items={[
                { icon: "copy", label: "Afegeix-ne un altre", onClick: () => onTwin(instrumentBaseName(ins)) },
                { icon: "trash", label: "Treu l'instrument", danger: true, onClick: () => onRemove(ins) },
              ]} />}
            </>
          )}
        </div>
        {files.length > 0 && (
          <ul>
            {files.map((f) => (
              <li key={f.id}>
                <button type="button" className="cs-file" title="Obre-la" onClick={() => onOpen(f)}><Icon name={f.mime.startsWith("image") ? "image" : "score"} size={18} /><span>{f.name}</span><small>{fileSize(f.size)}</small></button>
                <button type="button" className="me-round" aria-label={`Elimina ${f.name}`} title="Elimina" onClick={() => onDelete(f)}><Icon name="trash" size={18} /></button>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };
  return (
    <>
      <ul className="cs-list">{row(ALL_VOICES)}{instruments.map((i) => row(i))}{strays.map((i) => row(i, true))}</ul>
      <button type="button" className="me-btn soft wide" onClick={onAdd}><Icon name="plus" size={18} />Instrument</button>
    </>
  );
}
