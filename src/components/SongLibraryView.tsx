"use client";

import Icon from "@/components/Icon";
import BandLogo from "@/components/BandLogo";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Song } from "@/lib/songs";
import type { Setlist } from "@/lib/material-types";
import { normalize } from "@/lib/text";
import { bandPhotoDataUri, tagColors, uniqueTags } from "@/lib/tags";
import { saveSongAction, deleteSongAction } from "@/app/(app)/grup/songs-actions";
import { deleteSetlistAction } from "@/app/(app)/grup/material-actions";
import ConfirmDialog from "@/components/ConfirmDialog";
import { cameBack, markStage, useStageReturn } from "@/lib/stage-return";
import PrintScoresModal from "@/components/PrintScoresModal";
import SetlistEditor from "@/components/SetlistEditor";
import RowMenu, { type RowMenuItem } from "@/components/RowMenu";
import { useMedia } from "@/components/usePhone";
import { paths } from "@/lib/paths";

export type LibraryItem = { song: Song; bandId: string | null; bandName: string; bandColor: string; bandLogo: string; canEdit: boolean };
export type SetlistItem = { setlist: Setlist; bandId: string | null; bandName: string; bandColor: string; bandLogo: string; canEdit: boolean };
type BandOpt = { id: string; name: string; color1: string; logo: string; canEdit: boolean; canEditSetlists: boolean };

const MINE = "__mine__";

function WaveformIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <line x1="4" y1="10" x2="4" y2="14"></line>
      <line x1="9" y1="6" x2="9" y2="18"></line>
      <line x1="14" y1="3" x2="14" y2="21"></line>
      <line x1="19" y1="8" x2="19" y2="16"></line>
    </svg>
  );
}

// Biblioteca de cançons del músic: repertori de tots els grups (filtrable per
// grup i per text) i cançons pròpies, cada una amb mode escenari — clicar-la
// hi entra directament. Mateixa estètica que el Repertori d'un grup, amb
// etiquetes i edició/eliminació només on hi ha permís. El botó "Setlists"
// canvia la mateixa llista a les setlists d'aquells grups, amb els mateixos
// filtres (grup i cercador).
export default function SongLibraryView({ items, setlistItems, bands }: { items: LibraryItem[]; setlistItems: SetlistItem[]; bands: BandOpt[] }) {
  const router = useRouter();
  // L'editor d'una cançó d'un grup torna a la pestanya Cançons si no se li diu que és d'aquí que s'hi va.
  const songHref = (id: string, title: string, bandId?: string | null) => paths.song(id, title, bandId ? paths.library : "", bandId ? "Biblioteca de cançons" : "");
  const [view, setView] = useState<"songs" | "setlists">("songs");
  const [expandedSetlistId, setExpandedSetlistId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Amb el dit (mòbil i tauleta), tocar una cançó l'obre, i triar-ne diverses és un mode a part
  // que comença amb «Selecciona». Amb el ratolí, un clic la selecciona, com sempre.
  const touch = useMedia("(max-width: 640px), (pointer: coarse)");
  const [picking, setPicking] = useState(false);
  const choosing = touch && picking;
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
  const [bulkPrinting, setBulkPrinting] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<string>(MINE); // s'obre amb les pròpies; "" = totes, id de grup, o MINE (només per a cançons)
  const [pickingBand, setPickingBand] = useState(false);
  const [creating, setCreating] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LibraryItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [tagEditId, setTagEditId] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState("");
  const [pickingSetlistBand, setPickingSetlistBand] = useState(false);
  const [editingSetlist, setEditingSetlist] = useState<{ setlist: Setlist | null; band: { id: string; name: string; color1: string; logo: string } | null } | null>(null);
  const [deleteSetlistTarget, setDeleteSetlistTarget] = useState<SetlistItem | null>(null);
  const [deletingSetlist, setDeletingSetlist] = useState(false);

  // En tornar del mode escenari: la mateixa llista, amb els mateixos filtres.
  const openStage = (to: string, id = "") => router.push(markStage(to, id, { keep: { view, search, filter } }));
  useEffect(() => {
    const r = cameBack(), k = r?.keep;
    if (k?.view === "setlists" || setlistItems.some((it) => it.setlist.id === r?.id)) setView("setlists");
    if (k) { setSearch(k.search || ""); setFilter(k.filter ?? MINE); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useStageReturn();

  const allTags = useMemo(() => uniqueTags(items.map((it) => it.song)), [items]);

  async function createSong(bandId: string | null) {
    setPickingBand(false);
    setCreating(true);
    const { id } = await saveSongAction({ id: null, bandId, title: "Nova cançó", artist: "", tempo: 0, songKey: "", duration: "", notes: "", lyrics: "" });
    router.push(songHref(id, "Nova cançó", bandId));
  }

  // Grups on té permís per penjar-hi cançons — si no en té cap, directament
  // a cançó pròpia, sense preguntar per a un sol grup inexistent.
  const creatableBands = bands.filter((b) => b.canEdit);
  const creatableSetlistBands = bands.filter((b) => b.canEditSetlists);

  function createSetlist(bandId: string | null) {
    setPickingSetlistBand(false);
    const band = bandId ? bands.find((b) => b.id === bandId) : null;
    setEditingSetlist({ setlist: null, band: band ? { id: band.id, name: band.name, color1: band.color1, logo: band.logo } : null });
  }
  function editSetlist(it: SetlistItem) {
    setEditingSetlist({
      setlist: it.setlist,
      band: it.bandId ? { id: it.bandId, name: it.bandName, color1: it.bandColor, logo: it.bandLogo } : null,
    });
  }

  function setlistMenu(it: SetlistItem): RowMenuItem[] {
    return it.canEdit ? [
      { icon: "pencil", label: "Edita la setlist", onClick: () => editSetlist(it) },
      { icon: "trash", label: "Elimina la setlist", danger: true, onClick: () => setDeleteSetlistTarget(it) },
    ] : [];
  }

  async function commitTags(it: LibraryItem, nextTags: string[]) {
    const s = it.song;
    await saveSongAction({
      id: s.id, bandId: it.bandId, title: s.title, artist: s.artist, tempo: s.tempo, songKey: s.songKey,
      duration: s.duration, notes: s.notes, lyrics: s.lyrics, coverUrl: s.coverUrl, instruments: s.instruments, tags: nextTags,
    });
    router.refresh();
  }
  function addTagTo(it: LibraryItem) {
    const t = tagInput.trim();
    setTagInput("");
    if (!t || it.song.tags.some((x) => x.toLowerCase() === t.toLowerCase())) return;
    commitTags(it, [...it.song.tags, t]);
  }
  function pickSuggestion(it: LibraryItem, t: string) {
    setTagInput("");
    commitTags(it, [...it.song.tags, t]);
  }
  // Etiquetes que encara no té aquesta cançó, filtrades pel que s'ha escrit
  // fins ara — la llista d'on triar en comptes de reescriure-les.
  function suggestionsFor(it: LibraryItem): string[] {
    const qq = normalize(tagInput.trim());
    return allTags
      .filter((t) => !it.song.tags.some((x) => x.toLowerCase() === t.toLowerCase()))
      .filter((t) => !qq || normalize(t).includes(qq))
      .slice(0, 6);
  }

  // Les cançons sel·leccionades, en l'ordre en què s'han anat clicant
  // (l'ordre d'inserció d'un Set es manté) — tractades com si fossin una
  // setlist quan s'obre el mode escenari o s'imprimeixen totes alhora.
  const selectedItems = Array.from(selected)
    .map((id) => items.find((it) => it.song.id === id))
    .filter((it): it is LibraryItem => !!it);

  const deletable = selectedItems.filter((it) => it.canEdit);

  function clearSelection() {
    setSelected(new Set());
  }
  function toggle(id: string) {
    setSelected((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }
  function openSelection() {
    if (selectedItems.length === 1) openStage(paths.stageSong(selectedItems[0].song.id), selectedItems[0].song.id);
    else openStage(paths.stageSongs(selectedItems.map((x) => x.song.id)), selectedItems[0].song.id);
  }
  function songMenu(it: LibraryItem): RowMenuItem[] {
    return it.canEdit ? [
      { icon: "pencil", label: "Edita la cançó", onClick: () => router.push(songHref(it.song.id, it.song.title, it.bandId)) },
      { icon: "trash", label: "Elimina la cançó", danger: true, onClick: () => setDeleteTarget(it) },
    ] : [];
  }

  async function bulkDelete() {
    setBulkDeleting(true);
    for (const it of deletable) {
      await deleteSongAction(it.bandId, it.song.id);
    }
    setBulkDeleting(false);
    setBulkDeleteConfirm(false);
    clearSelection();
    router.refresh();
  }

  const q = normalize(search.trim());
  const list = items
    .filter((it) => (filter === "" ? true : filter === MINE ? it.bandId === null : it.bandId === filter))
    .filter((it) => !q || normalize(it.song.title).includes(q) || normalize(it.song.artist).includes(q) || normalize(it.bandName).includes(q) || it.song.tags.some((t) => normalize(t).includes(q)))
    .sort((a, b) => a.song.title.localeCompare(b.song.title, "ca"));
  const mineCount = items.filter((it) => it.bandId === null).length;

  const setlistList = setlistItems
    .filter((it) => (filter === "" ? true : filter === MINE ? it.bandId === null : it.bandId === filter))
    .filter((it) => !q || normalize(it.setlist.name).includes(q) || normalize(it.bandName).includes(q))
    .sort((a, b) => a.setlist.name.localeCompare(b.setlist.name, "ca"));
  const mineSetlistCount = setlistItems.filter((it) => it.bandId === null).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="panel-header-row lib-head">
        <div>
          <div className="artist-section-title">{view === "songs" ? "Biblioteca de cançons" : "Setlists"}</div>
          <div className="t-dim" style={{ fontSize: 12.5 }}>
            {view === "songs"
              ? <>{items.length} cançons de {bands.length} {bands.length === 1 ? "grup" : "grups"}{mineCount ? ` · ${mineCount} pròpies` : ""}</>
              : <>{setlistItems.length} setlists de {bands.length} {bands.length === 1 ? "grup" : "grups"}</>}
          </div>
        </div>
        {view === "songs" && (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Link href={paths.practice} className="lib-print-round" aria-label="La meva pràctica" title="La meva pràctica" data-help="biblioteca-practica"><Icon name="metronome" size={16} /></Link>
            <button
              type="button" className="lib-print-round" disabled={list.length === 0 && selectedItems.length === 0} data-help="biblioteca-imprimeix"
              title={selectedItems.length > 0 ? "Imprimeix les cançons sel·leccionades" : "Imprimeix les cançons que es veuen ara a la llista"}
              onClick={() => (selectedItems.length > 0 ? setBulkPrinting(true) : setPrinting(true))}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 6 2 18 2 18 9"></polyline>
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
                <rect x="6" y="14" width="12" height="8"></rect>
              </svg>
            </button>
            <button
              type="button" className="glow-cta" disabled={creating} data-help="biblioteca-canco-nova"
              onClick={() => (creatableBands.length > 0 ? setPickingBand(true) : createSong(null))}
            >{creating ? "Creant…" : "+ Nova cançó"}</button>
          </div>
        )}
        {view === "setlists" && (
          <button
            type="button" className="glow-cta"
            onClick={() => (creatableSetlistBands.length > 0 ? setPickingSetlistBand(true) : createSetlist(null))}
          >+ Nova setlist</button>
        )}
      </div>

      <div className="lib-filters">
        <div className="lib-find">
        <input className="field-input compact-field" aria-label={view === "songs" ? "Cerca una cançó" : "Cerca una setlist"} placeholder={view === "songs" ? "Cerca per títol, artista, grup o etiqueta…" : "Cerca per nom o grup…"} value={search} onChange={(e) => setSearch(e.target.value)} />
        {touch && view === "songs" && items.length > 0 && (
          <button type="button" className={"access-chip" + (picking ? " active" : "")} aria-pressed={picking} onClick={() => { clearSelection(); setPicking(!picking); }}>{picking ? "Fet" : "Selecciona"}</button>
        )}
        </div>
        <div className="access-box-list">
          <button type="button" className={"access-chip" + (filter === MINE ? " active" : "")} onClick={() => setFilter(MINE)}>
            Les meves ({view === "songs" ? mineCount : mineSetlistCount})
          </button>
          <button type="button" className={"access-chip" + (filter === "" ? " active" : "")} onClick={() => setFilter("")}>
            Totes ({view === "songs" ? items.length : setlistItems.length})
          </button>
          {bands.map((b) => (
            <button key={b.id} type="button" className={"access-chip lib-chip" + (filter === b.id ? " active" : "")} onClick={() => setFilter(b.id)}>
              <BandLogo src={b.logo || bandPhotoDataUri({ id: b.id, name: b.name })} alt="" />{b.name} ({(view === "songs" ? items : setlistItems).filter((it) => it.bandId === b.id).length})
            </button>
          ))}
          <button
            type="button" className="access-chip" style={{ marginLeft: "auto" }}
            onClick={() => { if (touch) { clearSelection(); setPicking(false); } setView((v) => (v === "songs" ? "setlists" : "songs")); }}
          >{view === "songs" ? "Setlists" : "Cançons"}</button>
        </div>
      </div>

      {view === "songs" && (list.length === 0 ? (
        <div className="artist-empty">
          {items.length === 0 ? !bands.length ? "Encara no tens cap cançó pròpia. Les dels grups que portes són a la seva pestanya Cançons." : "Encara no hi ha cap cançó: els teus grups no tenen repertori penjat i no en tens cap de pròpia." : filter === MINE && !q ? "Encara no tens cap cançó pròpia. Tria un grup per veure'n les cançons." : "Cap cançó coincideix amb el filtre."}
        </div>
      ) : (
        <div className={"sp-list" + (touch ? " lib-touch" : "") + (choosing ? " choosing" : "")}>
          <div className="sp-row sp-head">
            <span className="sp-idx">
              {selectedItems.length > 0 && (
                <span className="lib-select-count-wrap">
                  <span className="lib-select-count">{selectedItems.length}</span>
                  <button type="button" className="lib-select-clear" title="Desfés la sel·lecció" onClick={clearSelection}>✕</button>
                </span>
              )}
            </span>
            <span></span>
            <span>Títol</span>
            <span className="lib-band-col">Grup</span>
            <span className="sp-actions lib-actions-wide"></span>
          </div>
          {list.map((it, i) => {
            const { song: s, bandId, bandName, bandColor, bandLogo, canEdit } = it;
            const audio = s.files.find((f) => f.mime.startsWith("audio"));
            const scoreCount = s.files.length - (audio ? s.files.filter((f) => f.mime.startsWith("audio")).length : 0);
            const audioCount = s.files.filter((f) => f.mime.startsWith("audio")).length;
            const isSelected = selected.has(s.id);
            return (
              <div
                key={s.id} data-stage={s.id} className={"sp-row clickable" + (isSelected ? " lib-row-selected" : "")}
                onClick={() => (touch && !choosing ? openStage(paths.stageSong(s.id), s.id) : toggle(s.id))}
              >
                <span className="sp-idx">
                  <span className={"lib-select-check" + (isSelected ? " on" : "")}>{isSelected ? "✓" : choosing ? "" : i + 1}</span>
                </span>
                {s.coverUrl || bandLogo ? (
                  <BandLogo className="sp-cover sp-cover-img" cover={s.coverUrl} src={bandLogo} alt="" loading="lazy" />
                ) : (
                  <span className="sp-cover" style={{ background: `linear-gradient(135deg, ${bandColor}, #17141f)` }}>♪</span>
                )}
                <span className="sp-title-wrap">
                  <span className="sp-title-row">
                    {touch
                      ? <button type="button" className="sp-title" aria-pressed={choosing ? isSelected : undefined} title={choosing ? undefined : "Obre al mode escenari"}>{s.title}</button>
                      : <span className="sp-title">{s.title}</span>}
                    {s.tags.map((t) => {
                      const tc = tagColors(t);
                      return tagEditId === s.id ? (
                        <button key={t} type="button" className="badge sm" style={{ background: tc.bg, color: tc.color, border: "none", cursor: "pointer" }}
                          title="Elimina" onClick={(e) => { e.stopPropagation(); commitTags(it, s.tags.filter((x) => x !== t)); }}>
                          {t} ✕
                        </button>
                      ) : (
                        <span key={t} className="badge sm" style={{ background: tc.bg, color: tc.color }}>{t}</span>
                      );
                    })}
                    {canEdit && !choosing && (
                      tagEditId === s.id ? (
                        <span className="sp-tag-suggest-wrap" onClick={(e) => e.stopPropagation()}>
                          <span className="tag-write"><input
                            autoFocus placeholder="Etiqueta…" aria-label="Etiqueta nova" value={tagInput}
                            onChange={(e) => setTagInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") { e.preventDefault(); addTagTo(it); }
                              if (e.key === "Escape") { e.preventDefault(); setTagEditId(null); }
                            }}
                          /></span>
                          {tagInput.trim().length > 0 && suggestionsFor(it).length > 0 && (
                            <div className="sp-tag-suggest-menu">
                              {suggestionsFor(it).map((t) => {
                                const tc = tagColors(t);
                                return (
                                  <button key={t} type="button" className="sp-tag-suggest-item" onClick={() => pickSuggestion(it, t)}>
                                    <span className="sp-tag-suggest-dot" style={{ background: tc.color }} />
                                    {t}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                          <button type="button" className="sp-tag-done-btn" title="Fet" onClick={() => setTagEditId(null)}>✓</button>
                        </span>
                      ) : (
                        <button type="button" className="sp-tag-add-btn" title="Afegeix una etiqueta"
                          onClick={(e) => { e.stopPropagation(); setTagEditId(s.id); setTagInput(""); }}>+</button>
                      )
                    )}
                  </span>
                  <span className="sp-artist">
                    {s.artist || bandName}
                    {scoreCount > 0 && <span className="sp-file-count" title="Partitures"><Icon name="score" size={12} />{scoreCount}</span>}
                    {audioCount > 0 && <span className="sp-file-count" title="Àudios"><WaveformIcon />{audioCount}</span>}
                  </span>
                </span>
                <span className={"lib-band-col" + (s.artist ? "" : " same")}>
                  <span className="lib-band" style={{ background: `${bandColor}26`, color: bandColor }}>{bandName}</span>
                </span>
                {touch ? !choosing && (
                  <span className="lib-more" onClick={(e) => e.stopPropagation()}>{songMenu(it).length > 0 && <RowMenu name={s.title} items={songMenu(it)} />}</span>
                ) : <span className="sp-actions lib-actions-wide" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button" className="sp-play"
                    title={isSelected && selectedItems.length > 1 ? "Obre el mode escenari de la sel·lecció" : "Obre el mode escenari"}
                    onClick={() => (isSelected && selectedItems.length > 1 ? openSelection() : openStage(paths.stageSong(s.id), s.id))}
                  >
                    <Icon name="play" />
                  </button>
                  {canEdit && (
                    <>
                      <button type="button" className="row-edit-btn" title="Edita la cançó" onClick={() => router.push(songHref(s.id, s.title, bandId))}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path></svg>
                      </button>
                      <button
                        type="button" className="row-delete-btn"
                        title={isSelected && selectedItems.length > 1 ? "Elimina les cançons sel·leccionades" : "Elimina la cançó"}
                        onClick={() => (isSelected && selectedItems.length > 1 ? setBulkDeleteConfirm(true) : setDeleteTarget(it))}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                      </button>
                    </>
                  )}
                </span>}
              </div>
            );
          })}
        </div>
      ))}

      {view === "setlists" && (setlistList.length === 0 ? (
        <div className="artist-empty">
          {setlistItems.length === 0 ? "Els teus grups encara no tenen cap setlist." : "Cap setlist coincideix amb el filtre."}
        </div>
      ) : (
        <div className={"sp-list" + (touch ? " lib-touch" : "")}>
          <div className="sp-row sp-head">
            <span className="sp-idx"></span>
            <span></span>
            <span>Nom</span>
            <span className="lib-band-col">Grup</span>
            <span className="sp-actions lib-actions-wide"></span>
          </div>
          {setlistList.map((it, i) => {
            const { setlist: sl, bandName, bandColor, bandLogo, canEdit } = it;
            const songTitles = sl.songs.filter((s) => s.title.trim());
            const expanded = expandedSetlistId === sl.id;
            return (
              <Fragment key={sl.id}>
                <div data-stage={sl.id} className="sp-row clickable" onClick={() => openStage(paths.stage(sl.id), sl.id)}>
                  <span className="sp-idx"><span className="sp-num">{i + 1}</span></span>
                  {sl.coverUrl || bandLogo ? (
                    <BandLogo className="sp-cover sp-cover-img" cover={sl.coverUrl} src={bandLogo} alt="" loading="lazy" />
                  ) : (
                    <span className="sp-cover" style={{ background: `linear-gradient(135deg, ${bandColor}, #17141f)` }}>♪</span>
                  )}
                  <span className="sp-title-wrap">
                    <span className="sp-title-row">
                      {touch ? <button type="button" className="sp-title" title="Obre al mode escenari">{sl.name}</button> : <span className="sp-title">{sl.name}</span>}
                      <button
                        type="button" className={"lib-expand-btn" + (expanded ? " open" : "")}
                        title={expanded ? "Amaga les cançons" : "Mostra les cançons"} aria-label={`${expanded ? "Amaga" : "Mostra"} les cançons de ${sl.name}`} aria-expanded={expanded}
                        onClick={(e) => { e.stopPropagation(); setExpandedSetlistId(expanded ? null : sl.id); }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                      </button>
                    </span>
                    <span className="sp-artist">{songTitles.length} {songTitles.length === 1 ? "cançó" : "cançons"}</span>
                  </span>
                  <span className="lib-band-col">
                    <span className="lib-band" style={{ background: `${bandColor}26`, color: bandColor }}>{bandName}</span>
                  </span>
                  {touch ? (
                    <span className="lib-more" onClick={(e) => e.stopPropagation()}>{setlistMenu(it).length > 0 && <RowMenu name={sl.name} items={setlistMenu(it)} />}</span>
                  ) : <span className="sp-actions lib-actions-wide" onClick={(e) => e.stopPropagation()}>
                    {canEdit && (
                      <>
                        <button type="button" className="row-edit-btn" title="Edita la setlist" onClick={() => editSetlist(it)}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path></svg>
                        </button>
                        <button type="button" className="row-delete-btn" title="Elimina la setlist" onClick={() => setDeleteSetlistTarget(it)}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                        </button>
                      </>
                    )}
                  </span>}
                </div>
                {expanded && (
                  <div className="lib-setlist-songs">
                    {songTitles.length === 0 ? (
                      <div className="t-dim" style={{ fontSize: 12.5 }}>Aquesta setlist encara no té cap cançó.</div>
                    ) : (
                      songTitles.map((s, si) => (
                        <div key={si} className="lib-setlist-song-row"><span className="t-dim">{si + 1}.</span> {s.title}</div>
                      ))
                    )}
                  </div>
                )}
              </Fragment>
            );
          })}
        </div>
      ))}

      {choosing && view === "songs" && (
        <div className="lib-bar" role="toolbar" aria-label="Cançons triades">
          <b role="status">{selectedItems.length === 0 ? "Toca les cançons" : selectedItems.length === 1 ? "1 triada" : `${selectedItems.length} triades`}</b>
          <button type="button" disabled={!selectedItems.length} onClick={openSelection}><Icon name="play" size={20} />Escenari</button>
          <button type="button" disabled={!selectedItems.length} onClick={() => setBulkPrinting(true)}><Icon name="printer" size={20} />Imprimeix</button>
          <button type="button" className="danger" disabled={!deletable.length} onClick={() => setBulkDeleteConfirm(true)}><Icon name="trash" size={20} />Elimina</button>
        </div>
      )}

      {pickingBand && (
        <div className="modal-overlay" onClick={() => setPickingBand(false)}>
          <div className="modal narrow" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div className="modal-title">Per quin grup vols crear la nova cançó?</div>
              <button className="cf-head-close" title="Tancar" aria-label="Tancar" onClick={() => setPickingBand(false)}>✕</button>
            </div>
            <div className="access-box-list" style={{ flexDirection: "column", alignItems: "stretch" }}>
              {creatableBands.map((b) => (
                <button
                  key={b.id} type="button" className="access-chip lib-chip" style={{ justifyContent: "flex-start" }}
                  disabled={creating} onClick={() => createSong(b.id)}
                >
                  <BandLogo src={b.logo || bandPhotoDataUri({ id: b.id, name: b.name })} alt="" />{b.name}
                </button>
              ))}
              <button type="button" className="access-chip" style={{ justifyContent: "flex-start" }} disabled={creating} onClick={() => createSong(null)}>
                <Icon name="music" /> Cançó pròpia
              </button>
            </div>
          </div>
        </div>
      )}

      {pickingSetlistBand && (
        <div className="modal-overlay" onClick={() => setPickingSetlistBand(false)}>
          <div className="modal narrow" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div className="modal-title">Per quin grup vols crear la nova setlist?</div>
              <button className="cf-head-close" title="Tancar" aria-label="Tancar" onClick={() => setPickingSetlistBand(false)}>✕</button>
            </div>
            <div className="access-box-list" style={{ flexDirection: "column", alignItems: "stretch" }}>
              {creatableSetlistBands.map((b) => (
                <button
                  key={b.id} type="button" className="access-chip lib-chip" style={{ justifyContent: "flex-start" }}
                  onClick={() => createSetlist(b.id)}
                >
                  <BandLogo src={b.logo || bandPhotoDataUri({ id: b.id, name: b.name })} alt="" />{b.name}
                </button>
              ))}
              <button type="button" className="access-chip" style={{ justifyContent: "flex-start" }} onClick={() => createSetlist(null)}>
                <Icon name="music" /> Setlist pròpia
              </button>
            </div>
          </div>
        </div>
      )}

      {editingSetlist && (
        <SetlistEditor
          band={editingSetlist.band}
          setlist={editingSetlist.setlist}
          librarySongs={editingSetlist.band ? items.filter((it) => it.bandId === editingSetlist.band!.id).map((it) => it.song) : items.filter((it) => it.bandId === null).map((it) => it.song)}
          onClose={() => { setEditingSetlist(null); router.refresh(); }}
        />
      )}

      {deleteSetlistTarget && (
        <ConfirmDialog
          title="Eliminar la setlist?"
          message={<>Segur que vols eliminar la setlist <strong>{deleteSetlistTarget.setlist.name}</strong>?</>}
          confirmLabel="Eliminar la setlist" busy={deletingSetlist}
          onCancel={() => setDeleteSetlistTarget(null)}
          onConfirm={async () => {
            setDeletingSetlist(true);
            await deleteSetlistAction(deleteSetlistTarget.bandId, deleteSetlistTarget.setlist.id);
            setDeletingSetlist(false);
            setDeleteSetlistTarget(null);
            router.refresh();
          }}
        />
      )}

      {printing && (
        <PrintScoresModal
          title="Biblioteca de cançons"
          songs={list.map((it) => ({ title: it.song.title, songId: it.song.id }))}
          librarySongs={list.map((it) => it.song)}
          onClose={() => setPrinting(false)}
        />
      )}

      {bulkPrinting && (
        <PrintScoresModal
          title="Cançons sel·leccionades"
          songs={selectedItems.map((it) => ({ title: it.song.title, songId: it.song.id }))}
          librarySongs={selectedItems.map((it) => it.song)}
          onClose={() => setBulkPrinting(false)}
        />
      )}

      {bulkDeleteConfirm && (
        <ConfirmDialog
          title={deletable.length === 1 ? "Eliminar la cançó?" : "Eliminar les cançons?"}
          message={deletable.length < selectedItems.length
            ? <>De les {selectedItems.length} triades, en pots eliminar <strong>{deletable.length}</strong>. La resta es queden.</>
            : <>{deletable.length === 1 ? <strong>{deletable[0].song.title}</strong> : <>S&apos;eliminaran <strong>{deletable.length}</strong> cançons amb les seves partitures.</>}</>}
          confirmLabel={deletable.length === 1 ? "Eliminar la cançó" : "Eliminar les cançons"} busy={bulkDeleting}
          onCancel={() => setBulkDeleteConfirm(false)}
          onConfirm={bulkDelete}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Eliminar la cançó?"
          message={<>Segur que vols eliminar la cançó <strong>{deleteTarget.song.title}</strong>?</>}
          confirmLabel="Eliminar la cançó" busy={deleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            setDeleting(true);
            await deleteSongAction(deleteTarget.bandId, deleteTarget.song.id);
            setDeleting(false);
            setDeleteTarget(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
