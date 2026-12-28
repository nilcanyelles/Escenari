"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { deleteFileAction, lookupSongAction, saveSongAction, uploadSongCoverAction } from "@/app/(app)/grup/songs-actions";
import PerformView from "@/app/escenari-mode/[setlistId]/PerformView";
import ConfirmDialog from "@/components/ConfirmDialog";
import DeleteFileDialog from "@/components/DeleteFileDialog";
import Icon, { type IconName } from "@/components/Icon";
import InstrumentSheet from "@/components/InstrumentSheet";
import { useNotice } from "@/components/Notice";
import SaveChangesDialog from "@/components/SaveChangesDialog";
import StorageManagerModal from "@/components/StorageManagerModal";
import { useMedia } from "@/components/usePhone";
import { useLeaveQuestion } from "@/lib/leave-question";
import { toPerformSong } from "@/lib/perform-song";
import { ALL_VOICES, BACKING_TRACK, addInstrument, dropInstrument, filesByInstrument, filesToRename, moveFiles, restoreInstrument, strayInstruments, type InstrumentChange } from "@/lib/song-instruments";
import type { Song, SongFile } from "@/lib/songs";
import { sings } from "@/lib/stage-voices";
import { instrumentBaseName, sortInstrumentInstances } from "@/lib/tags";
import { normalize } from "@/lib/text";
import SongAudios, { type Progress } from "./SongAudios";
import SongData, { withTag } from "./SongData";
import SongLyrics from "./SongLyrics";
import SongScores from "./SongScores";

export type SongForm = { title: string; artist: string; tempo: string; songKey: string; duration: string; notes: string; lyrics: string; coverUrl: string };
type Tab = "data" | "scores" | "lyrics" | "audios";

const TABS: [Tab, IconName, string][] = [["data", "info", "Dades"], ["scores", "score", "Partitures"], ["lyrics", "lyrics", "Lletra"], ["audios", "headphones", "Àudios"]];
const SCORE_ACCEPT = ".pdf,.jpg,.jpeg,.png,.docx,.txt", AUDIO_ACCEPT = ".mp3,.m4a,.wav,.ogg,.aac,.mp4";
const isTrack = (f: SongFile) => f.mime.startsWith("audio") || normalize(f.instrument) === normalize(BACKING_TRACK);

// La pàgina fa l'alçada que es veu de debò: amb el teclat del mòbil obert, el que és a baix
// de tot (els acords) queda just a sobre del teclat.
function useVisibleHeight() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const vv = window.visualViewport, el = ref.current;
    if (!vv || !el) return;
    const fit = () => {
      if (vv.scale > 1.01) return;
      el.style.setProperty("--me-h", `${vv.height}px`);
      el.style.setProperty("--me-y", `${vv.offsetTop}px`);
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); };
  }, []);
  return ref;
}

// El creador de cançons: Dades, Partitures, Lletra i Àudios, una pestanya cada cop. Els canvis
// es desen amb «Desa»; els fitxers que es pugen, de seguida.
export default function SongStudio({ song, bandId, bandName, bandLogo, bandColor, bandInstruments, existingTags, backHref, backLabel }: {
  song: Song;
  bandId: string; bandName: string; bandLogo: string; bandColor: string;
  bandInstruments: string[]; // els del grup, que surten posats si la cançó encara no en té
  existingTags: string[];
  backHref: string; backLabel: string;
}) {
  const router = useRouter();
  const page = useVisibleHeight(), body = useRef<HTMLElement>(null);
  const wide = useMedia("(min-width: 900px) and (min-height: 501px)");
  const { say, notice } = useNotice();
  const [tab, setTab] = useState<Tab>("data");
  const [form, setForm] = useState<SongForm>({
    title: song.title, artist: song.artist, tempo: song.tempo ? String(song.tempo) : "", songKey: song.songKey,
    duration: song.duration, notes: song.notes, lyrics: song.lyrics, coverUrl: song.coverUrl,
  });
  const [tags, setTags] = useState<string[]>(song.tags || []), [tagText, setTagText] = useState("");
  const [instruments, setInstruments] = useState<string[]>(() => sortInstrumentInstances(song.instruments?.length ? song.instruments : bandInstruments, (x) => x));
  const [moved, setMoved] = useState<Record<string, string>>({}); // fitxers (per id) que canvien d'instrument en desar
  const [gone, setGone] = useState<string[]>([]); // fitxers que s'eliminaran en desar
  const [saving, setSaving] = useState(false), [failed, setFailed] = useState(false), [asking, setAsking] = useState(false);
  const [looking, setLooking] = useState(false), [typing, setTyping] = useState(false);
  const [uploading, setUploading] = useState(""), [progress, setProgress] = useState<Progress | null>(null), [uploadError, setUploadError] = useState("");
  const [choosing, setChoosing] = useState(false), [space, setSpace] = useState(false);
  const [deleting, setDeleting] = useState<SongFile | null>(null), [removing, setRemoving] = useState<string | null>(null), [viewing, setViewing] = useState<string | null>(null);
  const scoreInput = useRef<HTMLInputElement>(null), trackInput = useRef<HTMLInputElement>(null), target = useRef(ALL_VOICES);

  const now = JSON.stringify([form, tags, tagText.trim(), instruments, moved, gone]);
  const [before] = useState(now), dirty = now !== before;
  // L'«enrere» del navegador, amb una partitura oberta, només la tanca.
  const leave = useLeaveQuestion(dirty || !!viewing, () => (viewing ? setViewing(null) : setAsking(true)), backHref);

  const files = song.files.filter((f) => !gone.includes(f.id));
  const at = filesByInstrument(instruments, files, moved), of = (ins: string) => files.filter((f) => at[f.id] === ins);
  const scores = files.filter((f) => !isTrack(f)), tracks = files.filter(isTrack);
  const strays = strayInstruments(instruments, scores, moved);
  // La lletra, si algú canta o si ja n'hi ha.
  const tabs = TABS.filter(([k]) => k !== "lyrics" || tab === "lyrics" || instruments.some(sings) || !!form.lyrics.trim());

  function go(to: Tab) { setTab(to); setTyping(false); if (body.current) body.current.scrollTop = 0; }

  // ---- Desar
  const erased = useRef<string[]>([]); // els que ja s'han eliminat, si s'ha de tornar a provar
  async function save() {
    if (saving) return;
    setSaving(true); setFailed(false);
    try {
      await saveSongAction({
        id: song.id, bandId, title: form.title.trim(), artist: form.artist, tempo: parseInt(form.tempo, 10) || 0, songKey: form.songKey, duration: form.duration,
        notes: form.notes, lyrics: form.lyrics, coverUrl: form.coverUrl, instruments, tags: withTag(tags, tagText), fileInstruments: filesToRename(instruments, files, moved),
      });
      for (const id of gone) if (!erased.current.includes(id)) { await deleteFileAction(bandId || null, id); erased.current.push(id); }
    } catch { setSaving(false); setFailed(true); return; }
    leave();
  }
  const exit = () => (dirty ? setAsking(true) : leave());

  // ---- Dades
  async function lookup() {
    if (!form.title.trim()) { say("Escriu primer el títol"); return; }
    setLooking(true);
    const res = await lookupSongAction(bandId, form.title, form.artist).catch(() => null);
    setLooking(false);
    if (!res) { say("No s'ha pogut buscar. Torna-ho a provar."); return; }
    if (!res.found) { say("No s'ha trobat res amb aquest títol"); return; }
    setForm((p) => ({
      ...p, artist: p.artist || res.artist || "", duration: p.duration || res.duration || "", tempo: p.tempo || (res.bpm ? String(res.bpm) : ""),
      coverUrl: res.coverUrl || p.coverUrl, lyrics: p.lyrics.trim() ? p.lyrics : res.lyrics || "",
    }));
    say("Dades trobades");
  }
  async function newCover(file: File) {
    const fd = new FormData();
    fd.set("bandId", bandId); fd.set("songId", song.id); fd.set("file", file);
    const res = await uploadSongCoverAction(fd).catch(() => null);
    if (res?.url) setForm((p) => ({ ...p, coverUrl: res.url! })); else say(res?.error || "No s'ha pogut pujar la foto");
  }

  // ---- Instruments: les seves partitures els segueixen sempre quan canvien de nom.
  function change(to: InstrumentChange, from = moved) {
    setMoved(moveFiles(instruments, files, from, to.rename));
    setInstruments(to.list);
  }
  const twins = (name: string) => instruments.filter((i) => normalize(instrumentBaseName(i)) === normalize(name)).length;
  function add(name: string) {
    const n = twins(name);
    change(addInstrument(instruments, name));
    setChoosing(false);
    say(n ? `Ara n'hi ha ${n + 1}: ${name}` : `${name}, afegit`);
  }
  // Treure un instrument no fa perdre res fins que es desa, i es pot desfer.
  function remove(name: string, keep: boolean) {
    const back = { instruments, moved, gone }, own = of(name), next = dropInstrument(instruments, files, moved, name, keep);
    setInstruments(next.list); setMoved(next.moved);
    if (!keep) setGone([...gone, ...own.map((f) => f.id)]);
    setRemoving(null);
    say(`${name}, fora`, () => { setInstruments(back.instruments); setMoved(back.moved); setGone(back.gone); });
  }

  // ---- Fitxers: es pugen d'un en un, amb el progrés.
  function send(file: File, instrument: string, onPercent: (n: number) => void): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      // Els bytes se'n van de seguida i el que triga és desar-los: el progrés puja de pressa
      // fins al 95% i després a poc a poc, i no arriba al final fins que el servidor respon.
      const xhr = new XMLHttpRequest(), start = performance.now();
      let shown = 0;
      const timer = window.setInterval(() => {
        const ms = performance.now() - start;
        shown = ms < 3000 ? (ms / 3000) * 95 : shown + (99 - shown) * 0.035;
        onPercent(Math.round(shown));
      }, 100);
      const end = (res: { ok: boolean; error?: string }) => { window.clearInterval(timer); resolve(res); };
      xhr.onload = () => { try { end(JSON.parse(xhr.responseText)); } catch { end({ ok: xhr.status >= 200 && xhr.status < 300, error: "No s'ha pogut pujar el fitxer" }); } };
      xhr.onerror = () => end({ ok: false, error: "No s'ha pogut pujar: comprova la connexió" });
      const fd = new FormData();
      fd.set("bandId", bandId); fd.set("songId", song.id); fd.set("instrument", instrument); fd.set("file", file);
      xhr.open("POST", "/api/songs/upload");
      xhr.send(fd);
    });
  }
  async function upload(list: File[], instrument: string) {
    if (!list.length || uploading) return;
    setUploading(instrument); setUploadError("");
    let done = 0;
    for (const [i, file] of list.entries()) {
      setProgress({ at: i + 1, of: list.length, percent: 0 });
      const res = await send(file, instrument, (percent) => setProgress({ at: i + 1, of: list.length, percent }));
      if (res.ok) { done++; continue; }
      setUploadError(res.error || "No s'ha pogut pujar el fitxer");
      if (bandId && res.error?.includes("Elimina'n")) setSpace(true); // no hi caben més pistes
      break;
    }
    setProgress(null); setUploading("");
    if (!done) return;
    router.refresh();
    say(instrument === BACKING_TRACK ? (done === 1 ? "Pista afegida" : `${done} pistes afegides`) : `${done === 1 ? "Partitura afegida" : `${done} partitures afegides`} a ${instrument}`);
  }

  const some = removing ? of(removing).length : 0, one = some === 1;
  return (<>
    <div ref={page} className={"me me-page" + (typing ? " typing" : "")}>
      <header className="me-top">
        <button type="button" className="me-round" aria-label={`Torna: ${backLabel}`} title={backLabel} onClick={exit}><Icon name="back" size={21} /></button>
        <div className="me-title">
          <h1>{form.title.trim() || "Sense títol"}</h1>
          <p><span className="me-of">{bandName}</span>{failed ? <span className="me-bad"><Icon name="alert" size={14} />No s&apos;ha desat</span> : dirty ? <span>Canvis sense desar</span> : <span className="me-saved"><Icon name="check" size={14} />Desat</span>}</p>
        </div>
        <button type="button" className="me-btn main" disabled={saving} data-help="canco-desa" onClick={save}>{saving ? <span className="me-spin" /> : <Icon name="check" size={18} />}{failed ? "Torna-hi" : "Desa"}</button>
      </header>
      <nav className="cs-tabs" role="tablist" aria-label="Apartats de la cançó">
        {tabs.map(([k, icon, name]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => go(k)}><Icon name={icon} size={21} /><span>{name}</span></button>)}
      </nav>
      <section ref={body} className={"cs-body " + tab} role="tabpanel">
        {uploadError && (tab === "scores" || tab === "audios") && <p className="me-error" role="alert">{uploadError}</p>}
        {tab === "data" && <SongData form={form} onForm={(part) => setForm((p) => ({ ...p, ...part }))} tags={tags} onTags={setTags} tagText={tagText} onTagText={setTagText} known={existingTags} logo={bandLogo} color={bandColor} looking={looking} onLookup={lookup} onCover={newCover} />}
        {tab === "scores" && <SongScores instruments={instruments} strays={strays} filesOf={(i) => of(i).filter((f) => !isTrack(f))} uploading={uploading} onOpen={(f) => setViewing(f.id)} onDelete={setDeleting}
          onUpload={(i) => { target.current = i; scoreInput.current?.click(); }} onAdd={() => setChoosing(true)} onTwin={add}
          onRemove={(i) => (of(i).length ? setRemoving(i) : remove(i, true))} onRestore={(i) => { change(restoreInstrument(instruments, i)); say(`${i} torna a ser a la llista`); }} />}
        {tab === "lyrics" && <SongLyrics lyrics={form.lyrics} songKey={form.songKey} wide={wide} onChange={(lyrics) => setForm((p) => ({ ...p, lyrics }))} onTyping={setTyping} />}
        {tab === "audios" && <SongAudios tracks={tracks} ownerOf={(f) => (at[f.id] === BACKING_TRACK || at[f.id] === ALL_VOICES ? "" : at[f.id])} progress={uploading === BACKING_TRACK ? progress : null} bandId={bandId} onUpload={() => trackInput.current?.click()} onDelete={setDeleting} onSpace={() => setSpace(true)} />}
      </section>
      {notice}

      <input ref={scoreInput} type="file" hidden multiple accept={SCORE_ACCEPT} onChange={(e) => { const list = [...(e.target.files || [])]; e.target.value = ""; upload(list, target.current); }} />
      <input ref={trackInput} type="file" hidden multiple accept={AUDIO_ACCEPT} onChange={(e) => { const list = [...(e.target.files || [])]; e.target.value = ""; upload(list, BACKING_TRACK); }} />
      {viewing && (
        <div className="me-viewer">
          <PerformView name={form.title.trim() || "Sense títol"} bandName={bandName} skipIntro startScore={viewing} plays={[]} backHref={backHref} onLeave={() => setViewing(null)}
            songs={[toPerformSong({ ...song, ...form, tempo: parseInt(form.tempo, 10) || 0, instruments, files: files.map((f) => ({ ...f, instrument: at[f.id] })) })]} />
        </div>
      )}
    </div>
      {choosing && <InstrumentSheet count={twins} onPick={add} onClose={() => setChoosing(false)} />}
      {space && bandId && <StorageManagerModal bandId={bandId} onClose={() => setSpace(false)} onChanged={() => router.refresh()} />}
      {deleting && <DeleteFileDialog bandId={bandId} file={deleting} onClose={() => setDeleting(null)} onDeleted={() => router.refresh()} />}
      {removing && (
        <ConfirmDialog title={`Treure ${removing}?`} confirmLabel={one ? "Elimina'l també" : "Elimina'ls també"} cancelLabel="Cancel·la"
          message={one ? "Té un fitxer. Què en fem? Si l'elimines, no es podrà recuperar un cop desis la cançó." : `Té ${some} fitxers. Què en fem? Si els elimines, no es podran recuperar un cop desis la cançó.`}
          also={{ label: `${one ? "Passa'l" : "Passa'ls"} a «${ALL_VOICES}»`, onClick: () => remove(removing, true) }} onConfirm={() => remove(removing, false)} onCancel={() => setRemoving(null)} />
      )}
      {asking && <SaveChangesDialog busy={saving} error={failed ? "No s'ha pogut desar. Comprova la connexió i torna-ho a provar." : ""} onSave={save} onDiscard={leave} onStay={() => setAsking(false)} />}
  </>);
}
