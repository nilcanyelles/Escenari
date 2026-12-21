// Icona del tram del dia (Matí, Migdia, Tarda, Vespre, Matinada); en passar-hi
// el cursor, el nom del tram.
const PATHS: Record<string, React.ReactNode> = {
  // Sol que surt (fletxa amunt)
  "Matí": <><path d="M17 18a5 5 0 0 0-10 0" /><path d="M12 2v6" /><path d="m9 5 3-3 3 3" /><path d="M4.2 10.2l1.4 1.4M1 18h2M21 18h2M18.4 11.6l1.4-1.4M23 22H1" /></>,
  // Sol
  "Migdia": <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  // Sol que es pon (fletxa avall)
  "Tarda": <><path d="M17 18a5 5 0 0 0-10 0" /><path d="M12 9V2" /><path d="m15 6-3 3-3-3" /><path d="M4.2 10.2l1.4 1.4M1 18h2M21 18h2M18.4 11.6l1.4-1.4M23 22H1" /></>,
  // Lluna
  "Vespre": <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />,
  // Lluna amb estel
  "Matinada": <><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /><path d="M17 3v4M15 5h4" /></>,
};

export default function DayPartIcon({ period, size = 22 }: { period: string; size?: number }) {
  const d = PATHS[period];
  if (!d) return null;
  return (
    <span className="day-part-icon" title={period} role="img" aria-label={period}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
    </span>
  );
}

// La línia de la data dels pòsters del bolo: "DT 05/01/2027 — 20:30", o amb
// la icona del tram del dia si no hi ha hora exacta.
import { formatDateWeekdayNum, timePeriodFor } from "@/lib/format";
export function PosterDate({ date, time, exactTime }: { date: string; time?: string; exactTime?: string }) {
  const period = !exactTime && time ? timePeriodFor(time) : null;
  return (
    <div className="cd-poster-date cd-poster-date-short">
      <span>{formatDateWeekdayNum(date)}</span>
      {(exactTime || period) && <span aria-hidden="true">—</span>}
      {exactTime ? <span>{exactTime}</span> : period ? <DayPartIcon period={period} /> : null}
    </div>
  );
}
