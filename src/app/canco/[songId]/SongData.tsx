"use client";

import { useRef, useState } from "react";
import BandLogo from "@/components/BandLogo";
import Icon from "@/components/Icon";
import { tagColors } from "@/lib/tags";
import { normalize } from "@/lib/text";
import type { SongForm } from "./SongStudio";

const same = (a: string, b: string) => normalize(a.trim()) === normalize(b.trim());
export const withTag = (tags: string[], t: string) => (!t.trim() || tags.some((x) => same(x, t)) ? tags : [...tags, t.trim()]);

// Les dades d'una cançó: el que es veu a les llistes i a dalt de la partitura.
export default function SongData({ form, onForm, tags, onTags, tagText, onTagText, known, logo, color, looking, onLookup, onCover }: {
  form: SongForm; onForm: (part: Partial<SongForm>) => void;
  tags: string[]; onTags: (tags: string[]) => void; tagText: string; onTagText: (t: string) => void;
  known: string[]; // les etiquetes que ja es fan servir en altres cançons
  logo: string; color: string; looking: boolean; onLookup: () => void; onCover: (f: File) => Promise<void>;
}) {
  const cover = useRef<HTMLInputElement>(null), [uploading, setUploading] = useState(false);
  const more = known.filter((t) => !tags.some((x) => same(x, t)) && normalize(t).includes(normalize(tagText.trim()))).slice(0, 6);
  const look = (t: string) => { const c = tagColors(t); return { background: c.bg, color: c.color }; };
  return (
    <div className="cs-data">
      <div className="cs-lead">
        <button type="button" className="me-photo cs-cover" aria-label="Canvia la portada" title="Canvia la portada" disabled={uploading} onClick={() => cover.current?.click()}
          style={!form.coverUrl && !logo ? { background: `linear-gradient(135deg, ${color}, #17141f)`, color: "white" } : undefined}>
          {uploading ? <span className="me-spin" /> : form.coverUrl || logo ? <BandLogo cover={form.coverUrl} src={logo} alt="" /> : <Icon name="music" size={32} />}
          <i><Icon name="camera" size={13} /></i>
        </button>
        <input ref={cover} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setUploading(true); await onCover(f); setUploading(false); }} />
        <div className="cs-names">
          <label>Títol<input className="me-field" value={form.title} placeholder="Títol de la cançó" onChange={(e) => onForm({ title: e.target.value })} /></label>
          <label>Artista<input className="me-field" value={form.artist} onChange={(e) => onForm({ artist: e.target.value })} /></label>
        </div>
      </div>
      <button type="button" className="me-btn soft wide" disabled={looking} title="Busca l'artista, la portada, la durada, el tempo i la lletra" onClick={onLookup}>
        {looking ? <><span className="me-spin" />Cercant…</> : <><Icon name="sparkles" size={18} />Autocompleta</>}
      </button>
      <div className="cs-three">
        <label>BPM<input className="me-field" inputMode="numeric" placeholder="96" value={form.tempo} onChange={(e) => onForm({ tempo: e.target.value.replace(/\D/g, "").slice(0, 3) })} /></label>
        <label>To<input className="me-field" placeholder="Am" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={form.songKey} onChange={(e) => onForm({ songKey: e.target.value })} /></label>
        <label>Durada<input className="me-field" placeholder="3:45" value={form.duration} onChange={(e) => onForm({ duration: e.target.value })} /></label>
      </div>
      <div className="cs-tags" role="group" aria-label="Etiquetes">
        <span>Etiquetes</span>
        <div className="me-tags">
          {tags.map((t) => <button key={t} type="button" className="me-tag big" style={look(t)} aria-label={`Treu l'etiqueta ${t}`} title="Treu l'etiqueta" onClick={() => onTags(tags.filter((x) => x !== t))}>{t}<Icon name="x" size={14} /></button>)}
          <input className="me-field" value={tagText} placeholder="+ Etiqueta" aria-label="Afegeix una etiqueta" enterKeyHint="done" onChange={(e) => onTagText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); onTags(withTag(tags, tagText)); onTagText(""); } }} />
        </div>
        {more.length > 0 && <div className="me-tags cs-more">{more.map((t) => <button key={t} type="button" className="me-tag big" style={look(t)} title="Afegeix l'etiqueta" onClick={() => { onTags(withTag(tags, t)); onTagText(""); }}><Icon name="plus" size={14} />{t}</button>)}</div>}
      </div>
      <label>Notes<textarea className="me-field" rows={3} value={form.notes} onChange={(e) => onForm({ notes: e.target.value })} /></label>
    </div>
  );
}
