"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/Icon";
import { GripIcon } from "@/components/ParamList";
import { moved, useReorder } from "@/components/useReorder";
import type { Song as LibrarySong } from "@/lib/songs";
import { instrumentBaseName, instrumentIconFor, normalizeInstrumentAcrossGroup, sortInstrumentInstances, tagColors } from "@/lib/tags";

type Candidate = { songId: string; title: string; tags: string[]; instruments: string[] };
type PaperSize = "A4" | "A5" | "A6";
const PAPER_OPTIONS: { size: PaperSize; per: string; cols: number; rows: number }[] = [
  { size: "A4", per: "1 pàgina per full", cols: 1, rows: 1 },
  { size: "A5", per: "2 pàgines per full", cols: 1, rows: 2 },
  { size: "A6", per: "4 pàgines per full", cols: 2, rows: 2 },
];

// Mini full (sempre vertical, com el paper a la impressora) amb els mateixos
// traços de tall curts que farà servir de veritat el PDF: només a la vora
// (dalt/baix els verticals, esquerra/dreta els horitzontals, perquè no es
// trepitgin mai) i, quan hi ha els dos alhora (A6), una creueta petita
// exactament on es creuen.
function PaperSizeIcon({ cols, rows }: { cols: number; rows: number }) {
  const w = 24, h = 34;
  const cellW = w / cols, cellH = h / rows;
  const mark = 4;
  return (
    <svg width={w * 1.5} height={h * 1.5} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect x="0.75" y="0.75" width={w - 1.5} height={h - 1.5} rx="1.5" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.6" />
      {Array.from({ length: cols - 1 }, (_, i) => (i + 1) * cellW).map((x) => (
        <g key={"v" + x} stroke="currentColor" strokeWidth="1" opacity="0.9">
          <line x1={x} y1="0.75" x2={x} y2={mark} />
          <line x1={x} y1={h - mark} x2={x} y2={h - 0.75} />
        </g>
      ))}
      {Array.from({ length: rows - 1 }, (_, i) => (i + 1) * cellH).map((y) => (
        <g key={"h" + y} stroke="currentColor" strokeWidth="1" opacity="0.9">
          <line x1="0.75" y1={y} x2={mark} y2={y} />
          <line x1={w - mark} y1={y} x2={w - 0.75} y2={y} />
        </g>
      ))}
      {cols > 1 && rows > 1 && Array.from({ length: cols - 1 }, (_, i) => (i + 1) * cellW).flatMap((x) =>
        Array.from({ length: rows - 1 }, (_, j) => (j + 1) * cellH).map((y) => (
          <g key={"x" + x + "-" + y} stroke="currentColor" strokeWidth="1" opacity="0.9">
            <line x1={x - 1.5} y1={y} x2={x + 1.5} y2={y} />
            <line x1={x} y1={y - 1.5} x2={x} y2={y + 1.5} />
          </g>
        ))
      )}
    </svg>
  );
}

// Finestra "Imprimeix partitures": tria quines cançons (de les que en tenen al
// repertori) i quins instruments/veus, i baixa un sol PDF amb totes les
// partitures triades fusionades — generat a /api/print-scores (pdf-lib, no
// window.print()) perquè pot combinar PDFs i imatges de cançons diferents
// en un sol fitxer. Reutilitzat tant per una setlist (bandId fix, un sol
// grup) com per la biblioteca d'un músic (sense bandId, cançons de grups
// diferents — el servidor en comprova l'accés una per una).
export default function PrintScoresModal({ bandId, title, songs, librarySongs, onClose }: {
  bandId?: string;
  title: string;
  songs: { title: string; songId?: string }[];
  librarySongs: LibrarySong[];
  onClose: () => void;
}) {
  const byId = new Map(librarySongs.map((s) => [s.id, s]));
  const byTitle = new Map(librarySongs.map((s) => [s.title.toLowerCase(), s]));

  // Cançons que tenen partitures al repertori (mateixa resolució songId ->
  // títol que el mode escenari), en el mateix ordre que s'han donat — les
  // que no en tenen no surten a la llista (no hi ha res a imprimir d'elles).
  type ScoreFile = LibrarySong["files"][number];
  const matchedSongs: { song: LibrarySong; scoreFiles: ScoreFile[] }[] = [];
  const seen = new Set<string>();
  songs.filter((s) => s.title.trim()).forEach((s) => {
    const match = (s.songId && byId.get(s.songId)) || byTitle.get(s.title.toLowerCase());
    if (!match || seen.has(match.id)) return;
    const scoreFiles = match.files.filter((f) => !f.mime.startsWith("audio"));
    if (!scoreFiles.length) return;
    seen.add(match.id);
    matchedSongs.push({ song: match, scoreFiles });
  });

  // Un instrument sense número ("Gralla dolça", en una cançó que només en
  // porta un) compta com la primera instància si en alguna altra cançó de
  // la selecció aquest mateix instrument sí que ve numerat — si no, és
  // l'únic nom possible i es queda tal qual.
  const allScoreFiles = matchedSongs.flatMap((m) => m.scoreFiles);
  const effectiveInstrument = normalizeInstrumentAcrossGroup(allScoreFiles, (f) => f.instrument || "Totes les veus");

  const candidates: Candidate[] = matchedSongs.map(({ song, scoreFiles }) => ({
    songId: song.id, title: song.title, tags: song.tags,
    instruments: scoreFiles.map((f) => effectiveInstrument.get(f) || "Totes les veus"),
  }));

  const instrumentOptions = sortInstrumentInstances(
    Array.from(new Set(candidates.flatMap((c) => c.instruments))),
    (n) => n
  );

  const [selectedSongs, setSelectedSongs] = useState<Set<string>>(new Set(candidates.map((c) => c.songId)));
  const [selectedInstruments, setSelectedInstruments] = useState<Set<string>>(new Set(instrumentOptions));
  // Ordre d'impressió: comença igual que la setlist, però es pot arrossegar
  // per canviar-lo sense tocar l'ordre real de la setlist.
  const [order, setOrder] = useState<string[]>(() => candidates.map((c) => c.songId));
  const [paperSize, setPaperSize] = useState<PaperSize>("A4");
  const formRef = useRef<HTMLFormElement>(null);

  function toggleSong(id: string) {
    setSelectedSongs((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }
  function toggleInstrument(name: string) {
    setSelectedInstruments((prev) => { const next = new Set(prev); if (next.has(name)) next.delete(name); else next.add(name); return next; });
  }
  const drag = useReorder<HTMLOListElement>(".pr-song", (from, to) => setOrder((prev) => moved(prev, from, to)));
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close.current(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const byCandidateId = new Map(candidates.map((c) => [c.songId, c]));
  const orderedCandidates = order.map((id) => byCandidateId.get(id)).filter((c): c is Candidate => !!c);

  // Quantes partitures acabaran al PDF amb la selecció actual.
  const matchCount = orderedCandidates
    .filter((c) => selectedSongs.has(c.songId))
    .reduce((acc, c) => acc + c.instruments.filter((i) => selectedInstruments.has(i)).length, 0);

  const songIdsInOrder = orderedCandidates.filter((c) => selectedSongs.has(c.songId)).map((c) => c.songId);

  const scores = `${matchCount} ${matchCount === 1 ? "partitura" : "partitures"}`;

  return createPortal(
    <div className="modal-overlay me-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="me pr" role="dialog" aria-modal="true" aria-label={`Imprimeix partitures: ${title}`}>
        <header className="me-top">
          <span className="pr-mark"><Icon name="printer" size={21} /></span>
          <div className="me-title"><h1>Imprimeix partitures</h1><p>{title}</p></div>
          <button type="button" className="me-round" aria-label="Tanca" title="Tanca" onClick={onClose}><Icon name="x" size={21} /></button>
        </header>
        {candidates.length === 0 ? (
          <p className="me-empty"><Icon name="score" size={30} />Cap d&apos;aquestes cançons té partitures penjades</p>
        ) : (
          <>
            <div className="pr-body">
              <div className="pr-how">
                <section>
                  <h2>Instruments / veus</h2>
                  <div className="pr-voices">
                    {instrumentOptions.map((name) => (
                      <button key={name} type="button" aria-pressed={selectedInstruments.has(name)} onClick={() => toggleInstrument(name)}>
                        <img src={instrumentIconFor(instrumentBaseName(name))} alt="" /><span>{name}</span>
                      </button>
                    ))}
                  </div>
                </section>
                <section>
                  <h2>Mida del paper</h2>
                  <div className="pr-papers">
                    {PAPER_OPTIONS.map((opt) => (
                      <button key={opt.size} type="button" aria-pressed={paperSize === opt.size} onClick={() => setPaperSize(opt.size)}>
                        <PaperSizeIcon cols={opt.cols} rows={opt.rows} /><span><b>{opt.size}</b><small>{opt.per}</small></span>
                      </button>
                    ))}
                  </div>
                </section>
              </div>
              <section className="pr-what">
                <h2>Cançons</h2>
                <ol ref={drag.list} className={"sle-rows" + (drag.dragging ? " dragging" : "")}>
                  {drag.slot && <li className="sle-slot" style={drag.slot} aria-hidden="true" />}
                  {orderedCandidates.map((c, i) => {
                    const on = selectedSongs.has(c.songId);
                    // Només compta les veus triades a "Instruments / veus" —
                    // desseleccionar-ne una actualitza el número a l'acte.
                    const n = c.instruments.filter((inst) => selectedInstruments.has(inst)).length;
                    return (
                      <li key={c.songId} className={"sle-row pr-song" + (on ? "" : " off") + (drag.lifted(i) ? " lifted" : "")} style={drag.style(i)}>
                        <button type="button" className="sle-grip" {...drag.grip(i, c.title)}><GripIcon /></button>
                        <button type="button" className="sle-song" aria-pressed={on} onClick={() => toggleSong(c.songId)}>
                          <span className="sle-n">{i + 1}</span>
                          <span className="sle-t">
                            <b>{c.title}</b>
                            <small>{c.tags.map((t) => { const tc = tagColors(t); return <span key={t} className="me-tag" style={{ background: tc.bg, color: tc.color }}>{t}</span>; })}</small>
                          </span>
                          {n > 0 && <span className="pr-n" title={n === 1 ? "1 partitura" : `${n} partitures`}><Icon name="score" size={15} />{n}</span>}
                          <i className="pr-check">{on && <Icon name="check" size={16} />}</i>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            </div>
            <form ref={formRef} method="POST" action="/api/print-scores" target="_blank" style={{ display: "none" }}>
              {bandId && <input type="hidden" name="bandId" value={bandId} />}
              <input type="hidden" name="name" value={title} />
              <input type="hidden" name="songIds" value={JSON.stringify(songIdsInOrder)} />
              <input type="hidden" name="instruments" value={JSON.stringify(Array.from(selectedInstruments))} />
              <input type="hidden" name="paperSize" value={paperSize} />
            </form>
            <footer className="pr-foot">
              <button type="button" className="me-btn quiet" onClick={onClose}>Cancel·la</button>
              <button type="button" className="me-btn main" disabled={matchCount === 0} onClick={() => { formRef.current?.submit(); onClose(); }}>
                <Icon name="printer" size={19} />{matchCount ? `Imprimeix ${scores}` : "Imprimeix"}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
