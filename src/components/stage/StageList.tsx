"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import Icon from "@/components/Icon";
import type { PerformSong } from "@/lib/perform-song";
import { hasVoice } from "@/lib/stage-voices";

// Les cançons de la setlist, al menú inicial i a la llista del visor: les destacades a dalt,
// sense canviar-ne l'ordre ni el número. Sota el títol, el comentari que s'hi hagi escrit. Les
// que no tenen la veu triada surten més grises.
export default function StageList({ songs, voice, active = -1, starred, onStar, onOpen }: {
  songs: PerformSong[]; voice: string; active?: number;
  starred: Record<string, boolean>; onStar?: (title: string) => void;
  onOpen: (i: number) => void;
}) {
  const rows = useRef<Map<number, HTMLLIElement>>(new Map()), before = useRef<Map<number, number>>(new Map());
  const order = useMemo(() => songs.map((s, i) => ({ s, i })).sort((a, b) => Number(!!starred[b.s.title]) - Number(!!starred[a.s.title]) || a.i - b.i), [songs, starred]);
  // En destacar-ne una, puja a dalt davant dels ulls.
  useLayoutEffect(() => {
    const was = before.current;
    if (!was.size || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    rows.current.forEach((el, i) => {
      const y = was.get(i), dy = y === undefined ? 0 : y - el.offsetTop;
      if (Math.abs(dy) > 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" });
    });
    before.current = new Map();
  }, [order]);
  useLayoutEffect(() => { rows.current.get(active)?.scrollIntoView({ block: "center", behavior: "instant" }); }, [active]);

  return (
    <ol className="stg-songs">
      {order.map(({ s, i }) => {
        const star = !!starred[s.title];
        return (
          <li key={i} ref={(el) => { if (el) rows.current.set(i, el); else rows.current.delete(i); }} className={[i === active && "on", !hasVoice(s, voice) && "faint"].filter(Boolean).join(" ")}>
            <button type="button" className="stg-song" aria-current={i === active || undefined} onClick={() => onOpen(i)}>
              <span className="stg-num">{i + 1}</span>
              <span className="stg-name"><b>{s.title}</b>{s.notes && <small>{s.notes}</small>}</span>
              {s.duration && <span className="stg-dur">{s.duration}</span>}
            </button>
            {onStar ? (
              <button type="button" className="stg-star" aria-pressed={star} aria-label={`Destaca ${s.title}`} title={star ? "Treu-la de les destacades" : "Destaca aquesta cançó"}
                onClick={() => { before.current = new Map([...rows.current].map(([n, el]) => [n, el.offsetTop])); onStar(s.title); }}><Icon name="star" size={20} /></button>
            ) : star && <span className="stg-star" title="Destacada" aria-label="Destacada"><Icon name="star" size={20} /></span>}
          </li>
        );
      })}
    </ol>
  );
}
