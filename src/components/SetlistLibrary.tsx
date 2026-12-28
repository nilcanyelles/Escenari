"use client";

import { useState } from "react";
import Icon from "@/components/Icon";
import type { Song as LibrarySong } from "@/lib/songs";
import { tagColors, uniqueTags } from "@/lib/tags";
import { normalize } from "@/lib/text";

const orders = (n: number[]) => n.map((x) => `la ${x}`).join(" i ");

// El repertori al costat (o al panell) de la setlist: primer les cançons que encara no hi són i
// després les que ja hi són, que es poden repetir. A la columna, tocar-ne una l'afegeix; al
// panell (`onPick`) se'n trien unes quantes i s'afegeixen totes de cop.
export default function SetlistLibrary({ songs, at, picked, onPick, onAdd }: {
  songs: LibrarySong[];
  at: (s: LibrarySong) => number[]; // a quins números de la setlist surt
  picked?: string[];
  onPick?: (ids: string[]) => void;
  onAdd: (songs: LibrarySong[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [again, setAgain] = useState(""); // la que ja hi és i s'ha tocat
  const q = normalize(search.trim()), all = uniqueTags(songs);
  const shown = songs
    .filter((s) => !tags.length || s.tags.some((t) => tags.includes(t)))
    .filter((s) => !q || [s.title, s.artist, ...s.tags].some((x) => normalize(x).includes(q)));
  const missing = shown.filter((s) => !at(s).length), there = shown.filter((s) => at(s).length);
  const free = missing.filter((s) => !picked?.includes(s.id));

  function tap(s: LibrarySong) {
    if (onPick && picked) return onPick(picked.includes(s.id) ? picked.filter((x) => x !== s.id) : [...picked, s.id]);
    if (at(s).length) return setAgain(again === s.id ? "" : s.id);
    onAdd([s]);
  }
  const row = (s: LibrarySong) => {
    const n = at(s), on = !!picked?.includes(s.id);
    return (
      <li key={s.id} className={(n.length ? "there" : "") + (on ? " on" : "")}>
        <button type="button" className="sle-add" aria-pressed={picked ? on : undefined} aria-expanded={!picked && n.length ? again === s.id : undefined} title={picked || n.length ? undefined : "Afegeix-la"} onClick={() => tap(s)}>
          <i className="sle-mark">{on || (n.length && !picked) ? <Icon name="check" size={17} /> : picked ? null : <Icon name="plus" size={18} />}</i>
          <span className="sle-t">
            <b>{s.title}</b>
            <small>
              {n.length > 0 && <em>Ja hi és: {orders(n)}</em>}
              {on && n.length > 0 && <em className="twice">Sortirà un altre cop</em>}
              {s.tags.map((t) => { const c = tagColors(t); return <span key={t} className="me-tag" style={{ background: c.bg, color: c.color }}>{t}</span>; })}
            </small>
          </span>
          <span className="sle-d">{s.duration}</span>
        </button>
        {again === s.id && !picked && n.length > 0 && (
          <button type="button" className="me-btn soft" onClick={() => { setAgain(""); onAdd([s]); }}><Icon name="copy" size={17} />Afegeix-la un altre cop</button>
        )}
      </li>
    );
  };

  if (!songs.length) return <p className="me-empty"><Icon name="music" size={28} />Encara no hi ha cap cançó al repertori</p>;
  return (
    <>
      <div className="sle-find">
        <label className="me-find"><Icon name="search" size={18} /><input type="search" placeholder="Cerca una cançó" aria-label="Cerca una cançó" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        {all.length > 0 && (
          <div className="me-tags">
            {all.map((t) => {
              const c = tagColors(t), on = tags.includes(t);
              return <button key={t} type="button" className="me-tag big" aria-pressed={on} style={{ background: c.bg, color: c.color }} onClick={() => setTags(on ? tags.filter((x) => x !== t) : [...tags, t])}>{t}</button>;
            })}
          </div>
        )}
      </div>
      {onPick && picked && free.length > 1 && (
        <button type="button" className="me-btn soft wide" onClick={() => onPick([...picked, ...free.map((s) => s.id)])}><Icon name="check" size={18} />Tria-les totes ({free.length})</button>
      )}
      {!shown.length && <p className="me-empty">Cap cançó coincideix amb la cerca</p>}
      {missing.length > 0 && <ul className="sle-lib">{missing.map(row)}</ul>}
      {!onPick && missing.length > 1 && (
        <button type="button" className="me-btn soft wide" onClick={() => onAdd(missing)}><Icon name="plus" size={18} />Afegeix-les totes ({missing.length})</button>
      )}
      {there.length > 0 && <><h3 className="sle-there">Ja hi són</h3><ul className="sle-lib">{there.map(row)}</ul></>}
    </>
  );
}
