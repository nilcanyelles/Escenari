import { isConcertOver } from "./format";
import { normalize } from "./text";

// Les xifres d'una persona. És l'únic lloc on es compten: el perfil, Equip i
// Contactes en surten tots, i així no poden donar números diferents.
// «Fet»: ja ha passat, no està cancel·lat i la persona havia dit que sí.
// «A la vista»: encara no ha passat i hi compta (ni ha dit que no ni l'han tret).

export type GigEvent = {
  bandId: string; date: string; time: string; kind: string; status: string;
  attendance?: Record<string, string> | null; excluded?: Record<string, boolean> | null; invited?: string[] | null;
};
export type GigStats = { done: number; rehearsals: number; upcoming: number; rehearsalsUpcoming: number; since: string | null };

const of = <T>(map: Record<string, T> | null | undefined, name: string): T | undefined =>
  map?.[name] ?? Object.entries(map || {}).find(([n]) => normalize(n) === normalize(name))?.[1];

export function answerOf(attendance: GigEvent["attendance"], name: string): "yes" | "no" | "pending" {
  const a = of(attendance, name);
  return a === "yes" || a === "no" ? a : "pending";
}

export const isDone = (e: GigEvent, name: string) =>
  e.status !== "cancel·lat" && answerOf(e.attendance, name) === "yes" && isConcertOver(e.date, e.time);

const isAhead = (e: GigEvent, name: string) =>
  e.status !== "cancel·lat" && !isConcertOver(e.date, e.time) && answerOf(e.attendance, name) !== "no" && of(e.excluded, name) !== true &&
  (!e.invited?.length || e.invited.some((n) => normalize(n) === normalize(name)));

// Les d'uns quants esdeveniments; «nameIn» diu com es diu la persona a cada grup.
export function gigStats(events: GigEvent[], nameIn: (bandId: string) => string): GigStats {
  const s: GigStats = { done: 0, rehearsals: 0, upcoming: 0, rehearsalsUpcoming: 0, since: null };
  for (const e of events) {
    const name = nameIn(e.bandId), gig = e.kind === "bolo";
    if (!gig && e.kind !== "assaig") continue;
    if (isDone(e, name)) {
      if (!gig) { s.rehearsals++; continue; }
      s.done++;
      const year = e.date.slice(0, 4);
      if (!s.since || year < s.since) s.since = year;
    } else if (isAhead(e, name)) { if (gig) s.upcoming++; else s.rehearsalsUpcoming++; }
  }
  return s;
}
