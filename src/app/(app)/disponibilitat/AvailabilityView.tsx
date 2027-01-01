"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import ConfirmDialog from "@/components/ConfirmDialog";
import UnavailabilityButton from "@/components/UnavailabilityButton";
import { GsEmpty, GsHead } from "@/components/GroupParts";
import type { UnavailabilityEvent } from "@/lib/unavailability";
import { MONTH_ABBR, formatDate } from "@/lib/format";
import { deleteUnavailabilityAction } from "@/app/(artist)/actions";

const when = (e: UnavailabilityEvent) => {
  if (e.startDate === e.endDate) return [e.startTime && `des de les ${e.startTime}`, e.endTime && `fins a les ${e.endTime}`].filter(Boolean).join(" ") || "Tot el dia";
  const at = (d: string, t: string) => formatDate(d) + (t ? ` · ${t}` : "");
  return [at(e.startDate, e.startTime), at(e.endDate, e.endTime)].join(" – ");
};

export default function AvailabilityView({ events, token, agencyToken, today }: { events: UnavailabilityEvent[]; token: string; agencyToken: string; today: string }) {
  const router = useRouter();
  const [removing, setRemoving] = useState<UnavailabilityEvent | null>(null), [busy, setBusy] = useState(false), [past, setPast] = useState(false);
  const coming = events.filter((e) => e.endDate >= today), gone = events.filter((e) => e.endDate < today).reverse();

  // Google llegeix el calendari des de fora: cal l'adreça pública, en format webcal://.
  const google = (t: string) => window.open(`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(`webcal://${window.location.host}/api/ics/${t}`)}`, "_blank");

  const row = (e: UnavailabilityEvent) => (
    <div key={e.id} className="gs-card av-row">
      <span className="av-day"><b>{Number(e.startDate.slice(8))}</b><small>{MONTH_ABBR[Number(e.startDate.slice(5, 7)) - 1]}</small></span>
      <div className="av-t"><b>{e.title || "No disponible"}</b><small>{when(e)}</small></div>
      <button type="button" className="gs-btn" aria-label={`Treu «${e.title || "No disponible"}»`} title="Treu-ho" onClick={() => setRemoving(e)}><Icon name="trash" /></button>
    </div>
  );

  return (
    <div className="av">
      <h1 className="routes-title">La meva disponibilitat</h1>
      <section style={{ "--hue": 25 } as React.CSSProperties}>
        <GsHead title="No disponible" n={coming.length}><UnavailabilityButton defaultDate={today} /></GsHead>
        {coming.length ? <div className="av-list">{coming.map(row)}</div> : <GsEmpty icon="calendar">Marca els dies que no pots: qui et convoqui veurà un avís</GsEmpty>}
        {gone.length > 0 && <button type="button" className="access-chip av-past" aria-expanded={past} onClick={() => setPast(!past)}>{past ? "Amaga els passats" : `Passats (${gone.length})`}</button>}
        {past && <div className="av-list gone">{gone.map(row)}</div>}
      </section>
      {(token || agencyToken) && (
        <section style={{ "--hue": 230 } as React.CSSProperties}>
          <GsHead title="Google Calendar" />
          <div className="gs-card av-google">
            <small>S&apos;actualitza sol quan canvien els esdeveniments</small>
            <div>
              {token && <button type="button" className="gcal-btn" onClick={() => google(token)} data-help="calendari-google"><Icon name="calendar" />Els meus bolos</button>}
              {agencyToken && <button type="button" className="gcal-btn" onClick={() => google(agencyToken)} data-help="calendari-google-agencia"><Icon name="building" />Tota l&apos;agència</button>}
            </div>
          </div>
        </section>
      )}
      {removing && (
        <ConfirmDialog title="Treure aquests dies?" message={<>Tornaràs a sortir disponible: <strong>{removing.title || "No disponible"}</strong>.</>} confirmLabel="Treu-ho" busy={busy}
          onCancel={() => setRemoving(null)}
          onConfirm={async () => { setBusy(true); await deleteUnavailabilityAction(removing.id); setBusy(false); setRemoving(null); router.refresh(); }} />
      )}
    </div>
  );
}
