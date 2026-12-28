"use client";

import Icon from "@/components/Icon";
import { showSoon } from "@/components/Soon";
import { SOON } from "@/lib/soon";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Band } from "@/lib/types";
import ConfirmDialog from "@/components/ConfirmDialog";
import type { Rider, Setlist } from "@/lib/material-types";
import { songDurationSecs, formatTotalDuration, isFileRider } from "@/lib/material-types";
import { emptyRiderContent } from "@/lib/material-types";
import type { Song as LibrarySong } from "@/lib/songs";
import { saveRiderAction, deleteRiderAction, deleteSetlistAction } from "@/app/(app)/grup/material-actions";
import SetlistEditor from "@/components/SetlistEditor";
import { markStage, useStageReturn } from "@/lib/stage-return";
import PrintScoresModal from "@/components/PrintScoresModal";
import RowMenu from "@/components/RowMenu";
import { GsBtn, GsEmpty, GsHead, GsLink } from "@/components/GroupParts";

function publicUrl(token: string): string {
  return `${window.location.origin}/m/${token}`;
}

// Obrir-ne el PDF, copiar-ne l'enllaç i enviar-lo per WhatsApp.
function ShareBtns({ token, what, bandName }: { token: string; what: string; bandName: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <GsBtn icon="file" label="Obre el PDF" onClick={() => window.open(publicUrl(token), "_blank")} />
      <GsBtn icon={copied ? "check" : "link"} label={copied ? "Enllaç copiat" : "Copia l'enllaç"}
        onClick={async () => {
          await navigator.clipboard.writeText(publicUrl(token));
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        }} />
      <GsBtn icon="whatsapp" label="Envia-ho per WhatsApp" look="wa" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`${what} de ${bandName}: ${publicUrl(token)}`)}`, "_blank")} />
    </>
  );
}

export function RidersPanel({ band, riders, canEdit }: {
  band: Band;
  riders: Rider[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Rider | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  function handleNewRider() {
    if (SOON.newRider) return showSoon("Crear riders");
    // No es crea cap entrada aquí: s'obre l'editor en mode "nou" i el
    // rider no es desa fins que l'usuari clica "Fet". Si surt abans, no
    // queda res a la llista.
    setCreating(true);
    router.push(`/rider/new?band=${band.id}`);
  }

  // Un "drag" intern de l'app mai porta fitxers de debò — "Files" a
  // dataTransfer.types només hi és quan l'origen és el sistema
  // (Finder/Explorador).
  function isFileDrag(e: React.DragEvent) {
    return Array.from(e.dataTransfer?.types || []).includes("Files");
  }

  // Arrossegar un PDF ja fet a sobre de la llista el desa directament com a
  // rider nou (una única pàgina d'annex amb el document tal qual, com a la
  // pestanya "Annexos" de l'editor) — sense passar per l'editor. Es queda
  // a la llista, llest per obrir/compartir en PDF amb els botons de sempre.
  async function createRiderFromFile(file: File) {
    const fd = new FormData();
    fd.append("bandId", band.id);
    fd.append("file", file);
    const res = await fetch("/api/rider-annex/upload", { method: "POST", body: fd });
    const data = await res.json();
    if (!data.ok) { alert(data.error || "No s'ha pogut pujar " + file.name); return; }
    const content = emptyRiderContent();
    const title = (file.name || "Document").replace(/\.[a-zA-Z0-9]+$/, "");
    content.pages = [{
      id: "pg" + Date.now() + Math.floor(Math.random() * 1000),
      title, body: "",
      fileUrl: data.url, fileMime: data.mime, fileName: data.name,
    }];
    await saveRiderAction({ id: null, bandId: band.id, name: title || "Rider tècnic", content });
  }
  async function handleDropFiles(files: File[]) {
    const pdfs = files.filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    if (!pdfs.length) { alert("Només es poden pujar documents PDF"); return; }
    setCreating(true);
    try {
      for (const f of pdfs) await createRiderFromFile(f);
      router.refresh();
    } finally {
      setCreating(false);
    }
  }

  return (
    <section style={{ "--hue": 75 } as React.CSSProperties} className={dragOver ? "gs-drop" : undefined}
      onDragEnter={(e) => { if (canEdit && isFileDrag(e)) { e.preventDefault(); setDragOver(true); } }}
      onDragOver={(e) => { if (canEdit && isFileDrag(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setDragOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false); }}
      onDrop={(e) => {
        if (!canEdit || !isFileDrag(e)) return;
        e.preventDefault();
        setDragOver(false);
        handleDropFiles(Array.from(e.dataTransfer.files));
      }}>
      <GsHead title="Riders" n={riders.length}>
        {canEdit && (
          <>
            <GsBtn icon="upload" label="Puja un rider ja fet (PDF)" data-help="grup-rider-puja" disabled={creating} onClick={() => fileInput.current?.click()} />
            <input ref={fileInput} type="file" hidden accept="application/pdf,.pdf" multiple
              onChange={(e) => { const fs = Array.from(e.target.files || []); if (fs.length) handleDropFiles(fs); e.target.value = ""; }} />
            <GsBtn icon="plus" label="Nou rider" data-help="grup-rider-nou" text={creating ? "Creant…" : "Rider"} look="main" aria-disabled={SOON.newRider || undefined} disabled={creating} onClick={handleNewRider} />
          </>
        )}
      </GsHead>
      {dragOver && <div className="gs-empty"><Icon name="upload" /><span>Deixa&apos;l anar per crear un rider amb aquest PDF</span></div>}
      {riders.length === 0 ? (
        !dragOver && <GsEmpty icon="sliders">{canEdit ? (SOON.newRider ? "Puja un rider que ja tinguis en PDF" : "Crea un rider o puja'n un que ja tinguis en PDF") : "Encara no hi ha cap rider"}</GsEmpty>
      ) : (
        <div className="gs-list wide">
          {riders.map((r) => {
            const channels = r.content.inputs.filter((i) => i.source.trim()).length;
            const fileRider = isFileRider(r.content), { items, widthM, depthM } = r.content.stage;
            return (
              <div key={r.id} className="gs-card gs-doc">
                <button type="button" className="gr-hit" aria-label={`Obre el PDF de ${r.name}`} onClick={() => window.open(publicUrl(r.publicToken), "_blank")} />
                <span className="gr-ic"><Icon name={fileRider ? "file" : "sliders"} /></span>
                <div className="gs-t">
                  <b><span>{r.name}</span></b>
                  <small>{fileRider ? r.content.pages[0].fileName || "PDF" : `${channels} ${channels === 1 ? "canal" : "canals"} · ${items.length} a l'escenari · ${widthM}×${depthM} m`}</small>
                </div>
                <div className="gs-tools">
                  <ShareBtns token={r.publicToken} what="Rider tècnic" bandName={band.name} />
                  {fileRider && <GsLink icon="download" label="Descarrega el PDF" href={`/api/rider-pdf/${r.publicToken}?dl=1`} download />}
                  {canEdit && !fileRider && <GsBtn icon="pencil" label="Edita el rider" onClick={() => router.push(`/rider/${r.id}`)} />}
                  {canEdit && <GsBtn icon="trash" label="Elimina el rider" look="danger" onClick={() => setPendingDelete(r)} />}
                </div>
              </div>
            );
          })}
        </div>
      )}
        {pendingDelete && (
          <ConfirmDialog
            title="Eliminar el rider?"
            message={<>S&apos;eliminarà <strong>{pendingDelete.name}</strong>.</>}
            confirmLabel="Eliminar el rider"
            onCancel={() => setPendingDelete(null)}
            onConfirm={async () => { await deleteRiderAction(band.id, pendingDelete.id); setPendingDelete(null); router.refresh(); }}
          />
        )}
    </section>
  );
}

export function SetlistsPanel({ band, setlists, canEdit, songs }: {
  band: Band;
  setlists: Setlist[];
  canEdit: boolean;
  songs?: LibrarySong[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<{ setlist: Setlist | null } | null>(null);
  const [printing, setPrinting] = useState<Setlist | null>(null);
  useStageReturn();
  const openStage = (s: Setlist) => router.push(markStage(`/escenari-mode/${s.id}`, s.id));
  const [pendingDelete, setPendingDelete] = useState<Setlist | null>(null);

  return (
    <section style={{ "--hue": 290 } as React.CSSProperties}>
      <GsHead title="Setlists" n={setlists.length}>
        {canEdit && <GsBtn icon="plus" label="Nova setlist" look="tint" data-help="grup-setlist-nova" onClick={() => setEditing({ setlist: null })} />}
      </GsHead>
      {setlists.length === 0 ? (
        <GsEmpty icon="music">Encara no hi ha cap setlist</GsEmpty>
      ) : (
        <div className="gs-list">
          {setlists.map((s) => {
            const total = s.songs.reduce((acc, song) => acc + songDurationSecs(song.duration), 0);
            const n = s.songs.filter((x) => x.title.trim()).length;
            return (
              <div key={s.id} data-stage={s.id} className="gs-card gs-doc gs-setlist">
                <button type="button" className="gr-hit" aria-label={`Obre ${s.name} al mode escenari`} onClick={() => openStage(s)} />
                {s.coverUrl ? <img className="gs-cover" src={s.coverUrl} alt="" /> : <span className="gr-ic"><Icon name="music" /></span>}
                <div className="gs-t">
                  <b>
                    <span>{s.name}</span>
                    <button type="button" className="gs-ghost" title="Obre el PDF" aria-label={`Obre el PDF de ${s.name}`} onClick={() => window.open(publicUrl(s.publicToken), "_blank")}><Icon name="file" /></button>
                    <button type="button" className="gs-ghost" title="Imprimeix les partitures" aria-label={`Imprimeix les partitures de ${s.name}`} onClick={() => setPrinting(s)}><Icon name="printer" /></button>
                  </b>
                  <small>{n} {n === 1 ? "cançó" : "cançons"}{total ? ` · ${formatTotalDuration(total)}` : ""}</small>
                </div>
                <GsBtn icon="play" label="Mode escenari: les lletres a pantalla completa" look="tint" data-help="setlist-escenari" onClick={() => openStage(s)} />
                {canEdit && (
                  <div className="gs-acts">
                    <RowMenu name={s.name} className="gs-ghost" items={[
                      { icon: "pencil", label: "Edita la setlist", onClick: () => setEditing({ setlist: s }) },
                      { icon: "trash", label: "Elimina la setlist", danger: true, onClick: () => setPendingDelete(s) },
                    ]} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {pendingDelete && (
        <ConfirmDialog
          title="Eliminar la setlist?" message={<>S&apos;eliminarà <strong>{pendingDelete.name}</strong>. Les cançons es queden al repertori.</>} confirmLabel="Eliminar la setlist"
          onCancel={() => setPendingDelete(null)}
          onConfirm={async () => { await deleteSetlistAction(band.id, pendingDelete.id); setPendingDelete(null); router.refresh(); }}
        />
      )}
      {editing && <SetlistEditor band={band} setlist={editing.setlist} librarySongs={songs || []} onClose={() => { setEditing(null); router.refresh(); }} />}
      {printing && (
        <PrintScoresModal
          bandId={band.id}
          title={printing.name}
          songs={printing.songs}
          librarySongs={songs || []}
          onClose={() => setPrinting(null)}
        />
      )}
    </section>
  );
}
