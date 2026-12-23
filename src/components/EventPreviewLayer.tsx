"use client";

import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import BackLink from "@/components/BackLink";
import { CONCERT_TABS, cancelEventPreview, clearEventPreview, getEventPreview, subscribeEventPreview } from "@/lib/event-preview";
import EventHead, { EventPills } from "@/components/EventHead";
import { bandColor } from "@/lib/tags";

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
  return (
    <div className="route-modal-overlay event-preview" onClick={(ev) => { if (ev.target === ev.currentTarget) cancelEventPreview(); }}>
      <div className="route-modal-panel" role="dialog" aria-modal="true" aria-busy="true" aria-label="S'està obrint l'esdeveniment">
        <div className="glow concert-detail" style={{ ["--band-accent" as string]: accent }}>
          <div className="glow-blooms" aria-hidden="true"></div>
          <div className="cd-topbar">
            <BackLink onClick={cancelEventPreview}>{isArtist ? "Concerts" : undefined}</BackLink>
          </div>
          {/* La mateixa capçalera que la fitxa, vingui d'on vingui. */}
          <EventHead city={e.city} venue={e.venue} kind={e.kind} bandName={e.bandName} date={e.date} sub={e.festaEntitat} beside={<EventPills where="cd-kind-desk" kind={e.kind} status={e.status} />}>
            <EventPills where="cd-kind-mob" kind={e.kind} status={e.status} />
          </EventHead>
          {isArtist ? <span className="ep-bone" style={{ width: 320, height: 38 }}></span> : (
            <div className="cd-tabs" aria-hidden="true">
              {CONCERT_TABS.map(([k, label], i) => <span key={k} className={"cd-tab" + (i === 0 ? " active" : "")}>{label}</span>)}
            </div>
          )}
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
