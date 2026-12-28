"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { keyPitch } from "@/lib/chords";
import type { PerformTrack } from "@/lib/perform-song";
// @ts-expect-error soundtouchjs no porta tipus TS
import { PitchShifter } from "soundtouchjs";

// Interfície mínima del PitchShifter de soundtouchjs (nou amb context+buffer): estira el
// temps (tempo) i canvia el to (pitchSemitones) per separat, sobre un àudio ja descodificat.
type Shifter = {
  tempo: number;
  pitchSemitones: number;
  percentagePlayed: number;
  connect: (node: AudioNode) => void;
  disconnect: () => void;
  on: (event: "play", cb: (d: { timePlayed: number; percentagePlayed: number }) => void) => void;
};

export type TrackMix = { name: string; volume: number; muted: boolean; solo: boolean };
export type AudioState = "idle" | "loading" | "ready" | "error";
export type StageAudio = ReturnType<typeof useStageAudio>;

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const freshMix = (name: string): TrackMix => ({ name, volume: 1, muted: false, solo: false });

// Tot el que sona al mode escenari: les pistes de la cançó, el metrònom i el to.
//
// Les pistes són gravacions de la mateixa cançó i han de sonar SEMPRE alhora: es baixen i es
// descodifiquen senceres, i comparteixen el rellotge de Web Audio (un <audio> per pista
// arrencaria cadascun pel seu compte). Amb el tempo i el to originals, totes comencen amb el
// mateix .start(when); si se'n toca algun, un PitchShifter per pista. No es baixa res fins
// que es toca el play.
export function useStageAudio(tracks: PerformTrack[], songAt: number) {
  const [state, setState] = useState<AudioState>("idle");
  const [done, setDone] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [rate, setRate] = useState(1);
  // El to: semitons sencers i un ajust fi en centèssimes de semitò.
  const [semis, setSemis] = useState(0);
  const [cents, setCents] = useState(0);
  const [mixes, setMixes] = useState<Record<string, TrackMix>>({});

  const context = useRef<AudioContext | null>(null), master = useRef<GainNode | null>(null);
  const gains = useRef<Record<string, GainNode>>({}), buffers = useRef<Record<string, AudioBuffer>>({});
  const sources = useRef<AudioBufferSourceNode[]>([]), shifters = useRef<Shifter[]>([]);
  const engine = useRef<"buffer" | "shift">("buffer"), startedAt = useRef(0), offset = useRef(0), shiftAt = useRef(0);
  const live = useRef({ tracks, mixes, rate, pitch: 0, volume, duration: 0, playing: false, song: songAt });
  Object.assign(live.current, { tracks, mixes, volume, song: songAt });

  const ctx = useCallback((): AudioContext => {
    const cur = context.current;
    if (cur && cur.state !== "closed") return cur;
    // Un de nou: el primer cop, o si l'altre s'ha tancat (el doble muntatge de React en
    // desenvolupament). El que penjava d'aquell ja no serveix.
    master.current = null; gains.current = {};
    return (context.current = new AudioContext());
  }, []);
  const out = useCallback((): GainNode => {
    if (master.current) return master.current;
    const ac = ctx(), g = ac.createGain();
    g.gain.value = live.current.volume; g.connect(ac.destination);
    return (master.current = g);
  }, [ctx]);
  // El silenci d'un canal és el que s'ha marcat a mà o el que fa que n'hi hagi un altre de sol:
  // en treure el sol, els que s'havien silenciat a mà hi continuen.
  const level = useCallback((id: string) => {
    const { mixes: all, tracks: list } = live.current, m = all[id], alone = list.some((t) => all[t.id]?.solo);
    return !m ? 1 : m.muted || (alone && !m.solo) ? 0 : m.volume;
  }, []);
  const gainOf = useCallback((id: string): GainNode => {
    const ac = ctx();
    let g = gains.current[id];
    if (!g) { g = gains.current[id] = ac.createGain(); g.connect(out()); }
    g.gain.value = level(id);
    return g;
  }, [ctx, out, level]);

  const silence = useCallback(() => {
    sources.current.forEach((s) => { try { s.stop(); } catch { /* ja aturada */ } });
    shifters.current.forEach((s) => { try { s.disconnect(); } catch { /* ja desconnectada */ } });
    sources.current = []; shifters.current = [];
  }, []);
  const position = useCallback(() => (engine.current === "shift" ? shiftAt.current : offset.current + Math.max(0, ctx().currentTime - startedAt.current)), [ctx]);
  const finish = useCallback(() => {
    silence();
    live.current.playing = false; offset.current = 0; shiftAt.current = 0;
    setPlaying(false); setTime(0);
  }, [silence]);
  const start = useCallback((from: number) => {
    const ac = ctx(), { tracks: list, rate: r, pitch, duration: total } = live.current;
    silence();
    offset.current = from;
    if (r !== 1 || pitch !== 0) {
      engine.current = "shift"; shiftAt.current = from;
      list.forEach((t, i) => {
        const buffer = buffers.current[t.id];
        if (!buffer) return;
        const s = new PitchShifter(ac, buffer, 16384) as Shifter;
        s.tempo = r; s.pitchSemitones = pitch; s.percentagePlayed = Math.min(0.999, from / Math.max(1, total));
        s.connect(gainOf(t.id));
        shifters.current.push(s);
        if (i === 0) s.on("play", (d) => { shiftAt.current = d.timePlayed; if (d.percentagePlayed >= 100) finish(); });
      });
      return;
    }
    engine.current = "buffer";
    startedAt.current = ac.currentTime + 0.08; // el marge perquè totes arrenquin juntes
    list.forEach((t) => {
      const buffer = buffers.current[t.id];
      if (!buffer) return;
      const s = ac.createBufferSource();
      s.buffer = buffer; s.connect(gainOf(t.id));
      s.start(startedAt.current, Math.min(from, buffer.duration));
      sources.current.push(s);
    });
  }, [ctx, silence, gainOf, finish]);

  // En canviar de cançó, tot torna a començar.
  useEffect(() => {
    silence();
    engine.current = "buffer"; offset.current = 0; shiftAt.current = 0; buffers.current = {}; gains.current = {};
    Object.assign(live.current, { rate: 1, pitch: 0, duration: 0, playing: false });
    setState("idle"); setDone(0); setPlaying(false); setTime(0); setDuration(0); setRate(1); setSemis(0); setCents(0);
  }, [songAt, silence]);

  async function load(): Promise<boolean> {
    const ac = ctx(), song = songAt;
    setState("loading"); setDone(0);
    try {
      const got = await Promise.all(tracks.map(async (t) => {
        const res = await fetch(`/api/file/${t.id}`);
        if (!res.ok) throw new Error(`No s'ha pogut baixar «${t.name}» (${res.status})`);
        const buffer = await ac.decodeAudioData(await res.arrayBuffer());
        if (live.current.song === song) setDone((n) => n + 1);
        return [t.id, buffer] as const;
      }));
      if (live.current.song !== song || context.current !== ac) return false;
      buffers.current = Object.fromEntries(got);
      live.current.duration = Math.max(0, ...got.map(([, b]) => b.duration));
      setDuration(live.current.duration); setState("ready");
      return true;
    } catch (e) {
      console.error("No s'han pogut carregar les pistes", e);
      if (live.current.song === song) setState("error");
      return false;
    }
  }
  async function toggle() {
    if (state === "loading") return;
    if (playing) {
      const at = position();
      silence();
      offset.current = at; shiftAt.current = at; live.current.playing = false;
      setPlaying(false); setTime(at);
      return;
    }
    // Es desperta ara, mentre dura el toc: el Safari no deixa que soni res si es fa més tard.
    const awake = ctx().resume().catch(() => { /* ja ho dirà en sonar */ });
    if (state !== "ready" && !(await load())) return;
    await awake;
    start(offset.current);
    live.current.playing = true; setPlaying(true);
  }
  function seek(to: number) {
    offset.current = to; shiftAt.current = to; setTime(to);
    if (playing) start(to);
  }

  // Tempo i to: si només canvien, s'apliquen mentre sona; si cal l'altre motor, continua
  // amb ell des del mateix lloc.
  const pitch = semis + cents / 100;
  useEffect(() => {
    const l = live.current, was = l.rate !== 1 || l.pitch !== 0, now = rate !== 1 || pitch !== 0, at = l.playing && was !== now ? position() : 0;
    l.rate = rate; l.pitch = pitch;
    if (!l.playing) return;
    if (was !== now) start(at);
    else if (now) shifters.current.forEach((s) => { s.tempo = rate; s.pitchSemitones = pitch; });
  }, [rate, pitch, position, start]);

  useEffect(() => { if (master.current) master.current.gain.value = volume; }, [volume]);
  useEffect(() => { Object.entries(gains.current).forEach(([id, g]) => { g.gain.value = level(id); }); }, [mixes, level]);

  useEffect(() => {
    if (!playing) return;
    const t = window.setInterval(() => {
      const at = position();
      // El final el detecta el mateix PitchShifter; aquí, el de les pistes tal com són.
      if (engine.current === "buffer" && at >= live.current.duration) finish(); else setTime(at);
    }, 200);
    return () => window.clearInterval(t);
  }, [playing, position, finish]);

  // En sortir, silenci. Es buida la referència abans de tancar perquè, si es torna a muntar,
  // en faci un de nou i no n'aprofiti un de tancat.
  useEffect(() => () => {
    silence();
    const ac = context.current;
    context.current = null; master.current = null; gains.current = {};
    ac?.close().catch(() => { /* ja tancat */ });
  }, [silence]);

  const beep = useCallback((hz: number, secs: number, loud: number) => {
    const ac = ctx(), o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    if (ac.state === "suspended") ac.resume().catch(() => { /* no el deixen sonar */ });
    o.frequency.value = hz;
    g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.001, t + secs);
    o.connect(g).connect(ac.destination); o.start(); o.stop(t + secs);
  }, [ctx]);
  // El to inicial, del Do central al Si de sobre.
  function playKey(key: string, up = 0) {
    const pc = keyPitch(key);
    if (pc !== null) beep(440 * 2 ** (((((pc + up) % 12) + 12) % 12 - 9) / 12), 2, 0.35);
  }

  return {
    state, done, playing, time, duration, volume, rate, semis, cents,
    toggle, seek, setVolume, beep, playKey,
    setRate: (r: number) => setRate(clamp(Math.round(r * 1000) / 1000, 0.5, 1.5)),
    setSemis: (n: number) => setSemis(clamp(n, -12, 12)),
    setCents: (n: number) => setCents(clamp(n, -50, 50)),
    mixOf: (t: PerformTrack): TrackMix => mixes[t.id] || freshMix(t.name),
    setMix: (t: PerformTrack, p: Partial<TrackMix>) => setMixes((all) => ({ ...all, [t.id]: { ...(all[t.id] || freshMix(t.name)), ...p } })),
  };
}

// El metrònom: accentua el primer de cada quatre i segueix el tempo de les pistes.
export function useMetronome(on: boolean, bpm: number, beep: StageAudio["beep"]): number {
  const [beat, setBeat] = useState(-1);
  useEffect(() => {
    if (!on || !bpm) { setBeat(-1); return; }
    let n = 0;
    const tick = () => { const k = n++ % 4; beep(k ? 900 : 1400, 0.08, k ? 0.28 : 0.5); setBeat(k); };
    tick();
    const t = window.setInterval(tick, 60000 / bpm);
    return () => window.clearInterval(t);
  }, [on, bpm, beep]);
  return beat;
}
