"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import Icon, { type IconName } from "@/components/Icon";
import ContactField, { useContactForm } from "@/components/ContactField";
import InlineDatePicker from "@/components/InlineDatePicker";
import NumberField from "@/components/NumberField";
import PersonFace from "@/components/PersonFace";
import Sheet from "@/components/Sheet";
import { TimePeriodIcon } from "@/components/TimePeriodBubble";
import VenueField from "@/components/VenueField";
import type { VenuePick } from "@/components/VenueSearchField";
import VerifiedTick from "@/components/VerifiedTick";
import { TimeField } from "@/components/WheelPicker";
import type { createEventAction } from "@/app/(app)/concerts/actions";
import type { SavedContact } from "@/lib/contact-search";
import { KINDS } from "@/lib/event-screen";
import { CURRENCIES, formatDate, TIME_PERIOD_REPRESENTATIVE, TIME_PERIODS, timePeriodFor } from "@/lib/format";
import { mapsLinkIn } from "@/lib/maps-url";
import { repeatDates, type Repeat } from "@/lib/repeat";
import { currencyOf, type VenuePoint } from "@/lib/route-sheet";
import { instrumentsFor } from "@/lib/tags";
import { normalize } from "@/lib/text";
import type { Band } from "@/lib/types";
import { useSaveQuestion } from "@/components/useSaveQuestion";

export type QuickKind = "assaig" | "reunio" | "premsa" | "altre";
// El més bàsic d'un bolo. Sense «date», el dia queda per decidir.
export type NewGig = { title: string; date: string; time: string; amount: number; venue: string; city: string; address: string; venuePoint: VenuePoint | null; contact: GigContact };
type GigContact = { name: string; phone: string; email: string; company: string };
type Kind = "bolo" | QuickKind;
type Input = Parameters<typeof createEventAction>[0];

export const KIND_ICON: Record<Kind, IconName> = { bolo: "mic", assaig: "drum", reunio: "calendar", premsa: "camera", altre: "sparkles" };
const ORDER: Kind[] = ["bolo", "assaig", "reunio", "premsa", "altre"];
// Les marques de l'ajuda guiada (data-help) de cada tipus.
const helpOf: Record<Kind, string> = { bolo: "esdeveniment-tipus-bolo", assaig: "esdeveniment-tipus-assaig", reunio: "esdeveniment-tipus-reunio", premsa: "esdeveniment-tipus-premsa", altre: "esdeveniment-tipus-altre" };
const NAMES: Record<Kind, { title: string; hint: string; make: string; ask: string }> = {
  bolo: { title: "Nou bolo", hint: "Festa major, festival…", make: "Crea el bolo", ask: "Crear el bolo?" },
  assaig: { title: "Nou assaig", hint: "Assaig general", make: "Crea l'assaig", ask: "Crear l'assaig?" }, reunio: { title: "Nova reunió", hint: "De què es parlarà", make: "Crea la reunió", ask: "Crear la reunió?" },
  premsa: { title: "Nou acte de premsa", hint: "Entrevista, sessió de fotos…", make: "Crea l'acte de premsa", ask: "Crear l'acte?" }, altre: { title: "Nou esdeveniment", hint: "Títol", make: "Crea l'esdeveniment", ask: "Crear l'esdeveniment?" },
};
const EVERY: { key: Repeat["freq"]; label: string }[] = [{ key: "cap", label: "Un sol dia" }, { key: "setmanal", label: "Cada setmana" }, { key: "quinzenal", label: "Cada 2 setmanes" }, { key: "mensual", label: "Cada mes" }];

const Card = ({ icon, title, end, help, children }: { icon: IconName; title: string; end?: ReactNode; help?: string; children: ReactNode }) => (
  <section className="es-box" data-help={help}><h2><Icon name={icon} size={19} />{title}{end && <span className="end">{end}</span>}</h2>{children}</section>
);

// Crear un bolo, un assaig, una reunió, un acte de premsa o el que sigui, en una sola pantalla: el
// tipus (que es pot canviar sense perdre res), quan, on i qui hi va. D'un bolo, només el més bàsic:
// amb l'import i el contacte principal, i sense «Qui hi va»; la resta s'omple després, a la seva pantalla o al formulari.
export default function QuickEvent({ band, bolo: mayBolo, date: day, dayChosen = false, today, sub, linked, contacts = [], onCreate, onCreateBolo, onImport, onClose }: {
  band: Band; bolo: boolean; date: string; dayChosen?: boolean; today: string; sub?: ReactNode; linked: Set<string>; contacts?: SavedContact[];
  onCreate: (input: Input) => Promise<void>; onCreateBolo: (b: NewGig) => Promise<void>; onImport?: () => void; onClose: () => void;
}) {
  const [kind, setKind] = useState<Kind>(mayBolo ? "bolo" : "assaig"), [title, setTitle] = useState(""), bolo = kind === "bolo";
  // El dia i l'hora, fins que no es toquen, són els proposats: en un bolo, cap, si no es ve d'un dia del calendari.
  const [picked, setPicked] = useState<string | null>(null), [pickedTime, setTime] = useState<string | null>(null), [exact, setExact] = useState("");
  const date = bolo ? picked ?? (dayChosen ? day : "") : picked || day, time = pickedTime ?? (bolo ? "" : "20:00");
  const [amount, setAmount] = useState(band.rate || 0), sending = useRef(false);
  const [place, setPlace] = useState({ venue: "", city: "", address: "" }), [point, setPoint] = useState<VenuePoint | null>(null);
  const [contact, setContact] = useState<GigContact>({ name: "", phone: "", email: "", company: "" });
  const contactForm = useContactForm({ fields: contact, contacts, onChange: (patch) => setContact((c) => ({ ...c, ...patch })) });
  const [repeat, setRepeat] = useState<Repeat>({ freq: "cap", count: 4 });
  const [invited, setInvited] = useState<Set<string>>(() => new Set(band.members.map((m) => m.name))); // per defecte, tots els músics
  const [side, setSide] = useState<"members" | "crew">("members");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");

  const crew = band.crew || [], people = side === "crew" ? crew : band.members, all = people.length > 0 && people.every((p) => invited.has(p.name));
  const going = (list: { name: string }[]) => list.filter((p) => invited.has(p.name)).length;
  const flip = (names: string[], on: boolean) => setInvited((was) => { const n = new Set(was); names.forEach((x) => (on ? n.add(x) : n.delete(x))); return n; });
  const period = timePeriodFor(exact || time), days = date ? repeatDates(date, repeat) : [], c1 = band.color1 || "#8b7bff", c2 = band.color2 || "#e86bd0";
  function commit(v: VenuePick) {
    setPlace({ venue: v.venue, city: v.city || "", address: v.address || "" });
    setPoint(v.address && v.lat != null && v.lon != null ? { address: v.address, lat: v.lat, lon: v.lon, placeId: v.placeId } : null);
  }
  // Res de posat encara: se'n pot sortir sense preguntar.
  const now = JSON.stringify([title.trim(), picked, pickedTime, exact, amount, place, contact, repeat, [...invited].sort()]), [first] = useState(now);
  const where = { ...place, venue: mapsLinkIn(place.venue) ? "" : place.venue.trim() }; // un enllaç que no s'ha pogut llegir no és cap nom
  async function create(): Promise<boolean> {
    if (sending.current) return false;
    if (!bolo && !date) { setError("Falta el dia."); return false; }
    sending.current = true; setBusy(true); setError("");
    try {
      await free();
      if (kind === "bolo") await onCreateBolo({ title, date, time: period ? TIME_PERIOD_REPRESENTATIVE[period] : "", amount, ...where, venuePoint: point, contact });
      else await onCreate({ bandId: band.id, kind, title, date, time: exact || time, exactTime: exact, ...where, venuePoint: point, invited: [...invited], repeat });
      return true;
    } catch { sending.current = false; setError("No s'ha pogut crear. Torna-ho a provar."); setBusy(false); return false; }
  }
  const { leave, free, dialog } = useSaveQuestion({ dirty: now !== first, saving: busy, onSave: () => create(), close: onClose, make: { ask: NAMES[kind].ask, yes: kind === "reunio" ? "Crea-la" : "Crea'l" } });

  return (
    <Sheet alone tall title={NAMES[kind].title} sub={sub} onClose={() => leave()}
      action={bolo && onImport && now === first && <button type="button" className="qe-import" onClick={onImport} data-help="esdeveniment-importa"><Icon name="upload" size={16} />Importa Excel</button>}>
      <div className="es-in qe" style={{ "--k": KINDS[kind].color, "--k-soft": KINDS[kind].soft } as CSSProperties}>
        <div className={"qe-kinds" + (mayBolo ? " five" : "")} role="group" aria-label="Què és">
          {ORDER.filter((k) => mayBolo || k !== "bolo").map((k) => <button key={k} data-help={helpOf[k]} disabled={busy} type="button" aria-pressed={k === kind} style={{ "--k": KINDS[k].color, "--k-soft": KINDS[k].soft } as CSSProperties} onClick={() => setKind(k)}><Icon name={KIND_ICON[k]} size={22} />{KINDS[k].label}</button>)}
        </div>
        <input className="es-input qe-title" aria-label="Títol (opcional)" data-help="esdeveniment-titol" placeholder={NAMES[kind].hint} value={title} onChange={(e) => setTitle(e.target.value)} />

        <Card icon="clock" title="Quan" help="esdeveniment-data">
          <div className="qe-two">
            <InlineDatePicker value={date} onChange={setPicked} today={today} optional={bolo} />
            {bolo
              ? <div className="cd-money" data-help="bolo-import"><NumberField className="field-input form-field" aria-label="Import (sense IVA)" placeholder="Import" value={amount} onChange={setAmount} /><span aria-hidden="true">{CURRENCIES[currencyOf({ routeSheet: band.defaultRouteSheet })].sign}</span></div>
              : <TimeField className="field-input form-field" title="Hora exacta" suggest={time} value={exact} onChange={setExact} />}
          </div>
          {/* Si encara no se sap l'hora exacta, n'hi ha prou amb el tram del dia. */}
          <div className="qe-day" role="group" aria-label="Moment del dia" data-help="bolo-hora">
            {TIME_PERIODS.map((p) => <button key={p} type="button" aria-pressed={p === period} onClick={() => { setTime(bolo && p === period ? "" : TIME_PERIOD_REPRESENTATIVE[p]); if (bolo || p !== period) setExact(""); }}><TimePeriodIcon period={p} />{p}</button>)}
          </div>
          {!bolo && <div className="qe-pills" role="group" aria-label="Es repeteix" data-help="esdeveniment-repeteix">
            {EVERY.map((f) => <button key={f.key} type="button" aria-pressed={repeat.freq === f.key} onClick={() => setRepeat({ ...repeat, freq: f.key })}>{f.label}</button>)}
          </div>}
          {!bolo && repeat.freq !== "cap" && (
            <div className="qe-times">
              <button type="button" className="es-act q" aria-label="Una vegada menys" disabled={repeat.count <= 2} onClick={() => setRepeat({ ...repeat, count: repeat.count - 1 })}><Icon name="minus" size={18} /></button>
              <span aria-live="polite"><b>{repeat.count} vegades</b>{days.length > 1 && <small>Fins al {formatDate(days[days.length - 1])}</small>}</span>
              <button type="button" className="es-act q" aria-label="Una vegada més" disabled={repeat.count >= 30} onClick={() => setRepeat({ ...repeat, count: repeat.count + 1 })}><Icon name="plus" size={18} /></button>
            </div>
          )}
        </Card>

        {bolo && <p className="qe-later"><Icon name="info" size={19} />Els horaris i la resta d&apos;informació s&apos;omplen més endavant.</p>}
        <Card icon="pin" title="On" help="bolo-recinte">
          <VenueField {...place} at={point} onText={(venue) => { setPlace({ venue, city: "", address: "" }); setPoint(null); }} onPick={commit} />
        </Card>

        {bolo && (
          <Card icon="phone" title="Contacte principal" help="esdeveniment-contacte">
            <div className="qe-contact">
              <ContactField form={contactForm} field="name" label="Nom del contacte" placeholder="Nom" /><ContactField form={contactForm} field="phone" label="Telèfon del contacte" placeholder="Telèfon" />
              <ContactField form={contactForm} field="email" label="Correu del contacte" placeholder="Correu" /><ContactField form={contactForm} field="company" label="Empresa del contacte" placeholder="Empresa" />
            </div>
          </Card>
        )}

        {!bolo && <Card icon="users" title="Qui hi va" help="esdeveniment-convidats" end={people.length > 1 && <button type="button" className="qe-all" onClick={() => flip(people.map((p) => p.name), !all)}>{all ? "Ningú" : "Tothom"}</button>}>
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
        </Card>}

        <div className="qe-foot">
          {error && <p className="gs-error" role="alert">{error}</p>}
          <button type="button" className="es-btn wide" disabled={busy || (bolo ? now === first : !date)} data-help="esdeveniment-crea" onClick={() => void create()}>{busy ? "Creant…" : !bolo && days.length > 1 ? `${NAMES[kind].make} ${days.length} vegades` : NAMES[kind].make}</button>
        </div>
      </div>
      {dialog}
    </Sheet>
  );
}
