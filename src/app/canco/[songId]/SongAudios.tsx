"use client";

import { useEffect, useRef, useState } from "react";
import { getBandAudioUsageAction } from "@/app/(app)/grup/songs-actions";
import Icon from "@/components/Icon";
import { clock } from "@/components/stage/StagePanels";
import type { SongFile } from "@/lib/songs";

export type Progress = { at: number; of: number; percent: number };

// Les pistes de la cançó. En sona una cada cop.
export default function SongAudios({ tracks, ownerOf, progress, bandId, onUpload, onDelete, onSpace }: {
  tracks: SongFile[]; ownerOf: (f: SongFile) => string; // l'instrument, si és la gravació d'un
  progress: Progress | null; bandId: string; onUpload: () => void; onDelete: (f: SongFile) => void; onSpace: () => void;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [lengths, setLengths] = useState<Record<string, number>>({});
  const [on, setOn] = useState(""), [playing, setPlaying] = useState(false), [at, setAt] = useState(0);
  const [space, setSpace] = useState<{ used: number; max: number } | null>(null);
  useEffect(() => {
    if (!bandId) return;
    let here = true;
    getBandAudioUsageAction(bandId).then((u) => { if (here) setSpace({ used: u.totalTracks, max: u.maxTracks }); }).catch(() => { /* sense la barra, i prou */ });
    return () => { here = false; };
  }, [bandId, tracks.length]);

  function play(f: SongFile) {
    const a = audio.current;
    if (!a) return;
    if (on === f.id) { if (a.paused) a.play().catch(() => setPlaying(false)); else a.pause(); return; }
    setOn(f.id); setAt(0);
    a.src = `/api/file/${f.id}`;
    a.play().catch(() => setPlaying(false));
  }

  return (
    <>
      <audio ref={audio} hidden onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setAt(0); }} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} />
      <ul className="cs-list">
        {tracks.map((f) => {
          const live = on === f.id, sounds = live && playing, length = lengths[f.id] || 0, owner = ownerOf(f);
          return (
            <li key={f.id} className="cs-track">
              <button type="button" className="me-round soft" aria-label={`${sounds ? "Atura" : "Escolta"} ${f.name}`} title={sounds ? "Atura" : "Escolta"} onClick={() => play(f)}><Icon name={sounds ? "pause" : "play"} size={17} /></button>
              <b>{f.name}{owner && <small>{owner}</small>}</b>
              <span>{live && at ? `${clock(at)} / ` : ""}{length ? clock(length) : ""}</span>
              <button type="button" className="me-round" aria-label={`Elimina ${f.name}`} title="Elimina" onClick={() => { if (sounds) audio.current?.pause(); onDelete(f); }}><Icon name="trash" size={18} /></button>
              {live && length > 0 && <input type="range" min={0} max={length} step={0.1} value={Math.min(at, length)} aria-label={`Punt de ${f.name}`} onChange={(e) => { const t = Number(e.target.value); setAt(t); if (audio.current) audio.current.currentTime = t; }} />}
              <audio hidden preload="metadata" src={`/api/file/${f.id}`} onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (isFinite(d)) setLengths((p) => ({ ...p, [f.id]: d })); }} />
            </li>
          );
        })}
        {!tracks.length && <li className="me-empty"><Icon name="headphones" size={28} />Encara no hi ha cap pista</li>}
      </ul>
      {progress ? (
        <div className="cs-up" role="status"><b>Pujant {progress.at} de {progress.of}</b><i><s style={{ width: `${progress.percent}%` }} /></i><span>{progress.percent}%</span></div>
      ) : <button type="button" className="me-btn soft wide" onClick={onUpload}><Icon name="plus" size={18} />Pistes en MP3</button>}
      {bandId && (
        <button type="button" className="cs-space" onClick={onSpace}>
          <Icon name="sliders" size={20} /><span><b>Espai del grup</b><i><s style={{ width: `${space ? Math.min(100, (space.used / space.max) * 100) : 0}%` }} /></i></span>
          <small>{space ? `${space.used} de ${space.max} pistes` : ""}</small><Icon name="next" size={17} />
        </button>
      )}
    </>
  );
}
