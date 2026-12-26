"use client";

import Icon from "@/components/Icon";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Band, Concert } from "@/lib/types";
import ConfirmDialog from "@/components/ConfirmDialog";
import type { Rider, Setlist, BandEditor } from "@/lib/material-types";
import { songDurationSecs, formatTotalDuration, isFileRider } from "@/lib/material-types";
import type { LinkedMember } from "@/lib/group-data";
import { emptyRiderContent } from "@/lib/material-types";
import type { Song as LibrarySong } from "@/lib/songs";
import { today, pad2, capitalize, formatDate, MONTH_FULL, WEEKDAY_SHORT } from "@/lib/format";
import { saveRiderAction, deleteRiderAction, deleteSetlistAction, setBandEditorAction } from "@/app/(app)/grup/material-actions";
import { setConcertMaterialAction } from "@/app/(app)/grup/material-actions";
import SetlistEditor from "@/components/SetlistEditor";
import PrintScoresModal from "@/components/PrintScoresModal";
import { GsBtn, GsEmpty, GsHead, GsLink } from "@/components/GroupParts";

function publicUrl(token: string): string {
  return `${window.location.origin}/m/${token}`;
}

// Obrir-ne el PDF, copiar-ne l'enllaç i enviar-lo per WhatsApp.
function ShareBtns({ token, what, bandName, hideLink = false }: { token: string; what: string; bandName: string; hideLink?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <GsBtn icon="file" label="Obre el PDF" onClick={() => window.open(publicUrl(token), "_blank")} />
      {!hideLink && (
        <GsBtn icon={copied ? "check" : "link"} label={copied ? "Enllaç copiat" : "Copia l'enllaç"}
          onClick={async () => {
            await navigator.clipboard.writeText(publicUrl(token));
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }} />
      )}
      <GsBtn icon="whatsapp" label="Envia-ho per WhatsApp" look="wa" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`${what} de ${bandName}: ${publicUrl(token)}`)}`, "_blank")} />
    </>
  );
}

const EVENT_KIND_LABELS: Record<string, string> = { bolo: "Bolo", assaig: "Assaig", reunio: "Reunió", altre: "Esdeveniment", premsa: "Premsa" };

// Calendari mensual per assignar una setlist a qualsevol esdeveniment (bolo,
// assaig, reunió…): cada dia amb un esdeveniment és clicable, i el que ja
// té aquesta setlist assignada surt en verd amb un tick; a sota, la llista
// dels propers esdeveniments per assignar-la sense buscar el dia.
function initialMonthOffset(concerts: Concert[], todayStr: string): number {
  if (!concerts.length) return 0;
  const upcoming = concerts.filter((c) => c.date >= todayStr).sort((a, b) => a.date.localeCompare(b.date))[0];
  const target = upcoming || concerts.slice().sort((a, b) => b.date.localeCompare(a.date))[0];
  const now = new Date();
  const t = new Date(parseInt(target.date.slice(0, 4), 10), parseInt(target.date.slice(5, 7), 10) - 1, 1);
  return (t.getFullYear() - now.getFullYear()) * 12 + (t.getMonth() - now.getMonth());
}

function AssignSetlistModal({ setlist, concerts, onClose, onDone }: {
  setlist: Setlist;
  concerts: Concert[];
  onClose: () => void;
  onDone: (concertId: string, assign: boolean) => Promise<void>;
}) {
  const todayStr = today();
  const [monthOffset, setMonthOffset] = useState(() => initialMonthOffset(concerts, todayStr));
  const [busyId, setBusyId] = useState<string | null>(null);

  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const y = base.getFullYear(), mIdx = base.getMonth();
  const startOffset = (base.getDay() + 6) % 7;
  const daysInMonth = new Date(y, mIdx + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const eventsByDate: Record<string, Concert[]> = {};
  concerts.forEach((c) => { (eventsByDate[c.date] = eventsByDate[c.date] || []).push(c); });
  const upcoming = concerts
    .filter((c) => c.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || "").localeCompare(b.time || ""))
    .slice(0, 14);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal assign-cal-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="rider-name-input" style={{ fontWeight: 700, fontSize: 16 }}>Assigna &ldquo;{setlist.name}&rdquo;</div>
          <button className="cf-head-close" title="Tancar" aria-label="Tancar" onClick={onClose}>✕</button>
        </div>
        <div className="t-dim" style={{ fontSize: 12.5, margin: "2px 0 14px" }}>
          Clica el dia d&apos;un esdeveniment (bolo, assaig, reunió…) o tria&apos;l de la llista de sota.
        </div>
        <div className="assign-cal-nav">
          <button type="button" className="row-rs-btn" title="Mes anterior" onClick={() => setMonthOffset((v) => v - 1)}>‹</button>
          <div className="assign-cal-title">{capitalize(MONTH_FULL[mIdx])} {y}</div>
          <button type="button" className="row-rs-btn" title="Mes següent" onClick={() => setMonthOffset((v) => v + 1)}>›</button>
        </div>
        <div className="assign-cal-grid">
          {WEEKDAY_SHORT.map((w) => <span key={w} className="assign-cal-wd">{w}</span>)}
          {cells.map((d, i) => {
            if (!d) return <span key={"e" + i}></span>;
            const dateStr = `${y}-${pad2(mIdx + 1)}-${pad2(d)}`;
            const evs = eventsByDate[dateStr] || [];
            const ev = evs[0];
            const assigned = !!ev && ev.setlistId === setlist.id;
            return (
              <button
                key={dateStr}
                type="button"
                className={"assign-cal-day" + (dateStr === todayStr ? " today" : "") + (evs.length ? " has" : "") + (assigned ? " assigned" : "")}
                disabled={!ev || busyId === ev.id}
                title={ev ? `${EVENT_KIND_LABELS[ev.kind || "bolo"] || "Bolo"}${ev.venue ? " · " + ev.venue : ""}` : undefined}
                onClick={async () => {
                  if (!ev) return;
                  setBusyId(ev.id);
                  await onDone(ev.id, !assigned);
                  setBusyId(null);
                }}
              >
                <span className="assign-cal-daynum">{d}</span>
                {assigned && <span className="assign-cal-check">✓</span>}
              </button>
            );
          })}
        </div>
        {concerts.length === 0 && (
          <div className="t-dim" style={{ fontSize: 12.5, marginTop: 10 }}>Aquest grup encara no té cap esdeveniment.</div>
        )}
        {upcoming.length > 0 && (
          <div className="assign-list">
            <div className="instr-cat-title">Propers esdeveniments</div>
            {upcoming.map((ev) => {
              const assigned = ev.setlistId === setlist.id;
              return (
                <button
                  key={ev.id} type="button" className={"assign-row" + (assigned ? " on" : "")}
                  disabled={busyId === ev.id}
                  onClick={async () => { setBusyId(ev.id); await onDone(ev.id, !assigned); setBusyId(null); }}
                >
                  <span className="assign-row-date">{formatDate(ev.date)}{ev.time ? ` · ${ev.time}` : ""}</span>
                  <span className="assign-row-main">{EVENT_KIND_LABELS[ev.kind || "bolo"] || "Bolo"}{ev.venue || ev.city ? ` · ${ev.venue || ev.city}` : ""}</span>
                  <span className="assign-row-state">{busyId === ev.id ? "…" : assigned ? "✓ Assignada" : "Assigna"}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// Caixa de permisos: quins membres amb compte d'Escenari poden editar.
function AccessBox({ band, linkedMembers, editors, kind }: { band: Band; linkedMembers: LinkedMember[]; editors: BandEditor[]; kind: "riders" | "setlists" }) {
  const router = useRouter();
  const byId: Record<string, BandEditor> = {};
  editors.forEach((e) => { byId[e.clerkUserId] = e; });
  if (!linkedMembers.length) return <div className="gs-access"><small><Icon name="lock" />Quan algú del grup tingui compte d&apos;Escenari, aquí el podràs deixar editar</small></div>;
  return (
    <div className="gs-access">
      <small><Icon name="lock" />Qui ho pot editar, a més de tu</small>
      <div className="gs-chips">
        {linkedMembers.map((m) => {
          const cur = byId[m.clerkUserId] || { clerkUserId: m.clerkUserId, canRiders: false, canSetlists: false };
          const active = kind === "riders" ? cur.canRiders : cur.canSetlists;
          return (
            <button
              key={m.clerkUserId}
              type="button"
              className={"ev-chip" + (active ? " on" : "")} aria-pressed={active}
              onClick={async () => {
                await setBandEditorAction(band.id, m.clerkUserId, {
                  canRiders: kind === "riders" ? !active : cur.canRiders,
                  canSetlists: kind === "setlists" ? !active : cur.canSetlists,
                });
                router.refresh();
              }}
            >
              {active && <Icon name="check" />}{m.memberName || m.profileName}
            </button>
          );
        })}
      </div>
    </div>
  );
}
export function RidersPanel({ band, riders, linkedMembers, editors, canEdit, isManager }: {
  band: Band;
  riders: Rider[];
  linkedMembers: LinkedMember[];
  editors: BandEditor[];
  canEdit: boolean;
  isManager: boolean;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Rider | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  function handleNewRider() {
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
            <GsBtn icon="plus" label="Nou rider" data-help="grup-rider-nou" text={creating ? "Creant…" : "Rider"} look="main" disabled={creating} onClick={handleNewRider} />
          </>
        )}
      </GsHead>
      {dragOver && <div className="gs-empty"><Icon name="upload" /><span>Deixa&apos;l anar per crear un rider amb aquest PDF</span></div>}
      {riders.length === 0 ? (
        !dragOver && <GsEmpty icon="sliders">{canEdit ? "Crea un rider o puja'n un que ja tinguis en PDF" : "Encara no hi ha cap rider"}</GsEmpty>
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
      {isManager && <AccessBox band={band} linkedMembers={linkedMembers} editors={editors} kind="riders" />}
    </section>
  );
}

export function SetlistsPanel({ band, setlists, linkedMembers, editors, canEdit, isManager, songs, concerts = [] }: {
  band: Band;
  setlists: Setlist[];
  linkedMembers: LinkedMember[];
  editors: BandEditor[];
  canEdit: boolean;
  isManager: boolean;
  songs?: LibrarySong[];
  concerts?: Concert[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<{ setlist: Setlist | null } | null>(null);
  const [assigning, setAssigning] = useState<Setlist | null>(null);
  const [printing, setPrinting] = useState<Setlist | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Setlist | null>(null);
  // Qualsevol esdeveniment del grup (bolo, assaig, reunió…) pot portar la
  // setlist — tret dels cancel·lats.
  const assignableConcerts = concerts.filter((c) => c.status !== "cancel·lat");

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
              <div key={s.id} className="gs-card gs-doc">
                <button type="button" className="gr-hit" aria-label={`Obre ${s.name} al mode escenari`} onClick={() => router.push(`/escenari-mode/${s.id}`)} />
                {s.coverUrl ? <img className="gs-cover" src={s.coverUrl} alt="" /> : <span className="gr-ic"><Icon name="music" /></span>}
                <div className="gs-t">
                  <b><span>{s.name}</span></b>
                  <small>{n} {n === 1 ? "cançó" : "cançons"}{total ? ` · ${formatTotalDuration(total)}` : ""}</small>
                </div>
                <GsBtn icon="play" label="Mode escenari: les lletres a pantalla completa" look="tint" data-help="setlist-escenari" onClick={() => router.push(`/escenari-mode/${s.id}`)} />
                <div className="gs-tools">
                  <ShareBtns token={s.publicToken} what="Setlist" bandName={band.name} hideLink />
                  <GsBtn icon="printer" label="Imprimeix les partitures" onClick={() => setPrinting(s)} />
                  {(isManager || canEdit) && <GsBtn icon="calendar" label="Assigna-la a un esdeveniment" onClick={() => setAssigning(s)} />}
                  {canEdit && <GsBtn icon="pencil" label="Edita la setlist" onClick={() => setEditing({ setlist: s })} />}
                  {canEdit && <GsBtn icon="trash" label="Elimina la setlist" look="danger" onClick={() => setPendingDelete(s)} />}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {isManager && <AccessBox band={band} linkedMembers={linkedMembers} editors={editors} kind="setlists" />}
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
      {assigning && (
        <AssignSetlistModal
          setlist={assigning}
          concerts={assignableConcerts}
          onClose={() => setAssigning(null)}
          onDone={async (concertId, assign) => {
            await setConcertMaterialAction(concertId, "setlist", assign ? assigning.id : null);
            router.refresh();
          }}
        />
      )}
    </section>
  );
}
