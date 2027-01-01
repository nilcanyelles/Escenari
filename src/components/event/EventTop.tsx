"use client";

import type { CSSProperties, ReactNode, RefObject } from "react";
import Icon from "@/components/Icon";
import { EVENT_TABS, KINDS, eventHead, eventTitle, type EventTab } from "@/lib/event-screen";
import { WEEKDAY_FULL, capitalize, daysBetween, formatConcertTimePhrase, formatDateHead, statusColors } from "@/lib/format";
import type { Concert } from "@/lib/types";
import { shownHour } from "@/lib/event-hour";
import { dayPending } from "@/lib/route-sheet";

// La capçalera de la pantalla d'un esdeveniment i les pestanyes. La mateixa
// mentre es carrega (EventPreviewLayer), perquè res no es mogui en arribar.

export type TopEvent = Pick<Concert, "bandName" | "date" | "time" | "city" | "venue" | "festaEntitat"> & { status: string; kind?: string; exactTime?: string; routeSheet?: unknown; hour?: string; dayPending?: boolean };

const weekday = (date: string) => { const [y, m, d] = date.split("-").map(Number); return new Date(y, m - 1, d).getDay(); };

// «Dissabte, 23:00 · Vallserena»
export function eventLine(e: TopEvent): string {
  const hour = e.hour ?? shownHour(e), when = `${WEEKDAY_FULL[weekday(e.date)]}${hour ? `, ${hour}` : e.time ? `, ${formatConcertTimePhrase(e.time)}` : ""}`;
  return [when, eventTitle(e).where].filter(Boolean).join(" · ");
}

function daysLeft(date: string, today: string): string {
  const n = daysBetween(today, date);
  return n < 0 ? "" : n === 0 ? "És avui" : n === 1 ? "És demà" : `Falten ${n} dies`;
}

// «zone»: tocar-la dos cops n'edita les dades; «keyEdit», el mateix per a qui va amb teclat o lector.
// «pickDay»: si encara no se n'ha triat el dia, on es tria. «state» i «shown»: l'estat i si és publicat, per a qui els pot canviar.
export function EventTop({ e, today, back, tools, zone, keyEdit, pickDay, state, shown, children }: { e: TopEvent; today: string; back: ReactNode; tools?: ReactNode; zone?: object; keyEdit?: ReactNode; pickDay?: ReactNode; state?: ReactNode; shown?: ReactNode; children?: ReactNode }) {
  const { town, title } = eventHead(e), kind = KINDS[e.kind || "bolo"] || KINDS.altre, status = statusColors(e.status);
  const noDay = e.dayPending ?? dayPending(e), left = e.status === "cancel·lat" || noDay ? "" : daysLeft(e.date, today);
  return (
    <header className="es-top" {...zone}>
      <div className="es-top-row">{back}<span className="grow">{e.bandName}</span>{keyEdit}{tools}</div>
      <div className="es-who" data-help={zone && "esdeveniment-edita"}>
        <div>
          <h1>{town}</h1>
          {title && <p className="es-name">{title}</p>}
          {!noDay ? <p>{formatDateHead(e.date)}</p> : pickDay || <p>Dia per decidir</p>}
          <div className="es-pills">
            <span className="es-pill" style={{ color: kind.color, background: kind.soft }}>{kind.label}</span>
            {state || <span className="es-pill" style={{ color: status.color, background: status.bg }}>{e.status === "confirmat" && <Icon name="check" size={14} />}{capitalize(e.status)}</span>}
            {left && <span className="es-pill">{left}</span>}
            {shown}
          </div>
        </div>
      </div>
      {children && <div className="es-top-side" data-noedit="">{children}</div>}
    </header>
  );
}

// Les marques de l'ajuda guiada (data-help) de cada pestanya.
const helpOf: Record<EventTab, string> = { informacio: "esdeveniment-informacio", ubicacions: "esdeveniment-ubicacions", convocatoria: "esdeveniment-convocatoria", balanc: "esdeveniment-balanc" };

// Les pestanyes, només amb icones: el nom surt en passar-hi el ratolí.
// «news»: les que tenen alguna cosa per mirar, amb un punt. La ratlla de sota és una sola peça
// que va d'una a l'altra; mentre es mou, la porta usePanes (--at, on és; --a, quant ho és cada una).
export function EventTabs({ tabs, current, onPick, news = {}, bar }: { bar?: RefObject<HTMLDivElement>; tabs: EventTab[]; current: EventTab; onPick?: (t: EventTab) => void; news?: Partial<Record<EventTab, string>> }) {
  return (
    <div ref={bar} className="es-tabs" role="tablist" aria-label="Pestanyes de l'esdeveniment" style={{ "--at": tabs.indexOf(current), "--n": tabs.length } as CSSProperties}
      onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step || !onPick) return;
        e.preventDefault();
        const next = (tabs.indexOf(current) + step + tabs.length) % tabs.length;
        onPick(tabs[next]);
        (e.currentTarget.children[next] as HTMLElement).focus();
      }}>
      {tabs.map((t) => (
        <button key={t} type="button" role="tab" id={"es-tab-" + t} style={{ "--a": t === current ? 1 : 0 } as CSSProperties} aria-selected={t === current} aria-controls="es-panel" tabIndex={t === current ? 0 : -1}
          aria-label={[EVENT_TABS[t].label, news[t]].filter(Boolean).join(", ")} title={[EVENT_TABS[t].label, news[t]].filter(Boolean).join(": ")} data-help={helpOf[t]} onClick={() => onPick?.(t)}>
          <Icon name={EVENT_TABS[t].icon} size={25} />{news[t] && <i className="es-dot" />}
        </button>
      ))}
      <i className="es-tabline" aria-hidden="true" />
    </div>
  );
}
