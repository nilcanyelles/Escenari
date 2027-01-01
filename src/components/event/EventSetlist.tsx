"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Dropdown from "@/components/Dropdown";
import Icon from "@/components/Icon";
import SetlistCard, { songCount } from "@/components/SetlistCard";
import type SetlistEditor from "@/components/SetlistEditor";
import { useEditAction, type EventCtx } from "@/components/event/EventScreen";
import { getSetlistSongsAction, setConcertMaterialAction } from "@/app/(app)/grup/material-actions";
import type { Song } from "@/lib/songs";
import { markStage, useStageReturn } from "@/lib/stage-return";
import { paths } from "@/lib/paths";

const NEW = "+nova", NONE = "-cap";
type Making = { Editor: typeof SetlistEditor; songs: Song[] };

// La setlist d'un esdeveniment. Tocar-la en desplega les cançons. Qui en porta les setlists
// la canvia tocant-la dos cops; els altres només la veuen. Triar-ne una altra, treure-la o fer-ne una de nova només canvia
// quina té l'esdeveniment: les setlists del grup es queden com estaven.
export function useEventSetlist(ctx: EventCtx, title: string) {
  const { data, saved, fail, done } = ctx, router = useRouter(), { setlist, setlists, can, concert: c, band } = data;
  const [busy, setBusy] = useState(false), [open, setOpen] = useState(false), [making, setMaking] = useState<Making | null>(null);
  useStageReturn();

  async function put(id: string | null, undo?: string | null) {
    setBusy(true);
    try {
      await setConcertMaterialAction(c.id, "setlist", id);
      done(id ? "Setlist canviada" : "Setlist treta", undo === undefined ? undefined : () => { void put(undo); });
      router.refresh();
    } catch { fail("No s'ha pogut canviar la setlist. Torna-ho a provar."); }
    setBusy(false);
  }
  async function pick(v: string) {
    if (v === NEW) {
      setBusy(true);
      try {
        const [m, songs] = await Promise.all([import("@/components/SetlistEditor"), getSetlistSongsAction(c.bandId)]);
        setMaking({ Editor: m.default, songs });
      } catch { fail("No s'ha pogut obrir. Torna-ho a provar."); }
      setBusy(false);
      return;
    }
    const id = v === NONE ? null : v, was = setlist?.id || null;
    if (id !== was) await put(id, was);
  }
  const canPick = can.setlists && !!band && !saved, [picking, setPicking] = useState(false), hit = useRef<HTMLButtonElement>(null);
  const change = () => { if (!busy) setPicking(true); };
  useEditAction(ctx, "setlist", canPick && setlist ? change : null);
  const choose = (look?: string, label?: ReactNode) => (
    <Dropdown className={look} label={label} disabled={busy} reveal opened={setlist ? picking : undefined} onClose={() => { setPicking(false); hit.current?.focus({ preventScroll: true }); }} value={setlist?.id || ""} onChange={(e) => { void pick(e.target.value); }}>
      {setlists.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      {setlist && <option value={NONE} className="quiet"><Icon name="x" size={15} />Treu la setlist</option>}
      <option value={NEW} className="new"><Icon name="plus" size={15} />Nova setlist</option>
    </Dropdown>
  );

  const editor = making && band && (
    <making.Editor band={band} setlist={null} librarySongs={making.songs}
      onStage={(id) => setConcertMaterialAction(c.id, "setlist", id)}
      onClose={(id) => { setMaking(null); if (id) void put(id, setlist?.id || null); }} />
  );
  if (!setlist) return {
    card: null, editor,
    empty: canPick ? <div key="setlist" className="es-fill-pick">{choose("es-fill", <><Icon name="plus" size={17} />{title === "Setlist" ? "Afegeix la setlist" : "Afegeix què s'assaja"}</>)}</div> : null,
  };

  const n = setlist.songs.length, stage = paths.stage(setlist.id, { concert: c.id });
  const card = (
    <section key="setlist" className="es-setlist" aria-label={title} data-edit={canPick ? "setlist" : undefined} style={{ "--hue": 290 } as CSSProperties}>
      <SetlistCard id={setlist.id} name={setlist.name} cover={setlist.cover} token={setlist.token}
        count={<small>{songCount(n)}</small>}
        hit={(n > 0 || canPick) && <button ref={hit} type="button" className="gr-hit" data-help="esdeveniment-setlist" data-through="" data-idle={n ? undefined : ""} aria-expanded={n ? open : undefined} aria-haspopup={canPick && !n ? "menu" : undefined}
          aria-label={n ? `${setlist.name}: ${open ? "amaga les cançons" : "mostra les cançons"}` : setlist.name} title={canPick ? "Fes doble clic per canviar de setlist" : undefined}
          onClick={() => { if (n) setOpen(!open); }} onKeyDown={(e) => { if (e.key === "ArrowDown" && canPick) { e.preventDefault(); setPicking(true); } }} />}
        onStage={saved ? undefined : () => router.push(markStage(stage, setlist.id))}
        below={open && n > 0 && <ol className="es-setsongs">{setlist.songs.map((s, i) => <li key={i}><i>{i + 1}</i><span>{s}</span></li>)}</ol>} />
      {canPick && <button type="button" className="es-key" onClick={change}>Canvia de setlist</button>}
      {canPick && choose()}
    </section>
  );
  return { card, editor, empty: null };
}
