"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useRouter } from "next/navigation";
import { setSetlistHighlightsAction } from "@/app/(app)/concerts/actions";
import BackLink from "@/components/BackLink";
import Icon, { type IconName } from "@/components/Icon";
import LyricsView from "@/components/LyricsView";
import ScoreViewer, { SCROLL_SPEEDS, type StageLook, type StageViewer } from "@/components/ScoreViewer";
import StageList from "@/components/stage/StageList";
import { AudioPanel, LookPanel, MetronomePanel, ScrollPanel, VoiceIcon, VoicePanel } from "@/components/stage/StagePanels";
import TextViewer, { TEXT_SIZES } from "@/components/stage/TextViewer";
import { usePeek } from "@/components/stage/usePeek";
import { useMetronome, useStageAudio } from "@/components/stage/useStageAudio";
import { useWakeLock } from "@/components/useWakeLock";
import { transposeKey } from "@/lib/chords";
import { formatTotalDuration, songDurationSecs } from "@/lib/material-types";
import type { PerformScore, PerformSong, PerformTrack } from "@/lib/perform-song";
import { closeScores, type ScoreFile } from "@/lib/score-docs";
import { MAX_ZOOM } from "@/lib/score-layout";
import { stageKey } from "@/lib/stage-keys";
import { stageFrom, stageLeft } from "@/lib/stage-return";
import { chosenVoice, keepPrefs, keepSong, keepVoice, readPrefs, START_PREFS, type StagePrefs } from "@/lib/stage-prefs";
import { myVoice, opensWith, scoreFor, voicesOf, type StageMode } from "@/lib/stage-voices";
import { sortInstrumentInstances } from "@/lib/tags";
import { isStage } from "@/lib/paths";

const viewable = (sc: PerformScore) => sc.mime.startsWith("image") || sc.mime === "application/pdf";
const fileOf = (sc: PerformScore): ScoreFile => ({ url: `/api/file/${sc.id}`, photo: sc.mime.startsWith("image") });
const NO_TRACKS: PerformTrack[] = [], NOT_YET: StageLook = { ready: false, auto: false, end: false };

type Panel = "voice" | "scroll" | "metronome" | "audio" | "look";
type Place = { idx: number; score: number; mode: StageMode; from: 1 | -1 };

// Mode escenari. Mentre es toca, només hi ha la partitura (o la lletra): els controls surten
// amb un toc i se'n van sols. S'hi entra per la llista de la setlist, o de dret a una cançó.
export default function PerformView({
  name, bandName, songs: given, backHref, onLeave, skipIntro = false, initialIndex = 0, startScore, preload = false, plays, called = false, concertId = null, initialHighlights = {}, canHighlight = false,
}: {
  name: string; bandName: string; songs: PerformSong[]; backHref: string; skipIntro?: boolean; initialIndex?: number;
  onLeave?: () => void; startScore?: string; // des de l'editor: com es tanca, i quina partitura (id) s'obre
  // Baixar ja les partitures de totes les cançons (una setlist; no pas tot un repertori).
  preload?: boolean;
  // El que toca qui ho mira, i si és el que té a la convocatòria.
  plays: string[]; called?: boolean;
  concertId?: string | null; initialHighlights?: Record<string, boolean>; canHighlight?: boolean;
}) {
  const router = useRouter();
  // Els instruments iguals, sempre l'un al costat de l'altre (Clarinet 1 i Clarinet 2).
  const songs = useMemo(() => given.map((s) => ({ ...s, scores: sortInstrumentInstances(s.scores, (x) => x.instrument) })), [given]);
  const voices = useMemo(() => voicesOf(songs), [songs]);
  const [prefs, setPrefs] = useState<StagePrefs>(START_PREFS);
  const [voice, setVoice] = useState(() => myVoice(null, plays, voices));
  const [place, setPlace] = useState<Place | null>(null); // null: al menú inicial
  const [bars, setBars] = useState(true), [stir, setStir] = useState(0);
  const [panel, setPanel] = useState<{ is: Panel; x: number } | null>(null), [list, setList] = useState(false);
  const [look, setLook] = useState<StageLook>(NOT_YET);
  const [metronome, setMetronome] = useState(false);
  const [starred, setStarred] = useState(initialHighlights);
  const [channels, setChannels] = useState(true); // desplegats; si es pleguen, ho queden fins que se surt
  const [roomy, setRoomy] = useState(true), [mouse, setMouse] = useState(false);
  const viewer = useRef<StageViewer>(null), stage = useRef<HTMLDivElement>(null);

  const song = place ? songs[place.idx] : null, score = (place && place.score >= 0 && song?.scores[place.score]) || null;
  const audio = useStageAudio(song?.tracks || NO_TRACKS, place ? place.idx : -1);
  const bpm = Math.round((song?.tempo || 0) * audio.rate), beat = useMetronome(metronome && !!place, bpm, audio.beep);
  useWakeLock(songs.length > 0);

  // Entra en una cançó amb la veu triada; `from` -1, pel final (tornant enrere).
  function open(idx: number, from: 1 | -1 = 1, v = voice) {
    const s = songs[idx];
    if (!s) return;
    setPlace({ idx, from, score: scoreFor(s.scores, v), mode: opensWith(s, v) });
    setPanel(null); setList(false); setMetronome(false);
  }
  useEffect(() => {
    const p = readPrefs(), v = myVoice(chosenVoice(p, plays), plays, voices);
    setPrefs(p); setVoice(v);
    if (skipIntro) open(Math.min(Math.max(0, initialIndex), songs.length - 1), 1, v);
    const first = startScore ? songs[0]?.scores.findIndex((x) => x.id === startScore) ?? -1 : -1;
    if (first >= 0) setPlace({ idx: 0, from: 1, score: first, mode: "score" });
    const measure = () => { setRoomy(window.innerWidth >= 700 && window.innerHeight >= 500); setMouse(window.matchMedia("(hover: hover) and (pointer: fine)").matches); };
    measure();
    window.addEventListener("resize", measure);
    return () => { window.removeEventListener("resize", measure); closeScores(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function edge(dir: 1 | -1): boolean {
    if (!place || !songs[place.idx + dir]) return false;
    open(place.idx + dir, dir);
    return true;
  }
  function chooseVoice(v: string) { setVoice(v); setPrefs(keepVoice(plays, v)); }
  async function star(title: string) {
    const next = { ...starred };
    if (next[title]) delete next[title]; else next[title] = true;
    setStarred(next);
    if (concertId) await setSetlistHighlightsAction(concertId, next);
  }
  function leave() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => { /* ja n'havia sortit */ });
    if (onLeave) return onLeave();
    // Enrere, a la pantalla d'on s'ha obert, tal com estava. Si no n'hi ha cap (una pestanya
    // nova), s'hi va; i si no se sap d'on ve, a la llista de sempre.
    const back = stageFrom();
    if (!back || back.fresh) return router.push(backHref);
    router.back();
    window.setTimeout(() => { if (isStage(window.location.pathname)) router.push(back.from); }, 700);
  }
  useEffect(() => (onLeave ? undefined : stageLeft), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Els avisos curts: la velocitat, que és l'última cançó, quina ve ara.
  const [note, setNote] = useState(""), noteEnds = useRef(0);
  const say = useCallback((text: string) => {
    window.clearTimeout(noteEnds.current); setNote(text);
    noteEnds.current = window.setTimeout(() => setNote(""), 1500);
  }, []);
  useEffect(() => () => window.clearTimeout(noteEnds.current), []);

  function speedBy(by: 1 | -1, loud: boolean) {
    const n = Math.max(0, Math.min(SCROLL_SPEEDS.length - 1, prefs.speed + by));
    setPrefs(keepPrefs({ speed: n }));
    if (loud && viewer.current) say(viewer.current.speedText(n));
  }
  // Tocar la partitura tanca el tauler o la llista, i res més.
  function dismiss(): boolean {
    if (!panel && !list) return false;
    setPanel(null); setList(false);
    return true;
  }
  function toggle(is: Panel, e: ReactMouseEvent<HTMLButtonElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    setList(false); setPanel(panel?.is === is ? null : { is, x: Math.round(r.left + r.width / 2) });
  }

  // Els controls se'n van sols, menys mentre s'hi fa res.
  const busy = !!panel || list, inside = !!place;
  useEffect(() => {
    if (!bars || !inside || busy) return;
    const t = window.setTimeout(() => {
      if (document.querySelector(".sv-top :focus-visible, .sv-bottom :focus-visible") || (window.matchMedia("(hover: hover)").matches && document.querySelector(".sv-top:hover, .sv-bottom:hover"))) setStir((n) => n + 1);
      else setBars(false);
    }, 4200);
    return () => window.clearTimeout(t);
  }, [bars, inside, busy, stir, place?.idx]);

  // Quina ve ara, quan ja no queda res per llegir d'aquesta.
  const at = place?.idx ?? 0, next = songs[at + 1] ? `Següent: ${songs[at + 1].title}` : songs.length > 1 ? "Última cançó" : "";
  const nextShows = usePeek(viewer, stage, inside && look.end && !busy ? next : "", [at, bars, place?.mode, place?.score, look.zoom, look.two, prefs.size].join());

  // El teclat i el pedal bluetooth (que fa de fletxes): primer el que queda de la pàgina,
  // després la pàgina i, a l'última, la cançó següent.
  function press(e: KeyboardEvent) {
    if (e.key === "Escape") { if (dismiss()) e.preventDefault(); return; }
    const does = stageKey(e), v = viewer.current;
    if (!does || !v) return;
    e.preventDefault();
    if (does === "faster" || does === "slower") return speedBy(does === "faster" ? 1 : -1, panel?.is !== "scroll");
    if (e.repeat) return;
    if (does === "scroll") v.toggleScroll(true); else v.step(does === "next" ? 1 : -1);
  }
  const pressed = useRef(press);
  pressed.current = press;
  useEffect(() => {
    if (!inside) return;
    const onKey = (e: KeyboardEvent) => pressed.current(e);
    // Un botó o una barra tocats amb el dit o el ratolí no es queden les tecles; amb el tabulador, sí.
    const release = (e: MouseEvent) => {
      const at = document.activeElement;
      if (e.detail && at instanceof HTMLElement && at.matches("button, input[type=range]")) at.blur();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", release);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("click", release); };
  }, [inside]);

  if (!songs.length) {
    return (
      <div className="perform">
        <div className="perform-empty">
          <p>Aquesta setlist no té cançons amb títol.</p>
          <BackLink onClick={leave}>Torna</BackLink>
        </div>
      </div>
    );
  }

  const count = `${songs.length} ${songs.length === 1 ? "cançó" : "cançons"}`, total = songs.reduce((n, s) => n + songDurationSecs(s.duration), 0);
  if (!place || !song) {
    if (skipIntro) return <div className="sv stg dark" />;
    return (
      <div className="stg stg-intro">
        <header>
          <button type="button" className="stg-round" aria-label="Surt del mode escenari" title="Surt" onClick={leave}><Icon name="x" size={20} /></button>
          <div><h1>{name}</h1><p>{[bandName, count, total ? formatTotalDuration(total) : ""].filter(Boolean).join(" · ")}</p></div>
          <button type="button" className="stg-btn main" onClick={() => { open(0); setBars(true); }}><Icon name="play" size={17} />Comença</button>
        </header>
        {voices.length > 1 && (
          <div className="stg-choose" role="group" aria-label="Quin instrument vols veure">
            {voices.map((v) => <button key={v} type="button" aria-pressed={v === voice} onClick={() => chooseVoice(v)}><VoiceIcon name={v} size={26} />{v}</button>)}
          </div>
        )}
        <StageList songs={songs} voice={voice} starred={starred} onStar={canHighlight ? star : undefined} onOpen={(i) => { open(i); setBars(true); }} />
      </div>
    );
  }

  const { idx, mode, from } = place, hasLyrics = !!song.lyrics.trim(), id = song.id || song.title, own = prefs.songs[id] || {};
  const lyrics = mode === "lyrics", semitones = own.tr || 0, songKey = lyrics ? transposeKey(song.key, semitones) : song.key;
  const dark = prefs.dark ?? mode !== "score", size = prefs.size || (roomy ? 24 : 18);
  const said = note || (nextShows ? next : "");
  const metronomeName = song.tempo && song.key ? "Metrònom i to" : song.tempo ? "Metrònom" : "To";
  const pick = (i: number): ScoreFile[] => {
    const s = songs[i], sc = s && opensWith(s, voice) === "score" ? s.scores[scoreFor(s.scores, voice)] : null;
    return sc && viewable(sc) ? [fileOf(sc)] : [];
  };
  const shared = { ref: viewer, song: idx, from, dismiss, onMiddle: () => setBars(!bars), onEdge: edge, onLook: setLook, onSay: say, speed: prefs.speed };

  type Tool = { icon: IconName; label: string; on?: boolean; title?: string } & ({ panel: Panel } | { act: () => void });
  const tools: Tool[] = [
    ...(song.scores.length && hasLyrics ? [lyrics
      ? { icon: "score" as const, label: "Partitura", act: () => { setPlace({ ...place, mode: "score", from: 1 }); setPanel(null); } }
      : { icon: "lyrics" as const, label: "Lletra", act: () => { setPlace({ ...place, mode: "lyrics", from: 1 }); setPanel(null); } }] : []),
    ...(mode !== "none" && !(mode === "score" && score && !viewable(score)) ? [{ icon: "autoscroll" as const, label: "Scroll", panel: "scroll" as const, on: look.auto, title: "Espai: comença o atura. Amunt i avall: velocitat" }] : []),
    ...(song.tempo || song.key ? [{ icon: "metronome" as const, label: metronomeName, panel: "metronome" as const, on: metronome }] : []),
    ...(song.tracks.length ? [{ icon: "headphones" as const, label: "Àudio", panel: "audio" as const, on: audio.playing }] : []),
    ...(mode === "score" && look.canTwo && !look.auto ? [{ icon: look.two ? "one-page" as const : "two-pages" as const, label: look.two ? "Una pàgina" : "Dues pàgines", act: () => { setPanel(null); viewer.current?.setFormat?.(look.two ? 1 : 2); } }] : []),
    { icon: "look", label: "Aspecte", panel: "look" },
  ];

  return (
    <div ref={stage} className={"sv stg" + (dark ? " dark" : "") + (bars ? " with-bars" : "")} onPointerDown={() => setStir((n) => n + 1)} onInput={() => setStir((n) => n + 1)}>
      {mode === "score" && score && viewable(score) ? (
        <ScoreViewer {...shared} file={fileOf(score)} format={prefs.format} zoom={prefs.zoom} onZoom={(zoom) => setPrefs(keepPrefs({ zoom }))} onFormat={(format) => setPrefs(keepPrefs({ format }))}
          ahead={[idx + 1, idx - 1, idx + 2].flatMap(pick)}
          all={preload ? songs.flatMap((_, k) => pick((idx + 1 + k) % songs.length)) : []} />
      ) : lyrics ? (
        <TextViewer {...shared} size={size} custom={!!prefs.size} onSize={(n) => setPrefs(keepPrefs({ size: n }))}>
          <article className="stg-lyrics">
            <h1 data-row>{song.title}</h1>
            {(song.key || song.tempo > 0 || song.duration) && <p data-row className="stg-meta">{[songKey, song.tempo ? `${song.tempo} bpm` : "", song.duration].filter(Boolean).map((x) => <span key={x}>{x}</span>)}</p>}
            {song.notes && <p data-row className="stg-note">{song.notes}</p>}
            <LyricsView lyrics={song.lyrics} semitones={semitones} songKey={song.key} />
          </article>
        </TextViewer>
      ) : (
        <TextViewer {...shared}>
          <article className="stg-card">
            <h1 data-row>{song.title}</h1>
            {song.notes && <p data-row className="stg-card-note">{song.notes}</p>}
            {(song.key || song.tempo > 0 || song.duration) && (
              <dl data-row>{([["To", song.key], ["Tempo", song.tempo ? `${song.tempo} bpm` : ""], ["Durada", song.duration]] as const).filter((x) => x[1]).map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
            )}
            {score ? <a data-row className="stg-btn" href={`/api/file/${score.id}`} target="_blank" rel="noopener noreferrer"><Icon name="file" size={18} />Obre {score.name}</a>
              : <p data-row className="stg-none"><Icon name="info" size={17} />Sense partitura ni lletra</p>}
          </article>
        </TextViewer>
      )}

      <Pill text={said} />

      <div className="sv-top" inert={!bars}>
        <button type="button" className="stg-round" aria-label="Surt del mode escenari" title="Surt" onClick={leave}><Icon name="x" size={20} /></button>
        <button type="button" className="stg-title" aria-expanded={list} title="Totes les cançons" onClick={() => { setPanel(null); setList(!list); }}>
          <b>{song.title}</b><span><Icon name="list" size={14} />{idx + 1} de {songs.length}</span>
        </button>
        {mode === "score" && score ? (
          <button type="button" className="stg-voice" aria-expanded={panel?.is === "voice"} title="Canvia de veu" onClick={(e) => toggle("voice", e)}><VoiceIcon name={score.instrument} size={30} /><span>{score.instrument}</span></button>
        ) : <span className="stg-voice none" />}
        {!!look.count && look.count > 1 && <span className="sv-count">Pàgina {look.pages} de {look.count}</span>}
      </div>
      <div className="sv-bottom" inert={!bars}>
        <div className="stg-tools">
          {tools.map((t) => (
            <button key={t.label} type="button" className={t.on ? "live" : ""} title={mouse ? t.title : undefined} aria-expanded={"panel" in t ? panel?.is === t.panel : undefined} onClick={"panel" in t ? (e) => toggle(t.panel, e) : t.act}>
              <Icon name={t.icon} size={23} /><span>{t.label}</span>
            </button>
          ))}
        </div>
        {mouse && mode === "score" && look.zoom !== undefined && (
          <div className="stg-zoom">
            <button type="button" title="Redueix" aria-label="Redueix" disabled={!look.ready || look.two || look.zoom <= (look.min ?? 1)} onClick={() => viewer.current?.zoomBy?.(-1)}><Icon name="minus" size={18} /></button>
            <button type="button" title="Mida justa" aria-label={look.two ? "Dues pàgines senceres. Mostra'n una a la mida justa" : `Ampliació ${Math.round(look.zoom * 100)}%. Torna a la mida justa`} onClick={() => viewer.current?.zoomBy?.(0)}>{look.two ? "2 pàg." : `${Math.round(look.zoom * 100)}%`}</button>
            <button type="button" title="Amplia" aria-label="Amplia" disabled={!look.ready || look.zoom >= MAX_ZOOM} onClick={() => viewer.current?.zoomBy?.(1)}><Icon name="plus" size={18} /></button>
          </div>
        )}
      </div>

      {panel && (
        <section key={panel.is} className={"stg-panel is-" + panel.is} role="dialog" aria-label={{ voice: "Quina veu vols veure", scroll: "Scroll", metronome: metronomeName, audio: "Àudio", look: "Aspecte" }[panel.is]} style={{ "--at": `${panel.x}px` } as React.CSSProperties}>
          {panel.is === "voice" && <VoicePanel scores={song.scores} current={place.score} mine={(v) => (plays.includes(v) ? (called ? "La de la convocatòria" : "El teu instrument") : "")} onPick={(i) => {
            const v = song.scores[i].instrument;
            chooseVoice(v); setPlace({ ...place, score: i }); setPanel(null); say(`${v}: es recorda per a les altres cançons`);
          }} />}
          {panel.is === "scroll" && <ScrollPanel on={look.auto} speed={prefs.speed} onToggle={() => { viewer.current?.toggleScroll(false); if (!look.auto) setPanel(null); }} onSpeed={(by) => speedBy(by, false)} />}
          {panel.is === "metronome" && <MetronomePanel title={metronomeName} bpm={bpm} on={metronome} beat={beat} songKey={songKey} onToggle={() => setMetronome(!metronome)} onKey={() => audio.playKey(song.key, lyrics ? semitones : 0)} />}
          {panel.is === "audio" && <AudioPanel tracks={song.tracks} tempo={song.tempo} audio={audio} open={channels} onOpen={setChannels} />}
          {panel.is === "look" && <LookPanel dark={dark} onDark={(d) => setPrefs(keepPrefs({ dark: d }))} lyrics={lyrics} size={size} sizes={TEXT_SIZES} onSize={(n) => setPrefs(keepPrefs({ size: n }))} semitones={semitones} songKey={songKey} onTranspose={(by) => setPrefs(keepSong(id, { tr: semitones + by }))} />}
        </section>
      )}
      {list && (
        <section className="stg-list" role="dialog" aria-label="Cançons de la setlist">
          <header><div><h2>{name}</h2><p>{count}</p></div><button type="button" className="stg-round" aria-label="Tanca la llista" title="Tanca" onClick={() => setList(false)}><Icon name="x" size={20} /></button></header>
          <StageList songs={songs} voice={voice} active={idx} starred={starred} onStar={canHighlight ? star : undefined} onOpen={(i) => open(i)} />
        </section>
      )}

      {look.ready && !prefs.seen && (
        <button type="button" className="sv-hint" aria-label="D'acord. Tocant a l'esquerra es torna enrere, al mig surten els controls i a la dreta s'avança" onClick={() => { setPrefs(keepPrefs({ seen: true })); setBars(true); }}>
          <span><Icon name="prev" size={34} /><b>Enrere</b></span><span><Icon name="tap" size={34} /><b>Controls</b></span><span><Icon name="next" size={34} /><b>Avança</b></span>
        </button>
      )}
    </div>
  );
}

// L'avís curt. El text no canvia mentre s'esvaeix.
function Pill({ text }: { text: string }) {
  const last = useRef("");
  if (text) last.current = text;
  return <div className={"sv-pill" + (text ? " on" : "")} aria-live="polite">{last.current}</div>;
}
