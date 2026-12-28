"use client";

// Els taulers dels controls del visor: un per icona, petits, i la partitura es continua veient.

import { useEffect, useState, type ReactNode } from "react";
import Icon, { type IconName } from "@/components/Icon";
import { SCROLL_SPEEDS } from "@/components/ScoreViewer";
import { ALL_VOICES } from "@/lib/song-instruments";
import type { PerformScore, PerformTrack } from "@/lib/perform-song";
import { instrumentBaseName, instrumentIconFor } from "@/lib/tags";
import type { StageAudio } from "./useStageAudio";

export function VoiceIcon({ name, size }: { name: string; size: number }) {
  if (name === ALL_VOICES) return <span className="stg-ins" style={{ width: size, height: size }}><Icon name="sheet-note" size={Math.round(size * 0.82)} /></span>;
  return <img className="stg-ins" src={instrumentIconFor(instrumentBaseName(name))} alt="" width={size} height={size} draggable={false} />;
}

export const clock = (secs: number) => `${Math.floor(Math.max(0, secs) / 60)}:${String(Math.floor(Math.max(0, secs) % 60)).padStart(2, "0")}`;

function Stepper({ value, unit, less, more, onStep, min = false, max = false }: { value: ReactNode; unit?: string; less: string; more: string; onStep: (by: 1 | -1) => void; min?: boolean; max?: boolean }) {
  return (
    <div className="stg-step">
      <button type="button" aria-label={less} title={less} disabled={min} onClick={() => onStep(-1)}><Icon name="minus" size={18} /></button>
      <output><b>{value}</b>{unit && <small>{unit}</small>}</output>
      <button type="button" aria-label={more} title={more} disabled={max} onClick={() => onStep(1)}><Icon name="plus" size={18} /></button>
    </div>
  );
}
const Row = ({ icon, name, children }: { icon?: IconName; name: string; children: ReactNode }) => <div className="stg-row">{icon ? <Icon name={icon} size={19} /> : <i />}<span>{name}</span>{children}</div>;
const Undo = ({ label, off, onClick }: { label: string; off: boolean; onClick: () => void }) => <button type="button" className="stg-undo" aria-label={label} title={label} disabled={off} onClick={onClick}><Icon name="undo" size={17} /></button>;

export function VoicePanel({ scores, current, mine, onPick }: { scores: PerformScore[]; current: number; mine: (instrument: string) => string; onPick: (i: number) => void }) {
  return (
    <>
      <h2>Quina veu vols veure?</h2>
      <div className="stg-voices">
        {scores.map((sc, i) => {
          const twin = scores.some((x) => x !== sc && x.instrument === sc.instrument), note = twin ? sc.name : mine(sc.instrument);
          return (
            <button key={sc.id} type="button" aria-pressed={i === current} onClick={() => onPick(i)}>
              <VoiceIcon name={sc.instrument} size={36} />
              <span>{sc.instrument}{note && <small>{note}</small>}</span>
              {i === current && <Icon name="check" />}
            </button>
          );
        })}
      </div>
    </>
  );
}

export function ScrollPanel({ on, speed, onToggle, onSpeed }: { on: boolean; speed: number; onToggle: () => void; onSpeed: (by: 1 | -1) => void }) {
  return (
    <>
      <h2>Scroll</h2>
      <div className="stg-line">
        <button type="button" className={"stg-btn" + (on ? "" : " main")} onClick={onToggle}><Icon name={on ? "pause" : "play"} size={17} />{on ? "Atura" : "Comença"}</button>
        <Stepper value={speed + 1} unit={`de ${SCROLL_SPEEDS.length}`} less="Més lent" more="Més ràpid" min={speed === 0} max={speed === SCROLL_SPEEDS.length - 1} onStep={onSpeed} />
      </div>
    </>
  );
}

export function MetronomePanel({ title, bpm, on, beat, songKey, onToggle, onKey }: { title: string; bpm: number; on: boolean; beat: number; songKey: string; onToggle: () => void; onKey: () => void }) {
  return (
    <>
      <h2>{title}</h2>
      <div className="stg-line">
        {bpm > 0 && (
          <>
            <button type="button" className={"stg-btn" + (on ? "" : " main")} aria-pressed={on} aria-label={`${on ? "Atura" : "Engega"} el metrònom, ${bpm} bpm`} onClick={onToggle}><Icon name={on ? "pause" : "play"} size={17} />{bpm} bpm</button>
            <span className="stg-beats" aria-hidden="true">{[0, 1, 2, 3].map((i) => <i key={i} className={i === beat ? "on" : ""} />)}</span>
          </>
        )}
        {songKey && <button type="button" className="stg-btn" title="Toca el to inicial" onClick={onKey}><Icon name="tuning-fork" size={18} />Sona {songKey}</button>}
      </div>
    </>
  );
}

export function AudioPanel({ tracks, tempo, audio, open, onOpen }: { tracks: PerformTrack[]; tempo: number; audio: StageAudio; open: boolean; onOpen: (open: boolean) => void }) {
  const { state, playing, rate, semis, cents, duration, time, volume } = audio, alone = tracks.some((t) => audio.mixOf(t).solo);
  const says = state === "loading" ? `Baixant ${Math.min(audio.done + 1, tracks.length)} de ${tracks.length}` : state === "ready" ? clock(duration) : state === "error" ? "No s'han pogut baixar" : "Es baixa en tocar el play";
  return (
    <div className={"stg-mix" + (open ? " open" : "")}>
      <div className="stg-knobs">
        <h2>Àudio</h2>
        <div className="stg-player">
          <button type="button" className="stg-play" aria-label={state === "loading" ? "Baixant" : playing ? "Pausa" : "Reprodueix"} aria-busy={state === "loading"} onClick={audio.toggle}>
            {state === "loading" ? <span className="stg-spin" /> : <Icon name={playing ? "pause" : "play"} size={22} />}
          </button>
          <div>
            <input type="range" min={0} max={duration || 1} step={0.1} value={Math.min(time, duration || 1)} disabled={state !== "ready"} aria-label="Moment de la cançó" aria-valuetext={clock(time)} onChange={(e) => audio.seek(Number(e.target.value))} />
            <p><span>{clock(time)}</span><span role="status">{says}</span></p>
          </div>
        </div>
        <Row icon="volume" name="Volum"><input type="range" min={0} max={1} step={0.01} value={volume} aria-label="Volum general" onChange={(e) => audio.setVolume(Number(e.target.value))} /><output>{Math.round(volume * 100)}%</output></Row>
        <Row icon="metronome" name="Tempo">
          <Stepper value={tempo ? Math.round(tempo * rate) : `${Math.round(rate * 100)}%`} unit={tempo ? "bpm" : undefined} less="Més lent" more="Més ràpid" min={rate <= 0.5} max={rate >= 1.5} onStep={(by) => audio.setRate(rate + by / (tempo || 100))} />
          <Undo label="Tempo original" off={rate === 1} onClick={() => audio.setRate(1)} />
        </Row>
        <Row icon="tuning-fork" name="To">
          <Stepper value={semis > 0 ? `+${semis}` : semis} unit="semitons" less="Més greu" more="Més agut" min={semis <= -12} max={semis >= 12} onStep={(by) => audio.setSemis(semis + by)} />
          <Undo label="To original" off={!semis && !cents} onClick={() => { audio.setSemis(0); audio.setCents(0); }} />
        </Row>
        <Row name="Ajust fi"><input type="range" min={-50} max={50} step={1} value={cents} aria-label="Ajust fi, en centèssimes de semitò" onChange={(e) => audio.setCents(Number(e.target.value))} /><output>{cents > 0 ? `+${cents}` : cents}</output></Row>
      </div>
      <div className="stg-chans">
        <button type="button" className="stg-item stg-more" aria-expanded={open} title={open ? "Plega els canals" : "Desplega els canals"} onClick={() => onOpen(!open)}><Icon name="sliders" size={19} /><span>Canals</span><small>{tracks.length}</small><Icon name="next" size={18} /></button>
        {open && (
          <div className="stg-tracks">
            {tracks.map((t) => {
              const m = audio.mixOf(t), quiet = m.muted || (alone && !m.solo);
              return (
                <div key={t.id} className={quiet ? "quiet" : ""}>
                  <input className="stg-field" aria-label="Nom del canal" value={m.name} onChange={(e) => audio.setMix(t, { name: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
                  <button type="button" className="mute" aria-pressed={m.muted} aria-label={`Silencia ${m.name}`} title="Silencia" onClick={() => audio.setMix(t, { muted: !m.muted })}>M</button>
                  <button type="button" aria-pressed={m.solo} aria-label={`Només ${m.name}`} title="Només aquest" onClick={() => audio.setMix(t, { solo: !m.solo })}>S</button>
                  <input type="range" min={0} max={1} step={0.01} value={m.volume} aria-label={`Volum de ${m.name}`} onChange={(e) => audio.setMix(t, { volume: Number(e.target.value) })} />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function LookPanel({ dark, onDark, size, sizes, onSize, semitones, songKey, onTranspose, lyrics }: {
  dark: boolean; onDark: (dark: boolean) => void;
  lyrics: boolean; size: number; sizes: readonly [number, number]; onSize: (n: number) => void;
  semitones: number; songKey: string; onTranspose: (by: 1 | -1) => void;
}) {
  const [can, setCan] = useState(false), [full, setFull] = useState(false); // a l'iPhone no n'hi ha
  useEffect(() => {
    const look = () => { setCan(document.fullscreenEnabled); setFull(!!document.fullscreenElement); };
    look();
    document.addEventListener("fullscreenchange", look);
    return () => document.removeEventListener("fullscreenchange", look);
  }, []);
  return (
    <>
      <h2>Aspecte</h2>
      <div className="stg-seg" role="group" aria-label="Color del paper">
        <button type="button" aria-pressed={!dark} onClick={() => onDark(false)}><Icon name="sun" size={18} />Clar</button>
        <button type="button" aria-pressed={dark} onClick={() => onDark(true)}><Icon name="moon" size={18} />Fosc</button>
      </div>
      {lyrics && (
        <>
          <Row icon="letter-size" name="Lletra"><Stepper value={size} less="Més petita" more="Més gran" min={size <= sizes[0]} max={size >= sizes[1]} onStep={(by) => onSize(Math.max(sizes[0], Math.min(sizes[1], size + by * 2)))} /></Row>
          <Row icon="music" name="Transport"><Stepper value={semitones > 0 ? `+${semitones}` : semitones} unit={songKey || undefined} less="Mig to avall" more="Mig to amunt" min={semitones <= -11} max={semitones >= 11} onStep={onTranspose} /></Row>
        </>
      )}
      {can && (
        <button type="button" className="stg-item" onClick={() => { (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => { /* dins d'un marc no es pot */ }); }}>
          <Icon name="fullscreen" size={19} /><span>{full ? "Surt de pantalla completa" : "Pantalla completa"}</span>
        </button>
      )}
    </>
  );
}
