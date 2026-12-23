"use client";

import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import BackLink from "@/components/BackLink";
import { CONCERT_TABS, cancelEventPreview, clearEventPreview, getEventPreview, subscribeEventPreview } from "@/lib/event-preview";
import { capitalize, formatConcertTime, formatDateFull, formatDateWeekdayAbbr, statusColors } from "@/lib/format";
import { bandColor } from "@/lib/tags";

// Noms dels tipus (els mateixos que KIND_META de CalendariView, sense
// carregar aquell component a totes les pàgines).
const KIND_LABEL: Record<string, string> = { bolo: "Bolo", assaig: "Assaig", reunio: "Reunió", premsa: "Premsa", altre: "Altre" };

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Finestra provisional d'un esdeveniment mentre la fitxa de debò ve de camí
// (vegeu lib/event-preview.ts). Té la mateixa mida i capçalera que la
// definitiva, perquè en substituir-la només s'omplin els buits.
export default function EventPreviewLayer({ bands, isArtist }: { bands?: { id: string; color1: string }[]; isArtist: boolean }) {
  const pathname = usePathname();
  const e = useSyncExternalStore(subscribeEventPreview, getEventPreview, () => null);
  // Ja s'ha canviat de pantalla (la fitxa ha arribat, o s'ha anat a un
  // altre lloc): la provisional desapareix en el mateix instant.
  const visible = !!e && e.from === pathname;

  useIsomorphicLayoutEffect(() => { if (e && !visible) clearEventPreview(); }, [e, visible]);
  useEffect(() => {
    if (!visible) return;
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") cancelEventPreview(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible]);

  if (!e || !visible) return null;
  const accent = bands?.find((b) => b.id === e.bandId)?.color1 || (isArtist ? "#8b7bff" : bandColor(e.bandId).color);
  const sc = statusColors(e.status);
  const kind = e.kind || "bolo";
  const kindLabel = KIND_LABEL[kind] || "Esdeveniment";
  const cityShort = (e.city || "").split(",")[0].trim();
  return (
    <div className="route-modal-overlay event-preview" onClick={(ev) => { if (ev.target === ev.currentTarget) cancelEventPreview(); }}>
      <div className="route-modal-panel" role="dialog" aria-modal="true" aria-busy="true" aria-label="S'està obrint l'esdeveniment">
        <div className="glow concert-detail" style={{ ["--band-accent" as string]: accent }}>
          <div className="glow-blooms" aria-hidden="true"></div>
          <div className="cd-topbar">
            <BackLink onClick={cancelEventPreview}>{isArtist ? "Concerts" : undefined}</BackLink>
          </div>
          {isArtist ? (<>
          <div className="cd-poster">
            <div className="cd-poster-glow" aria-hidden="true"></div>
            <div className="cd-poster-kicker">{e.bandName}</div>
            <div className="cd-poster-subtitle">{e.festaEntitat || (kind === "bolo" ? "concert" : kind === "reunio" ? "reunió" : kind)}</div>
            {e.city && <div className="cd-poster-title">{e.city.split(",")[0]}</div>}
            {e.venue && (
              <div className="cd-poster-place">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                {e.venue}
              </div>
            )}
            <div className="cd-poster-date">{capitalize(formatDateFull(e.date))}{e.exactTime ? ` — ${e.exactTime}` : e.time ? ` — ${formatConcertTime(e.time)}` : ""}</div>
            <div className="cd-poster-foot">
              <span className="badge" style={{ background: sc.bg, color: sc.color }}>{e.status}</span>
              <span className="ep-bone" style={{ width: 260, height: 34 }}></span>
            </div>
          </div>
          <span className="ep-bone" style={{ width: 320, height: 38, marginBottom: 16 }}></span>
          </>) : (<>
          {/* La mateixa capçalera de formulari que la fitxa (ConcertDetailView). */}
          <div className="cd-head">
            <div className="cd-head-main">
              <div className="cd-head-line">
                <h1 className="cd-head-title">{cityShort || e.venue || kindLabel}</h1>
                <span className="cd-head-band">{e.bandName}</span>
                {e.date && <span className="cd-head-band">{formatDateWeekdayAbbr(e.date)}</span>}
              </div>
              {e.festaEntitat && <div className="cd-head-sub">{e.festaEntitat}</div>}
            </div>
            <div className="cd-head-actions"><span className="ep-bone" style={{ width: 150, height: 32 }}></span></div>
          </div>
          <div className="cd-tabs" aria-hidden="true">
            {CONCERT_TABS.map(([k, label], i) => <span key={k} className={"cd-tab" + (i === 0 ? " active" : "")}>{label}</span>)}
          </div>
          </>)}
          {[2, 4].map((n) => (
            <div key={n} className="panel cd-section ep-panel" aria-hidden="true">
              <span className="ep-bone" style={{ width: 120, height: 14 }}></span>
              <div className="ep-fields">{Array.from({ length: n }, (_, i) => <span key={i} className="ep-bone" style={{ height: 40 }}></span>)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
