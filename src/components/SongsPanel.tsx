"use client";

import { Fragment, useEffect, useState } from "react";
import BandLogo from "@/components/BandLogo";
import { useRouter, usePathname } from "next/navigation";
import type { Band } from "@/lib/types";
import type { Song } from "@/lib/songs";
import { hasChords, keyOfLyrics, parseChordLine, transposeChord } from "@/lib/chords";
import { normalize } from "@/lib/text";
import { tagColors, uniqueTags } from "@/lib/tags";
import { saveSongAction, deleteSongAction, reorderSongsAction } from "@/app/(app)/grup/songs-actions";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import { GsBtn, GsEmpty, GsHead } from "@/components/GroupParts";

// Lletra amb acords [Am] pintats damunt del text, amb transposició. El to de la
// cançó decideix com s'escriuen els acords transportats (Eb o D#).
export function LyricsView({ lyrics, semitones, songKey = "" }: { lyrics: string; semitones: number; songKey?: string }) {
  const key = keyOfLyrics(lyrics, songKey);
  return (
    <div className="lyrics-view">
      {lyrics.split("\n").map((line, i) => {
        const chunks = parseChordLine(line);
        const anyChord = chunks.some((c) => c.chord);
        if (!anyChord) return <div key={i} className="lyrics-line">{line || " "}</div>;
        return (
          <div key={i} className="lyrics-line lyrics-line-chords">
            {chunks.map((c, j) => (
              <span key={j} className="lyrics-chunk">
                <span className="lyrics-chord">{c.chord ? transposeChord(c.chord, semitones, key) : " "}</span>
                <span>{c.text || (c.chord ? " " : "")}</span>
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

const PAGE_SIZE = 6;

export default function SongsPanel({ band, songs, canEdit }: { band: Band; songs: Song[]; canEdit: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  // Perquè l'editor de la cançó (Surt) sempre torni exactament a aquesta
  // pestanya (Cançons), sigui la del gestor o la del músic.
  const songHref = (id: string) => `/canco/${id}?back=${encodeURIComponent(pathname + "?tab=cancons")}&backLabel=${encodeURIComponent("Cançons")}`;
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [showAll, setShowAll] = useState(false);
  // Còpia local per poder reordenar a l'instant (arrossega i deixa anar)
  // sense esperar el router.refresh() — es torna a sincronitzar si la prop
  // canvia (p. ex. algú altre ha editat el repertori).
  const [ordered, setOrdered] = useState(songs);
  useEffect(() => { setOrdered(songs); }, [songs]);
  const [dragId, setDragId] = useState<string | null>(null);
  const [tagEditId, setTagEditId] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState("");
  // Avís quan es clica una cançó sense cap partitura ni àudio: no té sentit
  // entrar al mode escenari amb la pantalla buida.
  const [emptyWarnId, setEmptyWarnId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Song | null>(null);
  const [deleting, setDeleting] = useState(false);
  function openSong(s: Song) {
    if (s.files.length === 0) {
      setEmptyWarnId(s.id);
      window.setTimeout(() => setEmptyWarnId((id) => (id === s.id ? null : id)), 2200);
      return;
    }
    router.push(`/escenari-mode/song/${s.id}`);
  }

  const q = normalize(search.trim());
  const list = q
    ? ordered.filter((s) => normalize(s.title).includes(q) || normalize(s.artist).includes(q) || s.tags.some((t) => normalize(t).includes(q)))
    : ordered;
  // L'ordre manual només té sentit sobre la llista sencera: mentre es
  // busca, es veuen els resultats normals però no es poden arrossegar.
  const reorderable = canEdit && !q;
  const visible = !q && !showAll ? list.slice(0, PAGE_SIZE) : list;
  // Etiquetes ja fetes servir en qualsevol cançó del repertori, per
  // recomanar-les en comptes d'haver-les de reescriure cada cop.
  const allTags = uniqueTags(ordered);

  // Arrossegar i deixar anar amb reflux en directe: cada cop que el
  // fantasma passa per sobre d'una altra fila, la resta ja es mou a la
  // posició que li tocaria si es deixés anar aquí mateix — el "drop" només
  // desa l'ordre que ja es veu.
  function dragOverRow(targetId: string) {
    if (!dragId || dragId === targetId) return;
    setOrdered((prev) => {
      const from = prev.findIndex((s) => s.id === dragId);
      const to = prev.findIndex((s) => s.id === targetId);
      if (from === -1 || to === -1 || from === to) return prev;
      const next = prev.slice();
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }
  function finalizeDrag() {
    if (dragId) reorderSongsAction(band.id, ordered.map((s) => s.id));
    setDragId(null);
  }

  async function commitTags(s: Song, nextTags: string[]) {
    setOrdered((prev) => prev.map((x) => (x.id === s.id ? { ...x, tags: nextTags } : x)));
    await saveSongAction({
      id: s.id, bandId: band.id, title: s.title, artist: s.artist, tempo: s.tempo, songKey: s.songKey,
      duration: s.duration, notes: s.notes, lyrics: s.lyrics, coverUrl: s.coverUrl, instruments: s.instruments, tags: nextTags,
    });
    router.refresh();
  }
  function addTagTo(s: Song) {
    const t = tagInput.trim();
    setTagInput("");
    if (!t || s.tags.some((x) => x.toLowerCase() === t.toLowerCase())) return;
    commitTags(s, [...s.tags, t]);
  }
  function pickSuggestion(s: Song, t: string) {
    setTagInput("");
    commitTags(s, [...s.tags, t]);
  }
  // Etiquetes que encara no té aquesta cançó, filtrades pel que s'ha
  // escrit fins ara — la llista d'on triar en comptes de reescriure-les.
  function suggestionsFor(s: Song): string[] {
    const qq = normalize(tagInput.trim());
    return allTags
      .filter((t) => !s.tags.some((x) => x.toLowerCase() === t.toLowerCase()))
      .filter((t) => !qq || normalize(t).includes(qq))
      .slice(0, 6);
  }

  return (
    <section style={{ "--hue": 155 } as React.CSSProperties}>
      <GsHead title="Repertori" n={songs.length}>
        {canEdit && (
          <GsBtn icon="plus" label="Nova cançó" text={creating ? "Creant…" : "Cançó"} look="main" data-help="grup-canco-nova" disabled={creating}
            onClick={async () => {
              setCreating(true);
              const { id } = await saveSongAction({
                id: null, bandId: band.id, title: "Nova cançó", artist: "", tempo: 0,
                songKey: "", duration: "", notes: "", lyrics: "", instruments: [],
              });
              router.push(songHref(id));
            }} />
        )}
      </GsHead>
      {songs.length > PAGE_SIZE && (
        <label className="gs-find">
          <Icon name="search" />
          <input type="search" placeholder="Cerca títol, artista o etiqueta…" aria-label="Cerca al repertori" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      )}

      {list.length === 0 ? (
        <GsEmpty icon="music">{songs.length ? "Cap cançó coincideix amb la cerca" : "Encara no hi ha cap cançó"}</GsEmpty>
      ) : (
        <div className="gs-songs">
          {visible.map((s) => {
            const scores = s.files.filter((f) => !f.mime.startsWith("audio")).length, audios = s.files.length - scores, tagging = tagEditId === s.id;
            return (
              <div
                key={s.id} className={"gs-card gs-song" + (dragId === s.id ? " dragging" : "") + (tagging ? " tagging" : "")}
                draggable={reorderable && !tagging}
                onDragStart={reorderable ? (e) => {
                  setDragId(s.id);
                  e.dataTransfer.effectAllowed = "move";
                  // Sense la imatge nativa que el navegador arrossega
                  // enganxada al cursor — l'únic fantasma ha de ser la
                  // fila mateixa, mig transparent, movent-se en directe.
                  const blank = new Image();
                  blank.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";
                  e.dataTransfer.setDragImage(blank, 0, 0);
                } : undefined}
                onDragEnter={reorderable ? () => dragOverRow(s.id) : undefined}
                onDragOver={reorderable ? (e) => e.preventDefault() : undefined}
                onDrop={reorderable ? (e) => e.preventDefault() : undefined}
                onDragEnd={reorderable ? () => finalizeDrag() : undefined}
              >
                <button type="button" className="gr-hit" aria-label={`Obre ${s.title} al mode escenari`} onClick={() => openSong(s)} />
                {reorderable && (
                  <span className="gs-grip" title="Arrossega per reordenar" aria-hidden="true">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                      {[6, 12, 18].map((y) => <Fragment key={y}><circle cx="8" cy={y} r="1.6" /><circle cx="16" cy={y} r="1.6" /></Fragment>)}
                    </svg>
                  </span>
                )}
                {s.coverUrl || band.logo
                  ? <BandLogo className="gs-cover" cover={s.coverUrl} src={band.logo} alt="" loading="lazy" draggable={false} />
                  : <span className="gs-cover" aria-hidden="true"><Icon name="music" /></span>}
                <div className="gs-t">
                  <b><span>{s.title}</span>{hasChords(s.lyrics) && <em title="Té acords">♪</em>}</b>
                  <div className="gs-song-sub">
                    <small>{s.artist || band.name}</small>
                    {scores > 0 && <i title="Partitures"><Icon name="file" />{scores}</i>}
                    {audios > 0 && <i title="Àudios"><Icon name="headphones" />{audios}</i>}
                    {s.tags.map((t) => {
                      const tc = tagColors(t), look = { background: tc.bg, color: tc.color };
                      return tagging
                        ? <button key={t} type="button" className="gs-tag" style={look} title={`Treu l'etiqueta ${t}`} onClick={() => commitTags(s, s.tags.filter((x) => x !== t))}>{t} ✕</button>
                        : <span key={t} className="gs-tag" style={look}>{t}</span>;
                    })}
                    {canEdit && !tagging && (
                      <button type="button" className="gs-tag add" title="Afegeix una etiqueta" aria-label={`Etiquetes de ${s.title}`} onClick={() => { setTagEditId(s.id); setTagInput(""); }}><Icon name="plus" /></button>
                    )}
                    {tagging && (
                      <span className="gs-tagging">
                        <input
                          className="field-input" autoFocus placeholder="Etiqueta…" aria-label="Etiqueta nova" value={tagInput}
                          onChange={(e) => setTagInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") { e.preventDefault(); addTagTo(s); }
                            if (e.key === "Escape") { e.preventDefault(); setTagEditId(null); }
                          }}
                        />
                        <GsBtn icon="check" label="Fet" look="tint" onClick={() => { addTagTo(s); setTagEditId(null); }} />
                        {suggestionsFor(s).map((t) => {
                          const tc = tagColors(t);
                          return <button key={t} type="button" className="gs-tag" style={{ background: tc.bg, color: tc.color }} onClick={() => pickSuggestion(s, t)}>+ {t}</button>;
                        })}
                      </span>
                    )}
                  </div>
                </div>
                {canEdit && (
                  <div className="gs-acts">
                    <button type="button" className="gs-ghost" title="Edita la cançó" aria-label={`Edita ${s.title}`} onClick={() => router.push(songHref(s.id))}><Icon name="pencil" /></button>
                    <button type="button" className="gs-ghost out" title="Elimina la cançó" aria-label={`Elimina ${s.title}`} onClick={() => setDeleteTarget(s)}><Icon name="trash" /></button>
                  </div>
                )}
                {emptyWarnId === s.id && <div className="gs-toast" role="status">{canEdit ? "Afegeix-hi partitures per obrir-la al mode escenari" : "Encara no té partitures"}</div>}
              </div>
            );
          })}
        </div>
      )}
      {!q && list.length > PAGE_SIZE && (
        <button type="button" className="gs-more" onClick={() => setShowAll((v) => !v)}>{showAll ? "Mostra'n menys" : `Mostra-les totes (${list.length})`}</button>
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Eliminar la cançó?"
          message={<>Segur que vols eliminar la cançó <strong>{deleteTarget.title}</strong>?</>}
          confirmLabel="Eliminar la cançó" busy={deleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            setDeleting(true);
            await deleteSongAction(band.id, deleteTarget.id);
            setDeleting(false);
            setDeleteTarget(null);
            router.refresh();
          }}
        />
      )}
    </section>
  );
}
