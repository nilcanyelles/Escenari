"use client";

import { Component, useEffect, useState, type ReactNode } from "react";
import Icon from "@/components/Icon";
import EventScreen from "@/components/event/EventScreen";
import { eventLine } from "@/components/event/EventTop";
import { applyTheme } from "@/components/ThemeSync";
import { savedEvents, type SavedEvent } from "@/lib/event-offline";
import { eventPath, eventTitle } from "@/lib/event-screen";
import { MONTH_ABBR, today } from "@/lib/format";
import { registerCustomInstruments } from "@/lib/tags";
import { THEME_COOKIE } from "@/lib/theme";
import { codeOf, eventIn, paths } from "@/lib/paths";

// Sense cobertura: l'esdeveniment que s'anava a obrir, tal com estava l'última
// vegada, o la llista dels que s'han obert en aquest aparell. L'adreça és la mateixa,
// i quan torna la cobertura n'hi ha prou de tornar-la a carregar.
export default function OfflineEvents() {
  const [all, setAll] = useState<SavedEvent[] | null>(null);
  const [open, setOpen] = useState("");

  useEffect(() => {
    applyTheme(document.cookie.includes(`${THEME_COOKIE}=light`) ? "light" : "dark", location.pathname);
    savedEvents().catch(() => []).then((list: SavedEvent[]) => {
      list.forEach((e) => registerCustomInstruments(e.instruments));
      const now = today(), late = (e: SavedEvent) => (e.data.concert.date < now ? 1 : 0), date = (e: SavedEvent) => e.data.concert.date;
      // Primer els que vénen, del més proper al més llunyà; després els passats.
      setAll(list.sort((a, b) => late(a) - late(b) || (late(a) ? date(b).localeCompare(date(a)) : date(a).localeCompare(date(b)))));
      const code = eventIn(location.pathname), it = list.find((e) => codeOf(e.id) === code);
      if (it) setOpen(it.id);
    });
  }, []);

  if (!all) return null;
  const e = all.find((x) => x.id === open);
  const go = (to: SavedEvent | null) => {
    window.history.replaceState(window.history.state, "", to ? eventPath(to.data.concert) : paths.events);
    setOpen(to?.id || "");
  };
  if (e) return (
    <div className="route-modal-overlay"><div className="route-modal-panel">
      <Guard key={e.id} back={<Back onClick={() => go(null)} />}><EventScreen data={{ ...e.data, today: today() }} saved={{ at: e.at, back: () => go(null) }} /></Guard>
    </div></div>
  );
  return (
    <div className="route-modal-overlay"><div className="route-modal-panel">
      <div className="es es-saved">
        <Icon name="no-signal" size={34} />
        <h1>Sense cobertura</h1>
        <p>{all.length ? "Pots consultar els esdeveniments que has obert en aquest aparell." : "Els esdeveniments que obris amb cobertura es podran consultar des d'aquí."}</p>
        {all.map((x) => {
          const c = x.data.concert, [, m, d] = c.date.split("-").map(Number);
          return (
            <button key={x.id} type="button" className={"es-saved-row" + (c.date < today() ? " past" : "")} onClick={() => go(x)}>
              <span className="es-date"><span>{MONTH_ABBR[m - 1]}</span><strong>{d}</strong></span>
              <span className="t"><b>{eventTitle(c).title}</b><small>{eventLine(c)}</small><small>{c.bandName}</small></span>
              <Icon name="next" size={18} />
            </button>
          );
        })}
        <button type="button" className="es-btn lilac" onClick={() => location.reload()}><Icon name="refresh" size={17} />Torna-ho a provar</button>
      </div>
    </div></div>
  );
}

const Back = ({ onClick }: { onClick: () => void }) => <button type="button" className="es-btn lilac" onClick={onClick}><Icon name="back" size={17} />Torna</button>;

// Una còpia desada fa molt pot no encaixar amb la pantalla d'ara.
class Guard extends Component<{ back: ReactNode; children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  render() {
    return this.state.bad ? <div className="es es-missing"><Icon name="no-signal" size={34} /><h1>Aquest esdeveniment necessita cobertura</h1>{this.props.back}</div> : this.props.children;
  }
}
