"use client";

import type { ReactNode } from "react";
import Icon from "@/components/Icon";
import { GsBtn } from "@/components/GroupParts";
import { paths } from "@/lib/paths";

export const songCount = (n: number) => `${n} ${n === 1 ? "cançó" : "cançons"}`;

// La bombolla d'una setlist, a Cançons del grup i dins d'un esdeveniment: el nom, quantes
// cançons té i, a la dreta, el PDF i el mode escenari. «hit», el que obre tota la bombolla;
// «more», els altres botons; «below», el que surt a sota.
export default function SetlistCard({ id, name, cover, title, count, token, onStage, hit, print, more, below }: {
  id: string; name: string; cover?: string; title?: ReactNode; count: ReactNode; token: string;
  onStage?: () => void; // sense, no hi ha botons (la còpia sense cobertura)
  hit?: ReactNode; print?: ReactNode; more?: ReactNode; below?: ReactNode;
}) {
  return (
    <div data-stage={id} className="gs-card gs-doc gs-setlist">
      {hit}
      {cover ? <img className="gs-cover" src={cover} alt="" /> : <span className="gr-ic"><Icon name="music" /></span>}
      <div className="gs-t">
        {title || <b>{name}</b>}
        {count}
      </div>
      {onStage && (
        <div className="gs-end">
          <button type="button" className="gs-ghost" title="Obre el PDF" aria-label={`Obre el PDF de ${name}`} onClick={() => window.open(window.location.origin + paths.links.pdf(token), "_blank")}><Icon name="file" /></button>
          {print}
          <GsBtn icon="play" label="Mode escenari: les lletres a pantalla completa" look="tint" data-help="setlist-escenari" onClick={onStage} />
          {more}
        </div>
      )}
      {below}
    </div>
  );
}
