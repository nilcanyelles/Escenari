"use client";

import Dropdown from "@/components/Dropdown";
import Icon from "@/components/Icon";
import PassengerPicker from "@/components/PassengerPicker";
import { MAX_SEATS, seatPlan, seatRows, type TripTransport } from "@/lib/trips";

// Places d'un cotxe o furgoneta, dibuixades vistes des de dalt (la part de
// davant, a dalt). El dibuix només ho mostra: qui condueix i els passatgers es
// trien a sota. El primer seient, davant a l'esquerra, és el de qui condueix.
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

  // Al seient hi cap el nom de pila; amb dos d'iguals, també la inicial del cognom.
  const shortName = (name: string) => {
    const [first, ...more] = name.trim().split(/\s+/);
    const twin = people.some((n) => n !== name && n.trim().split(/\s+/)[0].toLowerCase() === first.toLowerCase());
    return twin && more.length ? `${first} ${more[more.length - 1][0]}.` : first;
  };

  return (
    <div className="trip-seats">
      <div className="trip-seats-count">
        <label className="form-label" htmlFor={id}>Quantes places hi ha?</label>
        <input id={id} type="number" min="1" max={MAX_SEATS} inputMode="numeric" className="field-input form-field" value={x.seats ?? ""}
          onChange={(e) => { const n = Math.round(Number(e.target.value)); onSeats(n >= 1 ? Math.min(n, MAX_SEATS) : null); }} />
        <span className="t-dim trip-road-note">Comptant qui condueix. {x.seats != null && `${seats.filter(Boolean).length} de ${x.seats} ocupades.`}</span>
      </div>

      <div className={"trip-car" + (x.mode === "furgoneta" ? " van" : "")} role="img" aria-label={`Vehicle amb ${seats.length} places, ${seats.filter(Boolean).length} d'ocupades`}>
        <span className="trip-car-glass" />
        {seatRows(x.mode, seats.length).map((row) => (
          <div key={row[0]} className="trip-car-row">
            {row.map((i) => (
              <div key={i} className={"trip-car-seat" + (seats[i] ? " taken" : "")} title={seats[i] || undefined}>
                {i === 0 && <Icon name="wheel" />}
                {seats[i] ? <span className="trip-car-name">{shortName(seats[i])}</span> : i > 0 && <span>{i}</span>}
              </div>
            ))}
          </div>
        ))}
        <span className="trip-car-glass back" />
      </div>

      <div className="trip-car-people">
        <span>Condueix</span>
        <Dropdown className="field-input compact-field form-field" title="Qui condueix" value={seats[0]} onChange={(e) => onDriver(e.target.value)}>
          <option value="">Per decidir</option>
          {people.map((n) => { const w = passengers.includes(n) ? "passatger" : where(n); return <option key={n} value={n}>{w ? `${n} · ${w}` : n}</option>; })}
        </Dropdown>
        <PassengerPicker id={id} passengers={passengers} candidates={people.filter((n) => n !== seats[0])} free={free} where={where} onChange={onPassengers} />
      </div>
      {left.length > 0 && <div className="trip-place-hint warn">Sense plaça: {left.join(", ")}.</div>}
    </div>
  );
}
