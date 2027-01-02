"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import BackLink from "@/components/BackLink";
import { cancelEventPreview, clearEventPreview, formTabs, getEventPreview, subscribeEventPreview } from "@/lib/event-preview";
import EventHead, { EventPills } from "@/components/EventHead";
import Icon from "@/components/Icon";
import { EventTabs, EventTop } from "@/components/event/EventTop";
import { eventTabs } from "@/lib/event-screen";
import { today } from "@/lib/format";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { bandColor } from "@/lib/tags";
import { samePage } from "@/lib/paths";

// Finestra provisional d'un esdeveniment (o del seu formulari) mentre la de debò
// ve de camí (vegeu lib/event-preview.ts). Té la mateixa mida i capçalera que
// la definitiva, perquè en substituir-la només s'omplin els buits.
export default function EventPreviewLayer({ bands, isArtist }: { bands?: { id: string; color1: string }[]; isArtist: boolean }) {
  const pathname = usePathname();
  const e = useSyncExternalStore(subscribeEventPreview, getEventPreview, () => null);
  // Ja s'ha canviat de pantalla (la fitxa ha arribat, o s'ha anat a un
  // altre lloc): la provisional desapareix en el mateix instant.
  const visible = !!e && samePage(e.from, pathname);

  useIsomorphicLayoutEffect(() => { if (e && !visible) clearEventPreview(); }, [e, visible]);
  useEffect(() => {
    if (!visible) return;
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") cancelEventPreview(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible]);

  if (!e || !visible) return null;
  return (
    <div className="route-modal-overlay event-preview">
      <div className="route-modal-panel" role="dialog" aria-modal="true" aria-busy="true" aria-label="S'està obrint l'esdeveniment">
        {e.href.endsWith("/editar") ? <Form e={e} accent={bands?.find((b) => b.id === e.bandId)?.color1 || (isArtist ? "#8b7bff" : bandColor(e.bandId).color)} /> : <Screen e={e} />}
      </div>
    </div>
  );
}

type Opening = NonNullable<ReturnType<typeof getEventPreview>>;

// La pantalla de l'esdeveniment: la mateixa capçalera i les mateixes pestanyes.
function Screen({ e }: { e: Opening }) {
  const tabs = eventTabs(e.kind);
  return (
    <div className="es">
      <EventTop e={e} today={today()} back={<button type="button" className="es-round" aria-label="Torna" onClick={cancelEventPreview}><Icon name="back" size={20} /></button>} />
      <div className="es-tabs-w"><EventTabs tabs={tabs} current={tabs[0]} /></div>
      <div className="es-body es-stack" aria-hidden="true">
        {[3, 2, 2].map((n, i) => (
          <div key={i} className="es-box ep-panel">
            <span className="ep-bone" style={{ width: 120, height: 14 }}></span>
            {Array.from({ length: n }, (_, k) => <span key={k} className="ep-bone" style={{ height: 34 }}></span>)}
          </div>
        ))}
      </div>
    </div>
  );
}

// El formulari.
function Form({ e, accent }: { e: Opening; accent: string }) {
  return (
    <div className="glow concert-detail" style={{ ["--band-accent" as string]: accent }}>
      <div className="glow-blooms" aria-hidden="true"></div>
      <div className="cd-topbar">
        <BackLink onClick={cancelEventPreview} />
      </div>
      <EventHead city={e.city} venue={e.venue} kind={e.kind} bandName={e.bandName} date={e.date} longDate sub={e.festaEntitat} beside={<EventPills where="cd-kind-desk" kind={e.kind} status={e.status} />}>
        <EventPills where="cd-kind-mob" kind={e.kind} status={e.status} />
      </EventHead>
      <div className="cd-tabs" aria-hidden="true">
        {formTabs(!e.noMoney).map(([k, label]) => <span key={k} className={"cd-tab" + (k === (e.tab || "info") ? " active" : "")}>{label}</span>)}
      </div>
      {[2, 4].map((n) => (
        <div key={n} className="panel cd-section ep-panel" aria-hidden="true">
          <span className="ep-bone" style={{ width: 120, height: 14 }}></span>
          <div className="ep-fields">{Array.from({ length: n }, (_, i) => <span key={i} className="ep-bone" style={{ height: 40 }}></span>)}</div>
        </div>
      ))}
    </div>
  );
}
