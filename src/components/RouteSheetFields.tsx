"use client";

import Icon from "@/components/Icon";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Vehicle, Contact } from "@/lib/types";
import { RS_SECTION_ICONS, llocColor, llocIcon, llocKind, isActuacioItem, isParkingItem, isPlaceItem, isVehicleCount as isCountItem, packLloc, rsBlankItem, type RouteSheet, type LlocItem, type TecnicItem, type HospitalitatItem, type ScheduleItem } from "@/lib/route-sheet";
import ContactAutocomplete from "@/components/ContactAutocomplete";
import ContactField, { useContactForm } from "@/components/ContactField";
import { mapsLinkIn } from "@/lib/maps-url";
import { mapsHrefFor, type MapPoint } from "@/lib/nav-app";
import { useMapsLink, type ReadMapsLink } from "@/components/useMapsLink";
import type { LinkPlace } from "@/lib/maps-link";
import { FieldButton, SpanPicker, TimeField } from "@/components/WheelPicker";
import usePhone from "@/components/usePhone";
import { endFor, laterEnd } from "@/lib/phase-times";
import NumberField from "@/components/NumberField";
import { dietesIndex, servedMeals, settleMeals, withMealPhases } from "@/lib/meals";
import FoldCard from "@/components/FoldCard";
import PlaceDot from "@/components/PlaceDot";
import { GripIcon } from "@/components/ParamList";
import { useReorder } from "@/components/useReorder";
import { shownHour, type HourOf } from "@/lib/event-hour";
import { formatConcertTimePhrase } from "@/lib/format";

export type RsSection = "lloc" | "contacts" | "schedule" | "hospitalitat" | "tecnic";
export type RsDragInfo = { section: RsSection; index: number };

// Estat compartit d'edició d'un full de ruta (afegir/eliminar/reordenar
// files, arrossegament) — el mateix per a RouteSheetEditor i
// PublicShareForm, perquè "afegeix una fila" o "arrossega per reordenar"
// es comporti exactament igual als dos llocs.
export function useRouteSheetOps(setRsf: (updater: (prev: RouteSheet) => RouteSheet) => void) {
  const [dragInfo, setDragInfo] = useState<RsDragInfo | null>(null);

  // A Lloc, el Pàrquing i el seu número de vehicles sempre van junts.
  const tidy = <T,>(section: RsSection, items: T): T => (section === "lloc" ? packLloc(items as LlocItem[]) as T : items);
  function updateSection<K extends RsSection>(section: K, updater: (items: RouteSheet[K]) => RouteSheet[K]) {
    setRsf((prev) => ({ ...prev, [section]: tidy(section, updater(prev[section])) }));
  }
  function addItem(section: RsSection, fill: object = {}) {
    // Un lloc nou neix amb el seu identificador (vegeu withLlocIds): així no pot
    // acabar sent el d'un altre que s'hagi tret.
    const item = section === "lloc" ? { ...rsBlankItem(section), id: "l" + Math.random().toString(36).slice(2, 12) } : { ...rsBlankItem(section), ...fill };
    setRsf((prev) => ({ ...prev, [section]: [...(prev[section] as unknown[]), item] }));
  }
  function removeItem(section: RsSection, index: number) {
    setRsf((prev) => {
      const items = prev[section] as unknown[];
      // Camps com Allotjament/Pantalla LED/Número de vehicles/Backline es
      // tornarien a afegir sols en recarregar la pàgina si no es recorda que
      // s'han eliminat expressament — vegeu normalizeRouteSheet.
      const removedItem = items[index] as { label?: string; phase?: string };
      const count = section === "lloc" && isParkingItem(removedItem as LlocItem) ? llocPack(prev.lloc).inside.get(index) : undefined;
      const label = (removedItem?.label || removedItem?.phase || "").trim();
      const removedDefaults = { ...(prev.removedDefaults || {}) };
      if (label) removedDefaults[section] = [...(removedDefaults[section] || []), label];
      return {
        ...prev, ...(section === "hospitalitat" && index === dietesIndex(prev.hospitalitat) ? { schedule: withMealPhases(prev.schedule, servedMeals(prev.hospitalitat[index]), [], "") } : {}),
        [section]: tidy(section, items.filter((_, i) => i !== index && i !== count)), removedDefaults,
      };
    });
  }
  function reorder(section: RsSection, from: number, to: number) {
    setRsf((prev) => {
      const arr = (prev[section] as unknown[]).slice();
      const [moved] = arr.splice(from, 1);
      // Un àpat que s'ha mogut a mà ja no canvia de lloc quan s'hi posa l'hora.
      const own = section === "schedule" ? moved as ScheduleItem : null;
      arr.splice(to, 0, own?.auto ? { ...own, auto: "moved" } : moved);
      return { ...prev, [section]: tidy(section, arr) };
    });
  }
  function dragHandlers(section: RsSection, index: number) {
    return {
      onDragStart: () => setDragInfo({ section, index }),
      onDragOver: (e: React.DragEvent) => {
        if (!dragInfo || dragInfo.section !== section) return;
        e.preventDefault();
        if (dragInfo.index === index) return;
        reorder(section, dragInfo.index, index);
        setDragInfo({ section, index });
      },
      onDrop: (e: React.DragEvent) => { e.preventDefault(); setDragInfo(null); },
      onDragEnd: () => setDragInfo(null),
    };
  }
  return { updateSection, addItem, removeItem, reorder, dragHandlers };
}

// Peces compartides entre el full de ruta "normal" (RouteSheetEditor, dins
// la fitxa del concert) i el formulari públic de regidor (PublicShareForm)
// — perquè editar-ne una es reflecteixi automàticament a l'altra, tota la
// lògica de cada camp especial viu aquí, no duplicada als dos llocs.
// Cadascuna rep les seves pròpies accions de cerca/detall injectades
// (l'app fa servir les del gestor, requireManagerAction; el formulari
// públic, les seves pròpies, validades per l'enllaç compartit) — la resta
// de comportament és idèntic.

export type GeoResult = { description: string; placeId: string };
export type VenueResult = { description: string; name: string; city: string; street: string; housenumber: string; lat: number | null; lon: number | null; placeId: string };
export type PlaceDetails = { name: string; city: string; street: string; housenumber: string; lat: number | null; lon: number | null };
export type ReverseGeocodeFn = (lat: number, lon: number) => Promise<{ street: string; housenumber: string; city: string } | null>;

export function SectionIcon({ title, size = 15 }: { title: string; size?: number }) {
  const path = RS_SECTION_ICONS[title];
  if (!path) return null;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      style={{ flex: "none" }} dangerouslySetInnerHTML={{ __html: path }} />
  );
}
export function TickIcon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>;
}
export function XIcon() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>;
}
export function WarnIcon() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none" }}><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>;
}
export function ToggleIcon({ yes }: { yes: boolean }) {
  return yes ? (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
  ) : (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
  );
}
export function DragHandle({ onDragStart }: { onDragStart: () => void }) {
  return (
    <div className="rs-drag-handle" draggable title="Arrossega per reordenar" onDragStart={onDragStart}>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><line x1="4" y1="7" x2="20" y2="7"></line><line x1="4" y1="12" x2="20" y2="12"></line><line x1="4" y1="17" x2="20" y2="17"></line></svg>
    </div>
  );
}
export function TimePairInput({ value, onChange, title = "Hora", suggest }: { value: string; onChange: (v: string) => void; title?: string; suggest?: string }) {
  return (
    <div className="rs-time-pair">
      <TimeField className="field-input rs-time-box" title={title} suggest={suggest} value={value || ""} onChange={onChange} />
    </div>
  );
}

// Sí/No amb dos botonets separats (tick i creu) en comptes d'un sol
// interruptor — cap dels dos surt marcat fins que se'n cliqui un: mai
// activat o desactivat per defecte, sinó "encara per decidir".
export function TickCrossButtons({ value, onChange, yes = "Sí", no = "No" }: { value: boolean | undefined; onChange: (v: boolean | undefined) => void; yes?: string; no?: string }) {
  return (
    <div className="rs-tick-cross">
      <button type="button" className={"rs-tick-cross-btn yes" + (value === true ? " active" : "")} title={yes} onClick={() => onChange(value === true ? undefined : true)}>
        <ToggleIcon yes={true} />
      </button>
      <button type="button" className={"rs-tick-cross-btn no" + (value === false ? " active" : "")} title={no} onClick={() => onChange(value === false ? undefined : false)}>
        <ToggleIcon yes={false} />
      </button>
    </div>
  );
}

// Estat d'aprovació del contrarider: un botó que fa cicle entre les 3
// opcions a cada clic — sense estat inicial (abans del primer clic, "Sense
// revisar"), mai ja aprovat o similar per defecte.
export const CONTRA_STATUS_CYCLE = ["aprovat", "no-rebut", "esperant-canvis"] as const;
export const CONTRA_STATUS_LABELS: Record<string, string> = { aprovat: "Aprovat", "no-rebut": "No rebut", "esperant-canvis": "Esperant canvis" };
export function nextContraStatus(cur?: string): typeof CONTRA_STATUS_CYCLE[number] {
  const idx = CONTRA_STATUS_CYCLE.indexOf(cur as typeof CONTRA_STATUS_CYCLE[number]);
  return CONTRA_STATUS_CYCLE[(idx + 1) % CONTRA_STATUS_CYCLE.length];
}

// Botó "+ Vehicle": el desplegable es penja de <body> via portal, amb la
// posició calculada del propi botó — dins d'una secció plegable (que
// arrodoneix les cantonades amb overflow:hidden) quedava atrapat i sortia
// per sota de la fila següent.
export function VehiclePickerButton({ vehicles, selectedPlates, onToggle }: {
  vehicles: Vehicle[];
  selectedPlates: string[];
  onToggle: (plate: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  function openPicker() {
    const r = btnRef.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 6, left: r.left });
    setOpen(true);
  }

  const registered = vehicles.filter((v) => v.plate);

  return (
    <>
      <button ref={btnRef} type="button" className="rs-vehicle-add-btn" title="Afegeix un vehicle" onClick={openPicker}>
        + Vehicle
      </button>
      {open && mounted && pos && createPortal(
        <>
          <div className="year-picker-overlay" onClick={() => setOpen(false)}></div>
          <div className="year-dropdown cf-band-dropdown rs-vehicle-dropdown-panel" style={{ position: "fixed", top: pos.top, left: pos.left }} onClick={(e) => e.stopPropagation()}>
            {registered.length === 0 ? (
              <div className="cf-band-noresults">El grup no té cap vehicle registrat</div>
            ) : registered.map((v) => {
              const selected = selectedPlates.includes(v.plate);
              const label = [[v.type, v.brand, v.color].filter(Boolean).join(" "), v.owner, v.plate].filter(Boolean).join(" · ");
              return (
                <button key={v.plate} type="button" className={"rs-vehicle-chip" + (selected ? " active" : "")}
                  onClick={() => onToggle(v.plate)}
                >{label}</button>
              );
            })}
          </div>
        </>,
        document.body
      )}
    </>
  );
}

// Selecció de vehicles ja marcats (matrícules separades per comes) + botó
// per afegir-ne més — compartit entre "Número de vehicles" i el pàrquing
// de l'allotjament.
// readOnly (nomes el formulari públic de regidor): mostra les matrícules
// ja triades des del formulari normal, però sense poder-les treure ni
// afegir-ne — triar quins vehicles hi van és cosa de l'agència, no de qui
// omple el formulari des de fora.
export function VehicleChips({ vehicles, plates, onChange, readOnly }: { vehicles: Vehicle[]; plates: string; onChange: (plates: string) => void; readOnly?: boolean }) {
  const currentPlates = (plates || "").split(",").map((p) => p.trim()).filter(Boolean);
  const registered = vehicles.filter((v) => v.plate);
  // Sense cap vehicle registrat al grup, "+ Vehicle" deixa escriure la matrícula.
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  function toggle(plate: string) {
    const set = new Set(currentPlates);
    if (set.has(plate)) set.delete(plate); else set.add(plate);
    onChange(Array.from(set).join(", "));
  }
  function addTyped() {
    const plate = draft.replace(/[,;]+/g, " ").trim().toUpperCase();
    if (plate && !currentPlates.includes(plate)) onChange([...currentPlates, plate].join(", "));
    setDraft(""); setTyping(false);
  }
  return (
    <>
      {currentPlates.map((plate) => {
        const v = vehicles.find((x) => x.plate === plate);
        return (
          <span key={plate} className="rs-vehicle-chip active">
            {readOnly || !v ? plate : [[v.type, v.brand, v.color].filter(Boolean).join(" "), v.plate].filter(Boolean).join(" · ")}
            {!readOnly && <button type="button" className="rs-vehicle-chip-remove" title="Treu aquest vehicle" onClick={() => toggle(plate)}><XIcon /></button>}
          </span>
        );
      })}
      {!readOnly && (registered.length ? <VehiclePickerButton vehicles={vehicles} selectedPlates={currentPlates} onToggle={toggle} />
        : typing ? (
          <input className="field-input rs-plate-input" type="text" autoFocus placeholder="Matrícula" aria-label="Matrícula del vehicle" value={draft}
            onChange={(e) => setDraft(e.target.value)} onBlur={addTyped}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTyped(); } else if (e.key === "Escape") { setDraft(""); setTyping(false); } }} />
        ) : (
          <button type="button" className="rs-vehicle-add-btn" title="Escriu la matrícula d'un vehicle" onClick={() => setTyping(true)}>+ Vehicle</button>
        ))}
    </>
  );
}

// Cerca de "Recinte" (Google Places) — mateixa cerca que "Ubicació / sala"
// d'Informació general, aquí incrustada a la fila de Lloc.
export function RecinteSearchField({ venue, onVenueCityChange, searchAction, detailsAction, linkAction }: {
  linkAction?: ReadMapsLink;
  venue: string;
  onVenueCityChange: (v: { name: string; city?: string; street?: string; housenumber?: string }) => void;
  searchAction: (query: string) => Promise<GeoResult[]>;
  detailsAction: (placeId: string) => Promise<PlaceDetails | null>;
}) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<GeoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current);
    const q = search.trim();
    if (q.length < 2 || mapsLinkIn(q)) { setResults([]); setSearching(false); return; }
    setSearching(true);
    timer.current = window.setTimeout(async () => {
      const r = await searchAction(q);
      setResults(r);
      setSearching(false);
    }, 300);
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [search, searchAction]);

  const link = useMapsLink(dropdownOpen ? search : "", linkAction, (p) => { onVenueCityChange({ name: p.name || p.street || p.address, city: p.city, street: p.street }); setDropdownOpen(false); });
  async function selectVenue(placeId: string) {
    setResolving(placeId);
    const details = await detailsAction(placeId);
    setResolving(null);
    setDropdownOpen(false);
    if (!details) return;
    onVenueCityChange(details);
  }

  return (
    <div style={{ position: "relative" }}>
      <input
        className="field-input" type="text" autoComplete="off" placeholder="Cerca un recinte…"
        value={dropdownOpen ? search : venue}
        onFocus={() => { setSearch(venue); setDropdownOpen(true); }}
        onChange={(e) => setSearch(e.target.value)}
      />
      {dropdownOpen && (
        <>
          <div className="year-picker-overlay" onClick={() => { if (!search.trim() && venue) onVenueCityChange({ name: "" }); setDropdownOpen(false); }}></div>
          <div className="year-dropdown cf-band-dropdown" onClick={(e) => e.stopPropagation()}>
            {search.trim().length < 2 ? (
              <div className="cf-band-noresults">Escriu almenys 2 lletres… (o deixa-ho buit i tanca per esborrar)</div>
            ) : link ? (
              <div className="cf-band-noresults">{link === "busy" ? "Llegint l'enllaç de Google Maps…" : "No s'ha pogut treure el lloc de l'enllaç."}</div>
            ) : searching ? (
              <div className="cf-band-noresults">Cercant…</div>
            ) : results.length ? results.map((v) => (
              <button key={v.placeId} type="button" className="year-option" disabled={resolving === v.placeId}
                onClick={() => selectVenue(v.placeId)}>{resolving === v.placeId ? "Carregant…" : v.description}</button>
            )) : <div className="cf-band-noresults">Cap recinte coincideix</div>}
          </div>
        </>
      )}
    </div>
  );
}

// Cerca d'"Adreça" (Photon) — ajuda per validar, no substitueix el text
// lliure (mai obliga a triar-ne un resultat).
// Adreça d'un lloc fix del full de ruta (Actuació, Descàrrega, Pàrquing): el
// que s'hi escriu val, però només és "comprovada" (amb coordenades, i surt al
// mapa del viatge) si es tria de la llista del cercador.
// Un enllaç de Google Maps enganxat a la casella (vegeu src/lib/maps-link.ts).

export function CheckedAddressField({ value, verified, label = "Adreça", searchAction, linkAction, onText, onPick, after, okText = "Adreça comprovada", asText = false, onAsText }: {
  value: string; verified: boolean; label?: string; after?: React.ReactNode; // al costat de la casella (el botó del mapa)
  okText?: string; // l'avís quan està comprovada
  searchAction: (query: string) => Promise<VenueResult[]>;
  // Si s'hi enganxa un enllaç de Google Maps, en treu l'adreça i el punt.
  linkAction?: ReadMapsLink;
  onText: (v: string) => void;
  onPick: (v: LinkPlace) => void;
  // Un restaurant també pot ser un text («Pizzes al camerino»): la llista ho
  // ofereix i llavors no es demana comprovar res.
  asText?: boolean; onAsText?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<VenueResult[]>([]);
  const [state, setState] = useState<"" | "busy" | "fail">("");
  const seq = useRef(0);
  const isLink = !!mapsLinkIn(search);
  useEffect(() => {
    const n = ++seq.current, q = search.trim();
    if (q.length < 3 || mapsLinkIn(q)) { setResults([]); setState(""); return; }
    setState("busy");
    const timer = window.setTimeout(async () => {
      try { const r = await searchAction(q); if (n === seq.current) { setResults(r); setState(""); } }
      catch { if (n === seq.current) setState("fail"); }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search, searchAction]);
  // Un enllaç enganxat no es busca com a text: se'n llegeix el lloc.
  const link = useMapsLink(search, linkAction, (p) => { onPick(p); setSearch(""); setOpen(false); });
  const shown = open && search.trim().length >= 3 && !isLink;
  const ok = !!value.trim() && verified && !link;
  return (
    <div className="rs-checked-address">
      <div className="rs-address-line">
      <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
        <input className={"field-input" + (ok ? " rs-address-ok" : "")} type="text" autoComplete="off" placeholder="Enllaç de Google Maps" value={value} aria-label={label}
          title={ok ? okText : undefined}
          onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
          onChange={(e) => { setSearch(e.target.value); setOpen(true); onText(e.target.value); }} />
        {/* Comprovada: un tic verd just després del text (una còpia invisible del
            text el col·loca al seu lloc), en comptes d'un avís a sota. */}
        {ok && <span className="rs-address-tick" aria-hidden="true"><span className="rs-address-tick-text">{value}</span><TickIcon /></span>}
        {ok && <span className="sr-only">{okText}</span>}
        {shown && (
          // Sense el preventDefault, clicar un resultat faria perdre el focus i
          // la llista es tancaria abans de triar-lo.
          <div className="year-dropdown cf-band-dropdown" onMouseDown={(e) => e.preventDefault()}>
            {state === "busy" ? <div className="cf-band-noresults">Cercant…</div>
              : state === "fail" ? <div className="cf-band-noresults">El cercador no respon. Torna-ho a provar.</div>
              : results.length ? results.map((v) => (
                <button key={v.placeId} type="button" className="year-option" onClick={() => {
                  onPick({ address: v.description, name: v.name, ...(v.lat != null && v.lon != null ? { lat: v.lat, lon: v.lon } : {}) });
                  setSearch(""); setOpen(false);
                }}>{v.description}</button>
              )) : <div className="cf-band-noresults">Cap adreça hi coincideix. Prova-ho amb el carrer i la població.</div>}
            {onAsText && !asText && <button type="button" className="year-option rs-as-text" onClick={() => { onAsText(); setSearch(""); setOpen(false); }}><Icon name="pencil" /> Deixa-ho com a text</button>}
          </div>
        )}
      </div>
      {after}
      </div>
      {link === "busy" ? <div className="rs-address-hint">Llegint l&apos;enllaç de Google Maps…</div>
        : link === "fail" ? <div className="rs-address-hint warn">No s&apos;ha pogut treure l&apos;adreça de l&apos;enllaç. Escriu-la i tria-la de la llista.</div>
        : value.trim() && !verified && !asText && <div className="rs-address-hint warn">Tria l&apos;adreça de la llista per comprovar-la.
          {onAsText && !shown && <button type="button" className="rs-as-text-btn" onClick={() => { onAsText(); setSearch(""); }}>Deixa-ho com a text</button>}</div>}
    </div>
  );
}

// Detalls: un apartat extra al final del full de ruta, opcional (no compta per
// completar-lo), per a tot el que no té lloc enlloc més. Es desa com llocNotes.
export function LlocNotesField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <textarea className="field-input rs-notes" rows={3} aria-label="Detalls" placeholder="Qualsevol altra cosa a tenir en compte" value={value}
      onChange={(e) => onChange(e.target.value)} />
  );
}

// Obre el lloc a Google Maps, per comprovar que l'adreça és la bona.
export function MapsCheckButton({ query, at }: { query: string; at?: MapPoint | null }) {
  const q = query.trim();
  if (!q) return <span className="rs-mini-btn rs-maps-btn off" title="Encara no hi ha cap adreça" aria-hidden="true"><Icon name="map" /></span>;
  return (
    <a className="rs-mini-btn rs-maps-btn" href={mapsLinkIn(q) || mapsHrefFor("google", q, at)}
      target="_blank" rel="noreferrer" title="Obre-ho a Google Maps" aria-label="Obre-ho a Google Maps"><Icon name="map" /></a>
  );
}

// Bloc sencer de l'Allotjament dins Hospitalitat: cerca/autoemplenat
// d'hotel, telèfon, enllaç de Google Maps, check-in/out i pàrquing +
// esmorzar amb els seus propis tick/creu.
// "A càrrec de: Grup/Promotor" — qui gestiona l'allotjament. Compartit
// (formulari normal i de regidor); el que canvia és què es pot veure/tocar
// segons qui hi és a càrrec, no el propi interruptor.
export function ArrangedByToggle({ value, onChange }: { value: "grup" | "promotor" | undefined; onChange: (v: "grup" | "promotor") => void }) {
  return (
    <div className="rs-arranged-toggle">
      <button type="button" className={"rs-arranged-btn" + (value === "grup" ? " active" : "")} aria-pressed={value === "grup"} onClick={() => onChange("grup")}>Grup</button>
      <button type="button" className={"rs-arranged-btn" + (value === "promotor" ? " active" : "")} aria-pressed={value === "promotor"} onClick={() => onChange("promotor")}>Promotor</button>
    </div>
  );
}

type HotelProps = {
  item: HospitalitatItem;
  vehicles: Vehicle[];
  onUpdate: (patch: Partial<HospitalitatItem>) => void;
  addressSearchAction: (query: string) => Promise<VenueResult[]>;
  mapsLinkAction?: ReadMapsLink;
  showParking?: boolean;
  parkingVehiclesEditable?: boolean;
};
const HotelBy = ({ item, onUpdate }: Pick<HotelProps, "item" | "onUpdate">) => (
  <div className="cd-f wide"><span className="cd-flabel">A càrrec de</span><div className="rs-hotel-ctl"><ArrangedByToggle value={item.arrangedBy} onChange={(v) => onUpdate({ arrangedBy: v })} /></div></div>
);
// Els camps de l'allotjament. També surten a la pantalla de l'esdeveniment, per
// afegir-lo sense obrir el formulari.
export function HotelFields({ item, vehicles, onUpdate, addressSearchAction, mapsLinkAction, showParking = true, parkingVehiclesEditable = true }: HotelProps) {
  const address = (item.location || "").trim(), verified = typeof item.lat === "number" && typeof item.lon === "number" && !!address;
  const included = item.included === true, breakfastAvailable = item.breakfastAvailable === true;
  return (
    <div className="rs-hotel-fields">
      <div className="cd-f wide">
        <span className="cd-flabel">Lloc</span>
        <CheckedAddressField
          value={item.value} verified={verified} label="Hotel, adreça o enllaç de Google Maps"
          searchAction={addressSearchAction} linkAction={mapsLinkAction}
          okText={address && address !== item.value.trim() ? `Adreça comprovada: ${address}` : "Adreça comprovada"}
          onText={(v) => onUpdate({ value: v, location: "", lat: undefined, lon: undefined, placeId: undefined })}
          onPick={(p) => onUpdate({ value: (p.name || "").trim() || p.address, location: p.address, lat: p.lat, lon: p.lon, placeId: p.placeId })}
          after={<MapsCheckButton query={address || item.value.trim()} at={address ? item : null} />}
        />
      </div>
      {included && (
        <>
          <label className="cd-f wide"><span className="cd-flabel">Telèfon</span>
            <input className="field-input" type="tel" value={item.phone || ""} onChange={(e) => onUpdate({ phone: e.target.value })} /></label>
          <div className="cd-f"><span className="cd-flabel">Check-in</span><div className="rs-hotel-ctl"><TimePairInput title="Check-in" suggest="15:00" value={item.checkIn || ""} onChange={(v) => onUpdate({ checkIn: v })} /></div></div>
          <div className="cd-f"><span className="cd-flabel">Check-out</span><div className="rs-hotel-ctl"><TimePairInput title="Check-out" suggest="11:00" value={item.checkOut || ""} onChange={(v) => onUpdate({ checkOut: v })} /></div></div>
          <div className="cd-f wide"><span className="cd-flabel">Esmorzar</span>
            <div className="rs-hotel-ctl">
              <TickCrossButtons value={item.breakfastAvailable} onChange={(v) => onUpdate({ breakfastAvailable: v })} />
              {breakfastAvailable && <TimePairInput title="Esmorzar" suggest="09:00" value={item.breakfastTime || ""} onChange={(v) => onUpdate({ breakfastTime: v })} />}
            </div></div>
          {showParking && (
            <div className="cd-f wide"><span className="cd-flabel">Pàrquing</span>
              <div className="rs-hotel-ctl">
                <TickCrossButtons value={item.parkingAvailable} onChange={(v) => onUpdate({ parkingAvailable: v })} />
                <VehicleChips vehicles={vehicles} plates={item.parkingPlates || ""} onChange={(plates) => onUpdate({ parkingPlates: plates })} readOnly={!parkingVehiclesEditable} />
              </div></div>
          )}
          <HotelBy item={item} onUpdate={onUpdate} />
        </>
      )}
    </div>
  );
}

export function HotelBlock({ item, vehicles, onUpdate, addressSearchAction, mapsLinkAction, showParking = true, parkingVehiclesEditable = true, restrictToNameForGroup = false, fixed = false }: {
  fixed?: boolean; // fitxa del bolo: una línia com la resta i, si n'hi ha, els camps amb nom
  item: HospitalitatItem;
  vehicles: Vehicle[];
  onUpdate: (patch: Partial<HospitalitatItem>) => void;
  // La mateixa cerca que els llocs de Lloc: nom, adreça o enllaç de Google Maps.
  addressSearchAction: (query: string) => Promise<VenueResult[]>;
  mapsLinkAction?: ReadMapsLink;
  showParking?: boolean;
  // false només al formulari públic de regidor — es veu si hi ha
  // pàrquing (Sí/No), però no quins vehicles concrets hi van ni es pot
  // triar-los (mateix criteri que "Número de vehicles" a la secció Lloc).
  parkingVehiclesEditable?: boolean;
  // true només al formulari públic de regidor — quan és el grup qui té
  // l'allotjament a càrrec seu, el regidor només en veu el nom (sense
  // poder-lo editar ni veure telèfon/adreça/check-in-out/esmorzar).
  restrictToNameForGroup?: boolean;
}) {
  // Comprovat: triat del cercador o d'un enllaç (amb el punt), i el nom no
  // s'ha tocat després.
  const verified = typeof item.lat === "number" && typeof item.lon === "number" && !!(item.location || "").trim();
  const address = (item.location || "").trim();

  const included = item.included === true;
  const breakfastAvailable = item.breakfastAvailable === true;
  // Al formulari de regidor, quan el grup té l'allotjament a càrrec seu
  // (no el promotor), el regidor només en veu el nom — no telèfon, adreça,
  // check-in/out ni esmorzar, i tampoc el pot canviar.
  const restricted = restrictToNameForGroup && item.arrangedBy === "grup";

  if (fixed) {
    // La mateixa targeta que un restaurant de Dietes (vegeu MealBlocks).
    const hotel = item.value.trim();
    const card = (fields: React.ReactNode) => (
      <div className="rs-meals">
        <FoldCard id="hotel" icon={<Icon name="sleep" />} title="Hotel" label={hotel ? `Hotel: ${hotel}` : "Hotel"} line={[hotel || "Encara per decidir"]} done={!!hotel}
          warn={hotel && !restricted && !verified ? "L'adreça no està comprovada" : undefined}>{fields}</FoldCard>
      </div>
    );
    return (
      <div className="rs-hosp-line rs-hosp-hotel">
        <span className="rs-hosp-name">{item.label}</span>
        <TickCrossButtons value={item.included} onChange={(v) => onUpdate({ included: v })} />
        {restricted ? card(
          <div className="rs-hotel-fields">
            <div className="cd-f wide"><span className="cd-flabel">Lloc</span><div className="rs-hotel-ctl">{item.value.trim() || "Encara per decidir"}</div></div>
            {included && <HotelBy item={item} onUpdate={onUpdate} />}
          </div>
        ) : (included || !!item.value.trim()) && card(
          <HotelFields item={item} vehicles={vehicles} onUpdate={onUpdate} addressSearchAction={addressSearchAction} mapsLinkAction={mapsLinkAction}
            showParking={showParking} parkingVehiclesEditable={parkingVehiclesEditable} />
        )}
      </div>
    );
  }

  return (
    <div className="rs-hotel-subgroup">
      {/* Alineats per dalt: sota el nom hi pot haver l'avís de l'adreça. */}
      <div className="rs-hotel-head" style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
        <span className="rs-hosp-fixed-label" style={{ flex: "none" }}>{item.label}</span>
        <TickCrossButtons value={item.included} onChange={(v) => onUpdate({ included: v })} />
        {restricted ? (
          <div className="field-input" style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center" }}>{item.value || "—"}</div>
        ) : (
          <div style={{ flex: 1, minWidth: 0 }}>
            <CheckedAddressField
              value={item.value} verified={verified} label="Nom, adreça o enllaç de Google Maps"
              searchAction={addressSearchAction} linkAction={mapsLinkAction}
              okText={address && address !== item.value.trim() ? `Adreça comprovada: ${address}` : "Adreça comprovada"}
              // Escrit a mà: és el nom, però ja no té cap adreça comprovada.
              onText={(v) => onUpdate({ value: v, location: "", lat: undefined, lon: undefined, placeId: undefined })}
              onPick={(p) => onUpdate({ value: (p.name || "").trim() || p.address, location: p.address, lat: p.lat, lon: p.lon, placeId: p.placeId })}
              after={<MapsCheckButton query={address || item.value.trim()} at={address ? item : null} />}
            />
          </div>
        )}
        {included && !restricted && (
          <input className="field-input" style={{ flex: 1, minWidth: 0 }} type="text" placeholder="Telèfon de l'allotjament" value={item.phone || ""}
            onChange={(e) => onUpdate({ phone: e.target.value })} />
        )}
      </div>
      {included && (
        <>
          <div className="rs-hotel-parking-row">
            <span className="rs-hosp-fixed-label" style={{ flex: "none" }}>A càrrec de</span>
            <ArrangedByToggle value={item.arrangedBy} onChange={(v) => onUpdate({ arrangedBy: v })} />
          </div>
          {!restricted && (
            <>
              <div className="rs-hotel-specs-row">
                <div className="rs-hotel-checkinout-item">
                  <span className="rs-col-label" style={{ textAlign: "left" }}>Check-in</span>
                  <TimePairInput title="Check-in" suggest="15:00" value={item.checkIn || ""} onChange={(v) => onUpdate({ checkIn: v })} />
                </div>
                <div className="rs-hotel-checkinout-item">
                  <span className="rs-col-label" style={{ textAlign: "left" }}>Check-out</span>
                  <TimePairInput title="Check-out" suggest="11:00" value={item.checkOut || ""} onChange={(v) => onUpdate({ checkOut: v })} />
                </div>
              </div>
              {showParking && (
                <div className="rs-hotel-parking-row">
                  <span className="rs-hosp-fixed-label" style={{ flex: "none" }}>Pàrquing</span>
                  <TickCrossButtons value={item.parkingAvailable} onChange={(v) => onUpdate({ parkingAvailable: v })} />
                  <VehicleChips vehicles={vehicles} plates={item.parkingPlates || ""} onChange={(plates) => onUpdate({ parkingPlates: plates })} readOnly={!parkingVehiclesEditable} />
                </div>
              )}
              <div className="rs-hotel-parking-row">
                <span className="rs-hosp-fixed-label" style={{ flex: "none" }}>Esmorzar</span>
                <TickCrossButtons value={item.breakfastAvailable} onChange={(v) => onUpdate({ breakfastAvailable: v })} />
                {breakfastAvailable && <TimePairInput title="Esmorzar" suggest="09:00" value={item.breakfastTime || ""} onChange={(v) => onUpdate({ breakfastTime: v })} />}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

type FieldRowContext = {
  venue: string;
  onVenueCityChange: (v: { name: string; city?: string; street?: string; housenumber?: string }) => void;
  address: string;
  onAddressChange: (v: string) => void;
  vehicles: Vehicle[];
  // false només al formulari públic de regidor — hi veu les matrícules ja
  // triades des del formulari normal, però no en pot triar ni treure cap.
  vehiclesEditable?: boolean;
  // false només al formulari públic de regidor — l'estat i les notes del
  // "Contra rider" només els pot canviar l'agència; el promotor només hi
  // penja el document (vegeu el botó "Contra rider" a PublicShareForm).
  contraRiderEditable?: boolean;
  venueSearchAction: (query: string) => Promise<GeoResult[]>;
  venueDetailsAction: (placeId: string) => Promise<PlaceDetails | null>;
  addressSearchAction: (query: string) => Promise<VenueResult[]>;
  mapsLinkAction?: ReadMapsLink;
  // A la fitxa del bolo, l'Actuació és la mateixa casella que el Recinte
  // d'Informació: si se'n passa una, es fa servir aquesta.
  actuacioField?: React.ReactNode;
};

// Una fila de Lloc/Detalls tècnics — la mateixa lògica (Recinte i Adreça
// amb cerca en directe, Número de vehicles amb el picker, Descàrrega/
// Parking amb enllaç de Maps a part, Pantalla LED i Contra rider amb els
// seus controls propis) tant a RouteSheetEditor com a PublicShareForm.
// Quants vehicles calen i quins: va sol o dins del Pàrquing (vegeu llocPack).
export function VehicleCountField({ item, ctx, onChange }: { item: LlocItem; ctx: Pick<FieldRowContext, "vehicles" | "vehiclesEditable">; onChange: (patch: Partial<LlocItem>) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, flexWrap: "wrap" }}>
      <NumberField
        className="field-input rs-vehicle-count-input" showZero placeholder="N."
        title="Quants vehicles calen (normalment entre 1 i 5)" aria-label="Número de vehicles"
        value={item.value}
        onChange={(_, value) => onChange({ value })}
      />
      <VehicleChips vehicles={ctx.vehicles} plates={item.plates || ""} onChange={(plates) => onChange({ plates })} readOnly={ctx.vehiclesEditable === false} />
    </div>
  );
}

// El Pàrquing i el Número de vehicles van junts: els vehicles són els detalls
// del pàrquing. "inside" diu quina fila de vehicles va dins de cada pàrquing, i
// "skip", les que llavors no es pinten soles.
export function llocPack(items: LlocItem[]): { inside: Map<number, number>; skip: Set<number> } {
  const parking = items.findIndex(isParkingItem), count = items.findIndex(isCountItem);
  return parking >= 0 && count >= 0 ? { inside: new Map([[parking, count]]), skip: new Set([count]) } : { inside: new Map(), skip: new Set() };
}

export function FieldRow({ section, item, ctx, onChange, onRemove, dragProps, vehicles, fixed = false, editName = false }: {
  section: "lloc" | "tecnic";
  item: LlocItem | TecnicItem;
  ctx: FieldRowContext;
  vehicles?: { item: LlocItem; onChange: (patch: Partial<LlocItem>) => void }; // només al Pàrquing
  // Fitxa del bolo: el nom del camp és un text fix i només s'omple el valor.
  // Els noms, l'ordre i els camps es canvien amb el llapis (vegeu ParamList).
  fixed?: boolean;
  editName?: boolean; // amb "fixed": el nom s'hi edita i la fila es pot treure (formulari del promotor)
  onChange: (patch: Partial<LlocItem & TecnicItem>) => void;
  onRemove: () => void;
  dragProps: { onDragStart: () => void; onDragOver: (e: React.DragEvent) => void; onDrop: (e: React.DragEvent) => void; onDragEnd: () => void };
}) {
  const isPantallaLed = section === "tecnic" && item.label && item.label.trim().toLowerCase() === "pantalla led";
  const isContrarider = section === "tecnic" && item.label && item.label.trim().toLowerCase() === "contra rider";
  // El camp "Recinte" és el mateix que "Ubicació / sala" a Informació — no
  // un camp de text lliure com la resta, sinó la mateixa cerca de
  // recintes, en aquesta mateixa fila (no se n'afegeix cap de nova).
  const isRecinte = section === "lloc" && item.label && item.label.trim().toLowerCase() === "recinte";
  const kind = section !== "lloc" ? "" : isParkingItem(item as LlocItem) ? "parking" : llocKind(item.label);
  const isAdreça = section === "lloc" && isActuacioItem(item as LlocItem);
  const isVehicleCount = section === "lloc" && isCountItem(item as LlocItem);
  // Descàrrega/Pàrquing: adreça comprovada i, a sota, detalls de text lliure.
  // L'enllaç de Google Maps d'abans es conserva per al botó del mapa.
  // Totes les files de Lloc són llocs amb adreça, es diguin com es diguin.
  const isLinkField = section === "lloc" && !isRecinte && isPlaceItem(item as LlocItem);
  const lloc = item as LlocItem;
  const coords = (a: string | undefined) => !!a && a.trim() === (lloc.address || "").trim() && typeof lloc.lat === "number" && typeof lloc.lon === "number";
  const control = isPantallaLed ? (
        <input className="field-input" style={{ flex: 1, minWidth: 0 }} type="text" placeholder="Mida (p.ex. 3x2m)" value={item.value}
          onChange={(e) => onChange({ value: e.target.value })} />
      ) : isContrarider ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
          {ctx.contraRiderEditable === false ? (
            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
              <span className={"rs-status-btn" + ((item as TecnicItem).status ? " rs-status-" + (item as TecnicItem).status : "")} title="Només l'agència pot canviar l'estat">
                {(item as TecnicItem).status ? CONTRA_STATUS_LABELS[(item as TecnicItem).status as string] : "Sense revisar"}
              </span>
              <div className="field-input" style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", color: "var(--text-faint)" }}>{item.value || "—"}</div>
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
              <button type="button"
                className={"rs-status-btn" + ((item as TecnicItem).status ? " rs-status-" + (item as TecnicItem).status : "")}
                title="Clica per canviar l'estat"
                onClick={() => onChange({ status: nextContraStatus((item as TecnicItem).status) })}>
                {(item as TecnicItem).status ? CONTRA_STATUS_LABELS[(item as TecnicItem).status as string] : "Sense revisar"}
              </button>
              <input className="field-input" style={{ flex: 1, minWidth: 0 }} type="text" placeholder="Notes" value={item.value}
                onChange={(e) => onChange({ value: e.target.value })} />
            </div>
          )}
          {/* Document de contrarider penjat des del formulari públic de
              regidor — al normal es pot obrir (hi ha sessió), al de
              regidor és només informatiu (no hi tindria accés). */}
          {(item as TecnicItem).counterFileName && (
            ctx.contraRiderEditable === false ? (
              <span className="rs-counter-file-badge"><Icon name="paperclip" /> {(item as TecnicItem).counterFileName}</span>
            ) : (
              <a className="rs-counter-file-badge" href={(item as TecnicItem).counterFileUrl} target="_blank" rel="noreferrer"><Icon name="paperclip" /> {(item as TecnicItem).counterFileName}</a>
            )
          )}
        </div>
      ) : isVehicleCount ? (
        <VehicleCountField item={item as LlocItem} ctx={ctx} onChange={onChange} />
      ) : isRecinte ? (
        <RecinteSearchField venue={ctx.venue} onVenueCityChange={ctx.onVenueCityChange} searchAction={ctx.venueSearchAction} detailsAction={ctx.venueDetailsAction} linkAction={ctx.mapsLinkAction} />
      ) : isAdreça && ctx.actuacioField ? (
        <div className="rs-place-cell">{ctx.actuacioField}</div>
      ) : isAdreça ? (
        <div className="rs-place-cell">
          {/* L'adreça és la del concert (Informació general); aquí només s'hi
              guarden les coordenades de l'adreça triada. */}
          <CheckedAddressField value={ctx.address} verified={coords(ctx.address)} label="Adreça de l'actuació" searchAction={ctx.addressSearchAction} linkAction={ctx.mapsLinkAction}
            onText={ctx.onAddressChange}
            onPick={(v) => { ctx.onAddressChange(v.address); onChange({ address: v.address, lat: v.lat, lon: v.lon, placeId: v.placeId }); }}
            after={<MapsCheckButton query={ctx.address} at={coords(ctx.address) ? lloc : null} />} />
        </div>
      ) : isLinkField ? (
        <div className="rs-place-cell">
          <div className="rs-place-fields">
            <CheckedAddressField value={lloc.address || ""} verified={coords(lloc.address)} label={kind === "parking" ? "Adreça del pàrquing" : kind === "descarrega" ? "Adreça de la descàrrega" : "Adreça, nom del lloc o enllaç de Google Maps"}
              searchAction={ctx.addressSearchAction} linkAction={ctx.mapsLinkAction}
              onText={(v) => onChange({ address: v, lat: undefined, lon: undefined, placeId: undefined })}
              onPick={(v) => onChange({ address: v.address, lat: v.lat, lon: v.lon, placeId: v.placeId })}
              after={<MapsCheckButton query={(lloc.address || "").trim() || (lloc.link || "").trim()} at={coords(lloc.address) ? lloc : null} />} />
            {vehicles && (
              <div className="rs-parking-vehicles">
                <span>Vehicles</span>
                <VehicleCountField item={vehicles.item} ctx={ctx} onChange={vehicles.onChange} />
              </div>
            )}
          </div>
        </div>
      ) : (
        <input className="field-input" type="text" value={item.value}
          onChange={(e) => onChange({ value: e.target.value })} />
      );
  // A l'esquerra de l'adreça, la mateixa icona que al mapa.
  const value = section === "lloc" && !isVehicleCount ? <div className="rs-with-icon"><span className="rs-lloc-icon"><PlaceDot icon={llocIcon(lloc)} gig={isAdreça} color={llocColor(lloc)} /></span>{control}</div> : control;
  if (fixed) {
    const label = (item.label || "").trim();
    const half = section === "tecnic" && ["mesures escenari", "tarimes"].includes(label.toLowerCase());
    return (
      <div className={"rs-ff" + (editName ? " named" : half ? " half" : "")} data-place={section === "lloc" ? (isAdreça ? "actuacio" : lloc.id) : undefined}>
        {editName ? <NameCell name={item.label} onName={(v) => onChange({ label: v })} onRemove={onRemove} /> : <span className="rs-ff-label">{label || "Camp sense nom"}</span>}
        <div className="rs-ff-value" role="group" aria-label={label || "Camp sense nom"}>
          {isPantallaLed && <TickCrossButtons value={(item as TecnicItem).included} onChange={(v) => onChange({ included: v })} />}
          {value}
        </div>
      </div>
    );
  }
  return (
    <div className="rs-field-row" {...dragProps}>
      <DragHandle onDragStart={dragProps.onDragStart} />
      {isPantallaLed ? (
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <input className="field-input" style={{ flex: 1, minWidth: 0 }} type="text" placeholder="Camp" value={item.label}
            onChange={(e) => onChange({ label: e.target.value })} />
          <TickCrossButtons value={(item as TecnicItem).included} onChange={(v) => onChange({ included: v })} />
        </div>
      ) : (
        <input className="field-input" type="text" placeholder="Camp (p.ex. Adreça)" value={item.label}
          onChange={(e) => onChange({ label: e.target.value })} />
      )}
      {value}
      <button type="button" className="rs-mini-btn danger" title="Elimina" onClick={onRemove}><XIcon /></button>
    </div>
  );
}

// Una fila de Contactes — càrrec, nom (amb suggeriments si es passen
// contactes ja desats — el formulari públic hi passa sempre una llista
// buida, perquè qui l'omple des de fora no en veu ni en tria cap: seria
// una fuita de dades), empresa i telèfon.
export function ContactRow({ item, contacts, onChange, onRemove, dragProps, searchAction, onCreateContact, stacked = false }: {
  stacked?: boolean; // fitxa del bolo: cada dada amb el seu nom (al mòbil, una per línia)
  item: { role: string; name: string; phone: string; company: string };
  contacts: Contact[];
  onChange: (patch: Partial<{ role: string; name: string; phone: string; company: string }>) => void;
  onRemove?: () => void;
  dragProps?: { onDragStart: () => void; onDragOver: (e: React.DragEvent) => void; onDrop: (e: React.DragEvent) => void; onDragEnd: () => void };
  // Font remota de contactes (formulari públic: cerca validada per l'enllaç, i només pel nom).
  searchAction?: (q: string) => Promise<Contact[]>;
  // Crea un contacte nou (a Contactes de l'agència) amb el que hi ha escrit
  // a la fila, i omple la fila amb el resultat.
  onCreateContact?: (item: { role: string; name: string; phone: string; company: string }) => Promise<Contact | null>;
}) {
  const fill = (c: Contact) => onChange({ name: c.name, role: c.role || item.role, phone: c.phone || item.phone, company: c.company || item.company });
  const onCreate = onCreateContact ? async (name: string) => { const c = await onCreateContact({ ...item, name }); if (c) fill(c); } : undefined;
  // A dins de l'app, cada camp suggereix contactes desats (vegeu ContactField).
  const form = useContactForm({ fields: { name: item.name, role: item.role, company: item.company, phone: item.phone }, contacts, onChange, onCreate });
  const field = (key: "name" | "role" | "company" | "phone", label: string) => {
    if (!searchAction) return <ContactField form={form} field={key} label={label} placeholder={stacked ? "" : label} />;
    if (key === "name") return <ContactAutocomplete className="field-input" placeholder={stacked ? "" : label} value={item.name} searchAction={searchAction} onNameChange={(v) => onChange({ name: v })} onPick={fill} onCreate={onCreate} />;
    return <input className="field-input" type={stacked && key === "phone" ? "tel" : "text"} aria-label={label} placeholder={stacked ? "" : label} value={item[key]} onChange={(e) => onChange({ [key]: e.target.value })} />;
  };
  if (stacked) {
    const who = item.name.trim() || "aquest contacte";
    return (
      <div className="rs-contact-card" {...dragProps}>
        {dragProps && <DragHandle onDragStart={dragProps.onDragStart} />}
        <div className="cd-f"><span className="cd-flabel">Nom</span>{field("name", "Nom")}</div>
        <div className="cd-f"><span className="cd-flabel">Càrrec</span>{field("role", "Càrrec")}</div>
        <div className="cd-f"><span className="cd-flabel">Empresa</span>{field("company", "Empresa")}</div>
        <div className="cd-f"><span className="cd-flabel">Telèfon</span>{field("phone", "Telèfon")}</div>
        {onRemove && <button type="button" className="rs-param-btn danger" aria-label={`Elimina ${who}`} title="Elimina" onClick={onRemove}><XIcon /></button>}
      </div>
    );
  }
  return (
    <div className="rs-contact-row" {...dragProps}>
      {dragProps && <DragHandle onDragStart={dragProps.onDragStart} />}
      {field("role", "Càrrec")}
      {field("name", "Nom")}
      {field("company", "Empresa")}
      {field("phone", "Telèfon")}
      {onRemove && <button type="button" className="rs-mini-btn danger" title="Elimina" onClick={onRemove}><XIcon /></button>}
    </div>
  );
}

// Afegeix una fila a una secció: només un «+» (què afegeix ho diu l'etiqueta).
export function AddRowBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="rs-plus-btn" aria-label={label} title={label} onClick={onClick}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
    </button>
  );
}

// L'inici i la fi d'una fase. Al mòbil, tots dos obren la mateixa finestra; a
// l'ordinador s'escriuen, amb +15' al costat de la fi. Les regles (la fi que es
// posa sola) es miren en sortir de la casella, no a cada xifra.
function PhaseTimes({ phase, start, end, suggest, onTimes }: { phase: string; start: string; end: string; suggest?: string; onTimes: (t: { start?: string; end?: string }) => void }) {
  const phone = usePhone();
  const [side, setSide] = useState<"start" | "end" | null>(null);
  const before = useRef(start);
  const name = phase.trim() || "Fase";
  if (phone) {
    const field = (s: "start" | "end", v: string) => (
      <div className="rs-time-pair"><FieldButton className="field-input rs-time-box" title={`${name}: ${s === "start" ? "inici" : "fi"}`} text={v ? v.slice(0, 5) : "--:--"} empty={!v} onClick={() => setSide(s)} /></div>
    );
    return (
      <>
        {field("start", start)}{field("end", end)}
        {side && <SpanPicker title={name} start={start} end={end} side={side} suggest={suggest} onClose={() => setSide(null)}
          onDone={(s, e) => { if (s !== start || e !== end) onTimes({ ...(s !== start ? { start: s } : {}), ...(e !== end ? { end: e } : {}) }); }} />}
      </>
    );
  }
  return (
    <>
      <div className="rs-time-pair">
        <input type="time" className="field-input rs-time-box" title={`${name}: inici`} aria-label={`${name}: inici`} value={start}
          onFocus={() => { before.current = start; }} onChange={(e) => onTimes({ start: e.target.value })}
          onBlur={() => { const e = endFor(start, end); if (start !== before.current && e !== end) onTimes({ end: e }); before.current = start; }} />
      </div>
      <div className="rs-time-pair rs-time-end">
        <input type="time" className="field-input rs-time-box" title={`${name}: fi`} aria-label={`${name}: fi`} value={end} onChange={(e) => onTimes({ end: e.target.value })} />
        <button type="button" className="rs-quarter" title="Un quart d'hora més" aria-label={`${name}: un quart d'hora més`} disabled={!start && !end} onClick={() => onTimes({ end: laterEnd(start, end) })}>+15&apos;</button>
      </div>
    </>
  );
}

// Les files d'Horaris: s'ordenen arrossegant les tres ratlles, com els camps d'un
// lloc (vegeu useReorder). Moure'n una no li canvia res del que hi ha escrit.
export function PhaseList({ schedule, exactTime, onMove, onSettle, row }: {
  schedule: ScheduleItem[]; exactTime: string;
  onMove: (from: number, to: number) => void;
  onSettle: (next: ScheduleItem[]) => void; // un àpat creat sol, amb l'hora posada, va al seu lloc
  row: (i: number, drag: PhaseDrag) => React.ReactNode;
}) {
  const order = useReorder<HTMLDivElement>(".rs-phase-row", onMove);
  const settle = () => { const next = settleMeals(schedule, exactTime); if (next !== schedule) onSettle(next); };
  // Al mòbil l'hora es tria en una finestra: quan arriba, ja és la bona.
  const phone = usePhone();
  useEffect(() => { if (phone) settle(); });
  return (
    // En sortir de la llista, no a mig escriure: la fila canviaria de lloc sota els dits.
    <div ref={order.list} className={"rs-repeater rs-phase-list" + (order.dragging ? " dragging" : "")} data-rs-section="schedule"
      onBlur={(e) => { if (!order.dragging && !e.currentTarget.contains(e.relatedTarget)) settle(); }}>
      {order.slot && <div className="rs-param-slot" style={order.slot} aria-hidden="true" />}
      {schedule.map((ph, i) => row(i, { grip: order.grip(i, ph.phase.trim() || "aquesta fase"), lifted: order.lifted(i), style: order.style(i) }))}
    </div>
  );
}
export type PhaseDrag = { grip: React.ButtonHTMLAttributes<HTMLButtonElement>; lifted: boolean; style?: React.CSSProperties };

// Una fila d'Horaris. L'hora de la de l'esdeveniment no és a la fila: "start" ja
// ve calculada, i qui rep el canvi la desa on toca (vegeu patchPhase).
export function PhaseRow({ item, start, suggest, onChange, onRemove, drag, showNotes = false, canHighlight = true }: {
  item: ScheduleItem;
  start: string;
  suggest?: string; // l'hora que es proposa si encara no en té cap
  showNotes?: boolean; // columna de Comentaris (fitxa del bolo; només a l'escriptori)
  canHighlight?: boolean; // ressaltar una fase és cosa del grup, no del promotor
  onChange: (patch: Partial<ScheduleItem>) => void;
  onRemove?: () => void;
  drag: PhaseDrag;
}) {
  const hl = canHighlight && !!item.highlight;
  return (
    <div className={"rs-phase-row" + (hl ? " hl" : "") + (showNotes ? " with-notes" : "") + (drag.lifted ? " lifted" : "")} style={drag.style}>
      <div className="rs-param-box">
        <button type="button" className="rs-param-grip" {...drag.grip}><GripIcon /></button>
        <input className={"field-input" + (hl ? " rs-phase-hl" : "")} type="text" placeholder="Fase" value={item.phase} onChange={(e) => onChange({ phase: e.target.value })} />
      </div>
      <PhaseTimes phase={item.phase || ""} start={start} end={item.end || ""} suggest={item.end || suggest} onTimes={onChange} />
      {showNotes && (
        <input className="field-input rs-phase-notes" type="text" placeholder="Comentaris" aria-label={`Comentaris de ${item.phase || "la fase"}`}
          value={item.notes || ""} onChange={(e) => onChange({ notes: e.target.value })} />
      )}
      <div className="rs-phase-actions">
        {canHighlight && <PhaseHighlight on={hl} phase={item.phase} onChange={(v) => onChange({ highlight: v })} />}
        {onRemove && <button type="button" className="rs-mini-btn danger" title="Elimina" onClick={onRemove}><XIcon /></button>}
      </div>
    </div>
  );
}

// Ressalta una fase dels horaris: allà on es mostri, sortirà en negreta i lila.
export function PhaseHighlight({ on, phase, onChange }: { on: boolean; phase: string; onChange: (v: boolean) => void }) {
  return (
    <button type="button" className={"rs-mini-btn rs-phase-hl-btn" + (on ? " on" : "")} aria-pressed={on}
      title="Ressalta-la: la primera ressaltada és l'hora que es veu de l'esdeveniment"
      aria-label={`Ressalta ${phase || "aquesta fase"}. La primera ressaltada és l'hora que es veu de l'esdeveniment`} onClick={() => onChange(!on)}><Icon name="exclamation" size={16} /></button>
  );
}

// Quina hora se'n veurà a tot arreu, a sota dels horaris.
export function ShownHour({ schedule, hour }: { schedule: ScheduleItem[]; hour: HourOf }) {
  const shown = shownHour({ ...hour, routeSheet: { schedule } }), lit = schedule.some((p) => p.highlight && (p.phase || "").trim());
  return (
    <p className="rs-shown-hour">
      <Icon name="exclamation" size={14} />
      <span>{shown ? <>L&apos;esdeveniment surt a les <b>{shown}</b></> : <>L&apos;esdeveniment surt <b>{formatConcertTimePhrase(hour.time || "") || "sense hora"}</b></>}{lit && shown ? ": la primera ressaltada" : ". Ressalta una fase per triar-ne l'hora"}</span>
    </p>
  );
}

const FIXED_HOSP_TOGGLE_LABELS = ["dietes", "catering", "camerino"];
export function isFixedHospLabel(label?: string): boolean {
  return !!label && FIXED_HOSP_TOGGLE_LABELS.indexOf(label.trim().toLowerCase()) !== -1;
}

// El nom d'un camp, editable a la mateixa fila, i la paperera per treure'l (una
// creu es confondria amb el «no» del costat).
function NameCell({ name, onName, onRemove, locked = false }: { name: string; onName: (v: string) => void; onRemove: () => void; locked?: boolean }) {
  return (
    <span className="rs-name-cell">
      <input className="field-input" type="text" placeholder="Nom del camp" aria-label="Nom del camp" value={name} onChange={(e) => onName(e.target.value)} />
      {/* A Hospitalitat, al mòbil només surt mentre es toca el nom: sense el
          preventDefault, es perdria el focus i marxaria abans de prémer-la. */}
      {!locked && <button type="button" className="rs-param-btn danger" aria-label={`Elimina ${name.trim() || "aquest camp"}`} title="Elimina" onMouseDown={(e) => e.preventDefault()} onClick={onRemove}><Icon name="trash" size={15} /></button>}
    </span>
  );
}

// Els detalls d'un camp: una línia que creix cap avall si el text no hi cap.
function GrowField({ value, label, onChange }: { value: string; label: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => { const el = ref.current; if (!el) return; el.style.height = "auto"; el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`; };
  useLayoutEffect(fit, [value]);
  useEffect(() => {
    let width = 0;
    const seen = new ResizeObserver(([e]) => { if (e.contentRect.width !== width) { width = e.contentRect.width; fit(); } });
    seen.observe(ref.current!);
    return () => seen.disconnect();
  }, []);
  return (
    <textarea ref={ref} className="field-input rs-grow" rows={1} placeholder="Detalls" aria-label={`Detalls: ${label}`} value={value}
      onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, " "))} />
  );
}

// Una fila d'Hospitalitat (que no sigui Allotjament, que té el seu propi
// HotelBlock) — Dietes/Catering/Camerino amb etiqueta fixa, la resta amb
// etiqueta editable, totes amb el mateix tick/creu + detalls opcionals.
export function HospRow({ item, onChange, onRemove, dragProps, fixed = false, editName = false, locked = false, children }: {
  locked?: boolean; // aquesta fila no es pot treure
  children?: React.ReactNode; // el que va a sota la fila (els restaurants de Dietes)
  fixed?: boolean; // fitxa del bolo: nom fix i detalls només si n'hi ha (vegeu FieldRow)
  editName?: boolean; // com a FieldRow
  item: HospitalitatItem;
  onChange: (patch: Partial<HospitalitatItem>) => void;
  onRemove: () => void;
  dragProps: { onDragStart: () => void; onDragOver: (e: React.DragEvent) => void; onDrop: (e: React.DragEvent) => void; onDragEnd: () => void };
}) {
  const isFixedToggle = isFixedHospLabel(item.label);
  if (fixed) {
    const label = (item.label || "").trim() || "Camp sense nom";
    return (
      <div className={"rs-hosp-line" + (editName ? " named" : "")}>
        {editName ? <NameCell name={item.label} onName={(v) => onChange({ label: v })} onRemove={onRemove} locked={locked} /> : <span className="rs-hosp-name">{label}</span>}
        {/* Amb la creu no hi ha res a detallar; el que ja hi hagués escrit no s'amaga. */}
        {(item.included === true || !!item.value) && <GrowField label={label} value={item.value} onChange={(v) => onChange({ value: v })} />}
        <TickCrossButtons value={item.included} onChange={(v) => onChange({ included: v })} />
        {children}
      </div>
    );
  }
  return (
    <>
    <div className="rs-field-row" {...dragProps}>
      <DragHandle onDragStart={dragProps.onDragStart} />
      <div className="rs-hosp-label-cell">
        {isFixedToggle ? (
          <span className="rs-hosp-fixed-label">{item.label}</span>
        ) : (
          <input className="field-input" type="text" placeholder="Camp (p.ex. Dietes)" value={item.label} onChange={(e) => onChange({ label: e.target.value })} />
        )}
        <TickCrossButtons value={item.included} onChange={(v) => onChange({ included: v })} />
      </div>
      <input className="field-input" type="text" placeholder="Detalls (opcional)" value={item.value} onChange={(e) => onChange({ value: e.target.value })} />
      <button type="button" className="rs-mini-btn danger" title="Elimina" onClick={onRemove}><XIcon /></button>
    </div>
    {children}
    </>
  );
}
