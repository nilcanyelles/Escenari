"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import AddressInput from "@/components/AddressInput";
import Icon, { type IconName } from "@/components/Icon";
import InlineDatePicker from "@/components/InlineDatePicker";
import PersonFace from "@/components/PersonFace";
import Sheet from "@/components/Sheet";
import { TimePeriodIcon } from "@/components/TimePeriodBubble";
import VenueSearchField, { linkToVenue, type VenuePick } from "@/components/VenueSearchField";
import VerifiedTick from "@/components/VerifiedTick";
import { TimeField } from "@/components/WheelPicker";
import type { createEventAction } from "@/app/(app)/concerts/actions";
import { KINDS } from "@/lib/event-screen";
import { formatDate, TIME_PERIOD_REPRESENTATIVE, TIME_PERIODS, timePeriodFor } from "@/lib/format";
import { repeatDates, type Repeat } from "@/lib/repeat";
import type { VenuePoint } from "@/lib/route-sheet";
import { instrumentsFor } from "@/lib/tags";
import { normalize } from "@/lib/text";
import type { Band } from "@/lib/types";

export type QuickKind = "assaig" | "reunio" | "premsa" | "altre";
type Input = Parameters<typeof createEventAction>[0];

export const KIND_ICON: Record<"bolo" | QuickKind, IconName> = { bolo: "mic", assaig: "drum", reunio: "calendar", premsa: "camera", altre: "sparkles" };
const ORDER: QuickKind[] = ["assaig", "reunio", "premsa", "altre"];
const NAMES: Record<QuickKind, { title: string; hint: string; make: string }> = {
  assaig: { title: "Nou assaig", hint: "Assaig general", make: "Crea l'assaig" }, reunio: { title: "Nova reunió", hint: "De què es parlarà", make: "Crea la reunió" },
  premsa: { title: "Nou acte de premsa", hint: "Entrevista, sessió de fotos…", make: "Crea l'acte de premsa" }, altre: { title: "Nou esdeveniment", hint: "Què és", make: "Crea l'esdeveniment" },
};
const EVERY: { key: Repeat["freq"]; label: string }[] = [{ key: "cap", label: "Un sol dia" }, { key: "setmanal", label: "Cada setmana" }, { key: "quinzenal", label: "Cada 2 setmanes" }, { key: "mensual", label: "Cada mes" }];

const Card = ({ icon, title, end, help, children }: { icon: IconName; title: string; end?: ReactNode; help?: string; children: ReactNode }) => (
  <section className="es-box" data-help={help}><h2><Icon name={icon} size={19} />{title}{end && <span className="end">{end}</span>}</h2>{children}</section>
);

// Crear un assaig, una reunió, un acte de premsa o el que sigui, en una sola pantalla: el
// tipus (que es pot canviar sense perdre res), quan, on i qui hi va. Un bolo té el seu formulari.
export default function QuickEvent({ band, start, date: day, today, sub, linked, onCreate, onClose }: {
  band: Band; start: QuickKind; date: string; today: string; sub?: ReactNode; linked: Set<string>;
  onCreate: (input: Input) => Promise<void>; onClose: () => void;
}) {
  const [kind, setKind] = useState(start), [title, setTitle] = useState("");
  const [date, setDate] = useState(day), [time, setTime] = useState("20:00"), [exact, setExact] = useState("");
  const [place, setPlace] = useState({ venue: "", city: "", address: "" }), [point, setPoint] = useState<VenuePoint | null>(null);
  const [repeat, setRepeat] = useState<Repeat>({ freq: "cap", count: 4 });
  const [invited, setInvited] = useState<Set<string>>(() => new Set(band.members.map((m) => m.name))); // per defecte, tots els músics
  const [side, setSide] = useState<"members" | "crew">("members");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");

  const crew = band.crew || [], people = side === "crew" ? crew : band.members, all = people.length > 0 && people.every((p) => invited.has(p.name));
  const going = (list: { name: string }[]) => list.filter((p) => invited.has(p.name)).length;
  const flip = (names: string[], on: boolean) => setInvited((was) => { const n = new Set(was); names.forEach((x) => (on ? n.add(x) : n.delete(x))); return n; });
  const period = timePeriodFor(exact || time), days = date ? repeatDates(date, repeat) : [], c1 = band.color1 || "#8b7bff", c2 = band.color2 || "#e86bd0";
  function commit(v: VenuePick) {
    setPlace((p) => ({ venue: v.venue, city: v.city || p.city, address: v.address || p.address }));
    setPoint(v.address && v.lat != null && v.lon != null ? { address: v.address, lat: v.lat, lon: v.lon, placeId: v.placeId } : null);
  }
  async function create() {
    setBusy(true); setError("");
    try { await onCreate({ bandId: band.id, kind, title, date, time: exact || time, exactTime: exact, ...place, venuePoint: point, invited: [...invited], repeat }); }
    catch { setError("No s'ha pogut crear. Torna-ho a provar."); setBusy(false); }
  }

  return (
    <Sheet alone tall title={NAMES[kind].title} sub={sub} onClose={() => { if (!busy) onClose(); }}>
      <div className="es-in qe" style={{ "--k": KINDS[kind].color, "--k-soft": KINDS[kind].soft } as CSSProperties}>
        <div className="qe-kinds" role="group" aria-label="Què és">
          {ORDER.map((k) => <button key={k} type="button" aria-pressed={k === kind} style={{ "--k": KINDS[k].color, "--k-soft": KINDS[k].soft } as CSSProperties} onClick={() => setKind(k)}><Icon name={KIND_ICON[k]} size={22} />{KINDS[k].label}</button>)}
        </div>
        <input className="es-input qe-title" aria-label="Títol (opcional)" data-help="esdeveniment-titol" placeholder={NAMES[kind].hint} value={title} onChange={(e) => setTitle(e.target.value)} />

        <Card icon="clock" title="Quan" help="esdeveniment-data">
          <div className="qe-two">
            <InlineDatePicker value={date} onChange={setDate} today={today} />
            <TimeField className="field-input form-field" title="Hora exacta" suggest={time} value={exact} onChange={setExact} />
          </div>
          {/* Si encara no se sap l'hora exacta, n'hi ha prou amb el tram del dia. */}
          <div className="qe-day" role="group" aria-label="Moment del dia">
            {TIME_PERIODS.map((p) => <button key={p} type="button" aria-pressed={p === period} onClick={() => { setTime(TIME_PERIOD_REPRESENTATIVE[p]); if (p !== period) setExact(""); }}><TimePeriodIcon period={p} />{p}</button>)}
          </div>
          <div className="qe-pills" role="group" aria-label="Es repeteix" data-help="esdeveniment-repeteix">
            {EVERY.map((f) => <button key={f.key} type="button" aria-pressed={repeat.freq === f.key} onClick={() => setRepeat({ ...repeat, freq: f.key })}>{f.label}</button>)}
          </div>
          {repeat.freq !== "cap" && (
            <div className="qe-times">
              <button type="button" className="es-act q" aria-label="Una vegada menys" disabled={repeat.count <= 2} onClick={() => setRepeat({ ...repeat, count: repeat.count - 1 })}><Icon name="minus" size={18} /></button>
              <span aria-live="polite"><b>{repeat.count} vegades</b>{days.length > 1 && <small>Fins al {formatDate(days[days.length - 1])}</small>}</span>
              <button type="button" className="es-act q" aria-label="Una vegada més" disabled={repeat.count >= 30} onClick={() => setRepeat({ ...repeat, count: repeat.count + 1 })}><Icon name="plus" size={18} /></button>
            </div>
          )}
        </Card>

        <Card icon="pin" title="On">
          <div className="qe-place">
            <VenueSearchField venue={place.venue} onCommit={commit} />
            <AddressInput value={place.address} onText={(address) => setPlace((p) => ({ ...p, address }))} onPlace={(p) => { const v = linkToVenue(p); commit({ ...v, venue: place.venue || v.venue }); }} />
          </div>
        </Card>

        <Card icon="users" title="Qui hi va" help="esdeveniment-convidats" end={people.length > 1 && <button type="button" className="qe-all" onClick={() => flip(people.map((p) => p.name), !all)}>{all ? "Ningú" : "Tothom"}</button>}>
          {crew.length > 0 && (
            <div className="fm-seg qe-seg" role="group" aria-label="Qui es mira">
              <button type="button" aria-pressed={side === "members"} onClick={() => setSide("members")}>Músics <small>{going(band.members)}/{band.members.length}</small></button>
              <button type="button" aria-pressed={side === "crew"} onClick={() => setSide("crew")}>Crew <small>{going(crew)}/{crew.length}</small></button>
            </div>
          )}
          {people.length ? (
            <div className="qe-people">
              {people.map((p) => {
                const on = invited.has(p.name);
                return (
                  <button key={p.name} type="button" aria-pressed={on} onClick={() => flip([p.name], !on)}>
                    <span className="qe-face"><PersonFace name={p.name} instrument={side === "crew" ? undefined : instrumentsFor(p)[0]} c1={c1} c2={c2} />{on && <i><Icon name="check" size={12} /></i>}</span>
                    <b>{p.name}{linked.has(normalize(p.name)) && <VerifiedTick size={11} />}</b>
                  </button>
                );
              })}
            </div>
          ) : <p className="es-text">Aquest grup encara no té músics.</p>}
        </Card>

        <div className="qe-foot">
          {error && <p className="gs-error" role="alert">{error}</p>}
          <button type="button" className="es-btn wide" disabled={busy || !date} data-help="esdeveniment-crea" onClick={create}>{busy ? "Creant…" : days.length > 1 ? `${NAMES[kind].make} ${days.length} vegades` : NAMES[kind].make}</button>
        </div>
      </div>
    </Sheet>
  );
}
