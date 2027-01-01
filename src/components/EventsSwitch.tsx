"use client";

import { useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import ShareMonthModal from "@/components/ShareMonthModal";
import { showSoon } from "@/components/Soon";
import { isHidden } from "@/lib/route-sheet";
import type { Band, Concert } from "@/lib/types";
import { paths } from "@/lib/paths";

// La línia de dalt de la pestanya Esdeveniments: llista o calendari (que encara
// no es pot obrir), les rutes i gires, i la imatge del mes per compartir.
export default function EventsSwitch({ bands, concerts, today }: { bands: Band[]; concerts: Concert[]; today: string }) {
  const [sharing, setSharing] = useState(false);
  return (
    <div className="ev-top">
      <div className="ev-switch" role="group" aria-label="Com es veuen">
        <span className="ev-switch-item on" aria-current="true"><Icon name="list" size={17} />Llista</span>
        <button type="button" className="ev-switch-item soon" title="Ben aviat" aria-label="Calendari: ben aviat" onClick={() => showSoon("Calendari")} data-help="calendari-vista">
          <span className="ev-lock"><Icon name="calendar" size={17} /><i><Icon name="lock" size={9} /></i></span>Calendari
        </button>
      </div>
      <Link href={paths.trips} className="ev-top-btn" aria-label="Rutes i gires" title="Rutes i gires" data-help="rutes-obre"><Icon name="road" size={18} /><span>Rutes i gires</span></Link>
      <button type="button" className="ev-top-btn" aria-label="Comparteix el mes en imatge" title="Comparteix el mes en imatge" onClick={() => setSharing(true)} data-help="agenda-comparteix"><Icon name="image" size={18} /><span>Comparteix el mes</span></button>
      {sharing && <ShareMonthModal bands={bands} concerts={concerts.filter((c) => !isHidden(c))} today={today} onClose={() => setSharing(false)} />}
    </div>
  );
}
