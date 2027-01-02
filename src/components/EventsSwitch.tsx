"use client";

import { useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import ShareMonthModal from "@/components/ShareMonthModal";
import { switchTo, type Place } from "@/lib/events-calendar";
import { isHidden } from "@/lib/route-sheet";
import type { Band, Concert } from "@/lib/types";
import { paths } from "@/lib/paths";

// A dalt de la pestanya Esdeveniments: la llista o el calendari (que s'obre pel mes), les rutes i gires, i
// la imatge del mes per compartir. Al mòbil, tot icones. Van dins de «.ev-bar».
export default function EventsSwitch({ bands, concerts, today, place, go }: { bands: Band[]; concerts: Concert[]; today: string; place: Place; go: (next: Place) => void }) {
  const [sharing, setSharing] = useState(false), list = place.view === "llista";
  return (
    <>
      <div className="ev-switch" role="group" aria-label="Com es veuen" data-help="calendari-vista">
        <button type="button" className={"ev-switch-item" + (list ? " on" : "")} aria-pressed={list} aria-label="Llista" title="Llista" onClick={() => !list && go(switchTo(place, "llista"))}><Icon name="list" size={18} /><span>Llista</span></button>
        <button type="button" className={"ev-switch-item" + (list ? "" : " on")} aria-pressed={!list} aria-label="Calendari" title="Calendari" onClick={() => list && go(switchTo(place, "mes"))}><Icon name="calendar" size={18} /><span>Calendari</span></button>
      </div>
      <div className="ev-tools">
        <Link href={paths.trips} className="ev-top-btn" aria-label="Rutes i gires" title="Rutes i gires" data-help="rutes-obre"><Icon name="road" size={18} /><span>Rutes i gires</span></Link>
        <button type="button" className="ev-top-btn" aria-label="Comparteix el mes en imatge" title="Comparteix el mes en imatge" onClick={() => setSharing(true)} data-help="agenda-comparteix"><Icon name="image" size={18} /><span>Comparteix el mes</span></button>
      </div>
      {/* Al calendari, comença pel mes que s'està mirant. */}
      {sharing && <ShareMonthModal bands={bands} concerts={concerts.filter((c) => !isHidden(c))} today={today} month={place.view === "mes" || place.view === "setmana" ? place.at : today} onClose={() => setSharing(false)} />}
    </>
  );
}
