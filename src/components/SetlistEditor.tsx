"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import { useNotice } from "@/components/Notice";
import { GripIcon } from "@/components/ParamList";
import SetlistLibrary from "@/components/SetlistLibrary";
import Sheet from "@/components/Sheet";
import { useMedia } from "@/components/usePhone";
import { moved, useReorder } from "@/components/useReorder";
import { markStage } from "@/lib/stage-return";
import type { Band } from "@/lib/types";
import { songDurationSecs, formatTotalDuration, type Setlist, type Song } from "@/lib/material-types";
import type { Song as LibrarySong } from "@/lib/songs";
import { deleteSetlistAction, saveSetlistAction, uploadSetlistCoverAction } from "@/app/(app)/grup/material-actions";
import { paths, placeIn } from "@/lib/paths";

type EditorBand = Pick<Band, "id" | "name" | "color1" | "logo">;
type Saved = "saved" | "saving" | "error" | "";

const BLANK: Song = { title: "", duration: "", key: "", notes: "" };
const entryOf = (s: LibrarySong): Song => ({ title: s.title, duration: s.duration, key: s.songKey, notes: "", songId: s.id });
const plural = (n: number) => `${n} ${n === 1 ? "cançó" : "cançons"}`;

// L'editor de setlists. Amb lloc, la setlist i el repertori de costat (també al mòbil girat);
// al mòbil dret, la setlist sola i el repertori en un panell. Es desa sola.
export default function SetlistEditor({ band, setlist, librarySongs = [], onClose, onStage }: { band: EditorBand | null; setlist: Setlist | null; librarySongs?: LibrarySong[]; onClose: (id: string | null) => void; onStage?: (id: string) => Promise<unknown> }) {
  const router = useRouter();
  const two = useMedia("(min-width: 900px), (orientation: landscape) and (max-height: 500px) and (min-width: 600px)");
  const roomy = useMedia("(min-width: 900px) and (min-height: 501px)"); // una finestra; si no, tota la pantalla
  const [name, setName] = useState(setlist?.name || "");
  const [songs, setSongs] = useState<Song[]>(() => (setlist?.songs || []).map((s) => ({ ...s, title: s.title || "", duration: s.duration || "", key: s.key || "", notes: s.notes || "" }))
    .filter((s) => s.songId || [s.title, s.duration, s.key, s.notes].some((v) => v.trim())));
  const [open, setOpen] = useState(-1); // la fila oberta
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [cover, setCover] = useState(setlist?.coverUrl || "");
  const [uploading, setUploading] = useState(false);
  const [saved, setSaved] = useState<Saved>(setlist ? "saved" : "");
  const [leaving, setLeaving] = useState(false);
  const { say, hush, notice } = useNotice();
  const coverInput = useRef<HTMLInputElement>(null), nameBox = useRef<HTMLTextAreaElement>(null), list = useRef<HTMLElement>(null);

  // ---- Desar: un darrere l'altre, perquè una setlist nova no es creï dues vegades.
  const latest = useRef({ name, songs });
  const pending = useRef(false), timer = useRef(0), job = useRef<Promise<string | null>>(Promise.resolve(setlist?.id || null));
  function flush(): Promise<string | null> {
    window.clearTimeout(timer.current);
    if (!pending.current) return job.current;
    pending.current = false;
    setSaved("saving");
    job.current = job.current.then(async (id) => {
      try {
        const res = await saveSetlistAction({ id, bandId: band?.id || null, ...latest.current });
        if (!pending.current) setSaved("saved");
        return res.id;
      } catch {
        pending.current = true;
        setSaved("error");
        return id;
      }
    });
    return job.current;
  }
  function edit(next: Partial<{ name: string; songs: Song[] }>) {
    latest.current = { ...latest.current, ...next };
    if (next.name !== undefined) setName(next.name);
    if (next.songs) setSongs(next.songs);
    pending.current = true;
    setSaved("saving");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 700);
  }
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (pending.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  const closing = useRef(false);
  async function close() {
    if (closing.current) return;
    closing.current = true;
    // Una de nova que s'ha deixat sense res no es queda enlloc, encara que ja s'hagués començat a desar.
    if (!setlist && !cover && !uploading && !latest.current.name.trim() && !latest.current.songs.some((s) => s.songId || [s.title, s.duration, s.key, s.notes].some((v) => v.trim()))) {
      window.clearTimeout(timer.current);
      pending.current = false;
      const made = await job.current;
      if (made) await deleteSetlistAction(band?.id || null, made).catch(() => {});
      return onClose(null);
    }
    const id = await flush();
    closing.current = false;
    if (pending.current) setLeaving(true); else onClose(id);
  }

  // ---- La llista
  const back = useRef<{ songs: Song[]; n: number } | null>(null); // com era abans de treure'n cap
  function change(next: Song[], at = -1) { back.current = null; hush(); setOpen(at); edit({ songs: next }); }
  const undo = (was: Song[]) => () => { back.current = null; setOpen(-1); edit({ songs: was }); };
  const order = useReorder<HTMLOListElement>(".sle-row", (from, to) => change(moved(songs, from, to), open === from ? to : -1));
  function update(i: number, patch: Partial<Song>) { edit({ songs: songs.map((s, j) => (j === i ? { ...s, ...patch } : s)) }); }
  // Una sola pulsació la treu. Si se'n treuen unes quantes seguides, «Desfés» les torna totes.
  function remove(i: number, byKey: boolean) {
    const was = back.current || { songs, n: 0 };
    was.n++;
    back.current = was;
    const next = songs.filter((_, j) => j !== i);
    setOpen(open === i ? -1 : open > i ? open - 1 : open);
    edit({ songs: next });
    say(was.n === 1 ? `${songs[i].title.trim() || "Entrada"}, fora de la setlist` : `${was.n} fora de la setlist`, undo(was.songs), () => { back.current = null; });
    if (byKey) requestAnimationFrame(() => { const all = list.current?.querySelectorAll<HTMLElement>(".sle-out"); (all?.[Math.min(i, next.length - 1)] || list.current?.querySelector<HTMLElement>(".sle-blank"))?.focus(); });
  }
  const toEnd = () => requestAnimationFrame(() => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  function add(more: LibrarySong[]) {
    if (!more.length) return;
    change(songs.concat(more.map(entryOf)));
    say(more.length === 1 ? `${more[0].title}, afegida` : `${more.length} cançons afegides`, undo(songs));
    toEnd();
  }
  function addBlank() { change(songs.concat([BLANK]), songs.length); toEnd(); }
  const byId = new Map(librarySongs.map((s) => [s.id, s]));
  // On surt cada cançó del repertori. Les entrades antigues, sense enllaç, van pel títol.
  const at = (s: LibrarySong) => songs.flatMap((e, i) => ((e.songId ? e.songId === s.id : e.title.trim().toLowerCase() === s.title.trim().toLowerCase()) ? [i + 1] : []));

  const total = songs.reduce((n, s) => n + songDurationSecs(s.duration), 0), titled = songs.filter((s) => s.title.trim());
  async function stage(i = -1) {
    const id = await flush();
    if (!id || pending.current) return say("No s'ha pogut desar. Torna-ho a provar.");
    if (onStage && !(await onStage(id).then(() => true, () => false))) return say("No s'ha pogut desar. Torna-ho a provar.");
    const here = window.location, from = placeIn(here.pathname) ? paths.home("cancons") : here.pathname + here.search;
    const song = i < 0 ? "" : String(songs.slice(0, i).filter((s) => s.title.trim()).length);
    router.push(markStage(paths.stage(id, { back: from, song }), id, { fresh: true }));
  }

  async function changeCover(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    // Una setlist nova encara no té on desar la foto: es desa ara mateix.
    if (!(await job.current)) pending.current = true;
    const id = await flush();
    let ok = false;
    if (id) {
      const fd = new FormData();
      if (band) fd.set("bandId", band.id);
      fd.set("setlistId", id);
      fd.set("file", file);
      const res = await uploadSetlistCoverAction(fd).catch(() => null);
      if (res?.ok && res.url) { setCover(res.url); ok = true; } else say(res?.error || "No s'ha pogut pujar la foto");
    } else say("No s'ha pogut pujar la foto");
    setUploading(false);
    if (ok) router.refresh();
  }

  // El nom, sencer: la casella creix.
  useLayoutEffect(() => {
    const el = nameBox.current;
    if (!el) return;
    const fit = () => { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [name]);
  // Esc tanca primer el panell i després l'editor.
  const shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(":is(.te-scrim.alone, .cf-confirm-overlay):not([data-leaving])")) shut.current(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const library = <SetlistLibrary songs={librarySongs} at={at} onAdd={add} />;
  return createPortal(
    <div className="modal-overlay me-overlay" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="me sle" role="dialog" aria-modal="true" aria-label="Editor de la setlist">
        <header className="me-top">
          <button type="button" className="me-round me-back" aria-label="Tanca l'editor" title="Tanca" onClick={close}><Icon name={roomy ? "x" : "back"} size={21} /></button>
          <button type="button" className="me-photo" aria-label="Canvia la foto de la setlist" title="Canvia la foto" disabled={uploading} onClick={() => coverInput.current?.click()}>
            {cover ? <img src={cover} alt="" /> : <Icon name="music" size={20} />}
            <i>{uploading ? <span className="me-spin" /> : <Icon name="camera" size={12} />}</i>
          </button>
          <input ref={coverInput} type="file" hidden accept="image/*" onChange={changeCover} />
          <div className="me-title">
            <textarea ref={nameBox} className="me-name" rows={1} placeholder="Nom de la setlist" aria-label="Nom de la setlist" enterKeyHint="done" value={name}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} onChange={(e) => edit({ name: e.target.value.replace(/\s*\n\s*/g, " ") })} />
            <p>
              <span>{plural(titled.length)}</span>
              {total > 0 && <span>{formatTotalDuration(total)}</span>}
              {saved === "error" ? <button type="button" className="me-retry" onClick={flush}><Icon name="alert" size={14} />No s&apos;ha desat. Torna-hi</button>
                : saved && <span className="me-saved" role="status">{saved === "saving" ? "Desant…" : <><Icon name="check" size={14} />Desat</>}</span>}
            </p>
          </div>
          <button type="button" className="me-btn main sle-stage" title="Obre el mode escenari" aria-label="Escenari" disabled={!titled.length} onClick={() => stage()}><Icon name="play" size={17} /><span>Escenari</span></button>
        </header>
        <div className={"sle-body" + (two ? " two" : "")}>
          <section ref={list} className="sle-list" aria-label="Cançons de la setlist">
            <ol ref={order.list} className={"sle-rows" + (order.dragging ? " dragging" : "")}>
              {order.slot && <li className="sle-slot" style={order.slot} aria-hidden="true" />}
              {songs.map((s, i) => {
                const on = open === i, out = !s.songId || !byId.has(s.songId), title = s.title.trim() || "Sense títol";
                return (
                  <li key={i} className={"sle-row" + (on ? " on" : "") + (order.lifted(i) ? " lifted" : "")} style={order.style(i)}>
                    <button type="button" className="sle-grip" {...order.grip(i, title)}><GripIcon /></button>
                    <button type="button" className="sle-song" aria-expanded={on} onClick={() => setOpen(on ? -1 : i)}>
                      <span className="sle-n">{i + 1}</span>
                      <span className="sle-t"><b>{title}</b>{s.notes && !on && <small>{s.notes}</small>}</span>
                      <span className="sle-d">{s.duration}</span>
                    </button>
                    <button type="button" className="sle-out" aria-label={`Treu ${title} de la setlist`} title="Treu-la de la setlist" onClick={(e) => remove(i, !e.detail)}><i><Icon name="minus" size={17} /></i></button>
                    {on && (
                      <div className="sle-edit">
                        {out && (
                          <div className="sle-two">
                            <label>Títol<input className="me-field" value={s.title} placeholder="Presentació, discurs…" autoFocus={!s.title} onChange={(e) => update(i, { title: e.target.value })} /></label>
                            <label>Durada<input className="me-field" value={s.duration} placeholder="2:00" onChange={(e) => update(i, { duration: e.target.value })} /></label>
                          </div>
                        )}
                        <label>Comentari<input className="me-field" value={s.notes} placeholder="Solo llarg, enllaça amb la següent…" onChange={(e) => update(i, { notes: e.target.value })} /></label>
                        <button type="button" className="me-btn soft" disabled={!s.title.trim()} onClick={() => stage(i)}><Icon name="play" size={16} />Obre-la</button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            {!songs.length && <p className="me-empty"><Icon name="music" size={30} />Encara no hi ha cap cançó</p>}
            <button type="button" className="me-btn soft wide sle-blank" onClick={addBlank}><Icon name="plus" size={18} />Entrada fora del repertori</button>
          </section>
          {two ? <section className="sle-side" aria-label="Repertori"><h2>Repertori</h2>{library}</section>
            : <button type="button" className="me-btn main sle-fab" onClick={() => { setPicked([]); setAdding(true); }}><Icon name="plus" size={20} />Afegeix cançons</button>}
        </div>
        {notice}
      </div>
      {adding && !two && (
        <Sheet title="Afegeix cançons" sub="Toca totes les que vulguis" tall alone onClose={() => setAdding(false)}>
          <div className="me sle-pick">
            <SetlistLibrary songs={librarySongs} at={at} picked={picked} onPick={setPicked} onAdd={add} />
            <div className="sle-foot">
              <button type="button" className="me-btn main wide" disabled={!picked.length} onClick={() => { setAdding(false); add(picked.flatMap((id) => byId.get(id) || [])); }}>
                <Icon name="plus" size={18} />{picked.length ? `Afegeix-ne ${picked.length}` : "Afegeix"}
              </button>
            </div>
          </div>
        </Sheet>
      )}
      {leaving && (
        <ConfirmDialog title="Els últims canvis no s'han desat" message="Comprova la connexió i torna-ho a provar." confirmLabel="Surt sense desar" cancelLabel="Continua editant"
          onCancel={() => setLeaving(false)} onConfirm={() => { pending.current = false; void job.current.then(onClose); }} />
      )}
    </div>,
    document.body
  );
}
