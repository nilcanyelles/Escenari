"use client";

import type { ReactNode } from "react";
import Icon from "@/components/Icon";
import { EVENT_TABS, KINDS, eventTitle, type EventTab } from "@/lib/event-screen";
import { MONTH_ABBR, WEEKDAY_FULL, WEEKDAY_SHORT, capitalize, daysBetween, formatConcertTimePhrase, statusColors } from "@/lib/format";
import type { Concert } from "@/lib/types";

// La capçalera de la pantalla d'un esdeveniment i les pestanyes. La mateixa
// mentre es carrega (EventPreviewLayer), perquè res no es mogui en arribar.

export type TopEvent = Pick<Concert, "bandName" | "date" | "time" | "city" | "venue" | "festaEntitat"> & { status: string; kind?: string; exactTime?: string };

const weekday = (date: string) => { const [y, m, d] = date.split("-").map(Number); return new Date(y, m - 1, d).getDay(); };

// «Dissabte, 23:00 · Vallserena»
export function eventLine(e: TopEvent): string {
  const when = `${WEEKDAY_FULL[weekday(e.date)]}${e.exactTime ? `, ${e.exactTime.slice(0, 5)}` : e.time ? `, ${formatConcertTimePhrase(e.time)}` : ""}`;
  return [when, eventTitle(e).where].filter(Boolean).join(" · ");
}

function daysLeft(date: string, today: string): string {
  const n = daysBetween(today, date);
  return n < 0 ? "" : n === 0 ? "És avui" : n === 1 ? "És demà" : `Falten ${n} dies`;
}

export function EventTop({ e, today, back, tools, children }: { e: TopEvent; today: string; back: ReactNode; tools?: ReactNode; children?: ReactNode }) {
  const [y, m, d] = e.date.split("-").map(Number), kind = KINDS[e.kind || "bolo"] || KINDS.altre, status = statusColors(e.status);
  const left = e.status === "cancel·lat" ? "" : daysLeft(e.date, today);
  return (
    <header className="es-top">
      <div className="es-top-row">{back}<span className="grow">{e.bandName}</span>{tools}</div>
      <div className="es-who">
        <div className="es-date"><span>{MONTH_ABBR[m - 1]}</span><strong>{d}</strong><span>{WEEKDAY_SHORT[(weekday(e.date) + 6) % 7]}{String(y) !== today.slice(0, 4) ? ` ${y}` : ""}</span></div>
        <div>
          <h1>{eventTitle(e).title}</h1>
          <p>{eventLine(e)}</p>
          <div className="es-pills">
            <span className="es-pill" style={{ color: kind.color, background: kind.soft }}>{kind.label}</span>
            <span className="es-pill" style={{ color: status.color, background: status.bg }}>{e.status === "confirmat" && <Icon name="check" size={14} />}{capitalize(e.status)}</span>
            {left && <span className="es-pill">{left}</span>}
          </div>
        </div>
      </div>
      {children && <div className="es-top-side">{children}</div>}
    </header>
  );
}

// Les marques de l'ajuda guiada (data-help) de cada pestanya.
const helpOf: Record<EventTab, string> = { informacio: "esdeveniment-informacio", ubicacions: "esdeveniment-ubicacions", convocatoria: "esdeveniment-convocatoria", balanc: "esdeveniment-balanc" };

// Les pestanyes, només amb icones: el nom surt en passar-hi el ratolí.
// «news»: les que tenen alguna cosa per mirar, amb un punt.
export function EventTabs({ tabs, current, onPick, news = {} }: { tabs: EventTab[]; current: EventTab; onPick?: (t: EventTab) => void; news?: Partial<Record<EventTab, string>> }) {
  return (
    <div className="es-tabs" role="tablist" aria-label="Pestanyes de l'esdeveniment"
      onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step || !onPick) return;
        e.preventDefault();
        const next = (tabs.indexOf(current) + step + tabs.length) % tabs.length;
        onPick(tabs[next]);
        (e.currentTarget.children[next] as HTMLElement).focus();
      }}>
      {tabs.map((t) => (
        <button key={t} type="button" role="tab" id={"es-tab-" + t} aria-selected={t === current} aria-controls="es-panel" tabIndex={t === current ? 0 : -1}
          aria-label={[EVENT_TABS[t].label, news[t]].filter(Boolean).join(", ")} title={[EVENT_TABS[t].label, news[t]].filter(Boolean).join(": ")} data-help={helpOf[t]} onClick={() => onPick?.(t)}>
          <Icon name={EVENT_TABS[t].icon} size={25} />{news[t] && <i className="es-dot" />}
        </button>
      ))}
    </div>
  );
}
