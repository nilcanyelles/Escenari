"use client";

import Dropdown from "@/components/Dropdown";
import Icon from "@/components/Icon";
import PassengerPicker from "@/components/PassengerPicker";
import { MAX_SEATS, seatPlan, type TripTransport } from "@/lib/trips";

// Places d'un cotxe o furgoneta: quantes n'hi ha, qui condueix i qui hi va. A
// sota, en bombolles, qui ja hi va: qui condueix, amb el volant. La primera
// plaça és la de qui condueix.
export default function TripSeats({ vehicle: x, riders, people, whereIs, onSeats, onDriver, onPassengers }: {
  vehicle: TripTransport; riders: string[]; people: string[];
  whereIs: (name: string) => string; // on va ara qui no és en aquest vehicle, o ""
  onSeats: (n: number | null) => void; onDriver: (name: string) => void; onPassengers: (names: string[]) => void;
}) {
  const { seats, left } = seatPlan(x, riders);
  const id = "seats-" + x.id;
  const passengers = seats.slice(1).filter(Boolean);
  const free = x.seats == null ? Infinity : seats.length - 1 - passengers.length;
  // On va ara qui no és passatger d'aquest vehicle, per saber si el mous d'un altre.
  const where = (n: string) => (riders.includes(n) ? "" : whereIs(n));

  return (
    <div className="trip-seats">
      <div className="trip-seats-count">
        <label className="form-label" htmlFor={id}>Places</label>
        <input id={id} type="number" min="1" max={MAX_SEATS} inputMode="numeric" className="field-input form-field" value={x.seats ?? ""}
          onChange={(e) => { const n = Math.round(Number(e.target.value)); onSeats(n >= 1 ? Math.min(n, MAX_SEATS) : null); }} />
        {x.seats != null && <span className="t-dim trip-road-note" title="Places ocupades, comptant qui condueix">({seats.filter(Boolean).length}/{x.seats})</span>}
      </div>

      <div className="trip-car-people">
        <span>Condueix</span>
        <Dropdown className="field-input compact-field form-field" title="Qui condueix" value={seats[0]} onChange={(e) => onDriver(e.target.value)}>
          <option value="">Per decidir</option>
          {/* Primer qui encara no té transport; a sota, en gris, qui ja en té. */}
          {[...people.filter((n) => n === seats[0] || !(passengers.includes(n) || where(n))), ...people.filter((n) => n !== seats[0] && (passengers.includes(n) || where(n)))].map((n) => {
            const w = n === seats[0] ? "" : passengers.includes(n) ? "passatger" : where(n);
            return <option key={n} value={n}>{w ? <span className="trip-option-taken">{n} · {w}</span> : n}</option>;
          })}
        </Dropdown>
        <PassengerPicker id={id} passengers={passengers} candidates={people.filter((n) => n !== seats[0])} free={free} where={where} onChange={onPassengers} />
      </div>
      <TripRiders driver={seats[0]} passengers={passengers} />
      {left.length > 0 && <div className="trip-place-hint warn">Sense plaça: {left.join(", ")}.</div>}
    </div>
  );
}

// Qui va en un vehicle, en bombolles: qui condueix (si n'hi ha) amb el volant.
export function TripRiders({ driver = "", passengers }: { driver?: string; passengers: string[] }) {
  if (!driver && !passengers.length) return null;
  return (
    <div className="trip-people trip-riders">
      {driver && <span className="trip-person" title="Condueix"><Icon name="wheel" /><span className="sr-only">Condueix: </span> {driver}</span>}
      {passengers.map((n) => <span key={n} className="trip-person">{n}</span>)}
    </div>
  );
}
