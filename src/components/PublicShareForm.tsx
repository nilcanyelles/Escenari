"use client";

import Icon from "@/components/Icon";
import BandLogo from "@/components/BandLogo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Vehicle, Contact } from "@/lib/types";
import { rsItemHasContent, rsRemoveLabel, rsSectionStats, type RouteSheet, type VenuePoint, type HospitalitatItem } from "@/lib/route-sheet";
import { DietesRow } from "@/components/MealBlocks";
import { dietesIndex, patchOwned, withMealPhases, withMealTime } from "@/lib/meals";
import { nextPhaseTimes } from "@/lib/phase-times";
import { formatDateFull, capitalize, today } from "@/lib/format";
import ConfirmDialog from "@/components/ConfirmDialog";
import {
  submitShareFormAction, searchVenuesGooglePublicAction, getPlaceDetailsPublicAction,
  searchVenuesPublicAction, reverseGeocodePublicAction, addressFromMapsLinkPublicAction, type ShareInfoPayload,
} from "@/app/f/actions";
import {
  type RsSection, useRouteSheetOps, SectionIcon, WarnIcon, XIcon, FieldRow, ContactRow, PhaseList, PhaseRow, AddRowBtn, HospRow, HotelBlock, LlocNotesField, llocPack,
} from "@/components/RouteSheetFields";
import { searchContactsPublicAction, createContactPublicAction } from "@/app/f/contact-actions";
import VenueSearchField, { linkToVenue, type VenuePick } from "@/components/VenueSearchField";
import AddressInput from "@/components/AddressInput";
import InlineDatePicker from "@/components/InlineDatePicker";
import TimePeriodBubble from "@/components/TimePeriodBubble";
import { TimeField } from "@/components/WheelPicker";
import { editSchedule, mainPhaseIndex, mainStart, patchPhase } from "@/lib/event-hour";
import { paths } from "@/lib/paths";

function RiderIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
      <polyline points="14 2 14 8 20 8"></polyline>
      <line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line>
    </svg>
  );
}
function PaperclipIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path>
    </svg>
  );
}
function CheckIcon({ size = 13 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>;
}
function ChevronLeft() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>;
}
function ChevronRight() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>;
}

type ConcertLite = {
  id: string;
  date: string;
  time: string;
  venue: string;
  city: string;
  festaEntitat: string;
  bandName: string;
  kind: "bolo" | "assaig" | "reunio" | "altre" | "premsa";
  canAnnounce: "" | "yes" | "no";
  announceAfter: string;
  ticketType: "" | "gratuit" | "pagament";
  address: string;
  exactTime: string;
};

// Cap llista local de contactes: al formulari públic la cerca va per
// l'enllaç (searchContactsPublicAction), que només arriba als contactes del
// full de ruta i sense dades sensibles — vegeu f/contact-actions.ts.
const NO_CONTACTS: Contact[] = [];

type Section = "info" | RsSection;

// Una pàgina per secció, en aquest ordre. "icon" és la clau de
// RS_SECTION_ICONS (vegeu SectionIcon), que no sempre coincideix amb el
// títol que es mostra.
const ALL_SECTIONS: Section[] = ["info", "lloc", "contacts", "schedule", "hospitalitat", "tecnic"];
const PAGE_META: Record<Section, { title: string; sub: string; icon: string }> = {
  info: { title: "Informació general", sub: "Quan i on serà l'actuació", icon: "Informació general" },
  lloc: { title: "El lloc", sub: "Accés, descàrrega i aparcament", icon: "Lloc" },
  contacts: { title: "Contactes", sub: "Amb qui parlem el dia del bolo", icon: "Contactes" },
  schedule: { title: "Horaris", sub: "Arribada, muntatge, proves i concert", icon: "Horaris" },
  hospitalitat: { title: "Hospitalitat", sub: "Dietes, catering, camerino i allotjament", icon: "Hospitalitat" },
  tecnic: { title: "Detalls tècnics", sub: "Escenari, so i necessitats tècniques", icon: "Detalls tècnics" },
};

type SaveState = "idle" | "pending" | "saving" | "saved" | "error";
type FormState = { info: ShareInfoPayload; rs: RouteSheet; address: string; exactTime: string; venuePoint: VenuePoint | null };
// El formulari a trossos: només es desa el que ha canviat, per no trepitjar el
// que el grup hagi canviat mentrestant.
const partsOf = ({ rs, ...rest }: FormState): Record<string, unknown> =>
  ({ ...rest, lloc: rs.lloc, contacts: rs.contacts, schedule: rs.schedule, hospitalitat: rs.hospitalitat, tecnic: rs.tecnic, llocNotes: rs.llocNotes, removedDefaults: rs.removedDefaults });
const freeze = (st: FormState): Record<string, string> => Object.fromEntries(Object.entries(partsOf(st)).map(([k, v]) => [k, JSON.stringify(v) ?? ""]));

// Formulari públic (sense sessió) per pàgines: una secció per pàgina, amb
// Enrere/Següent a dalt i a baix. Sempre és editable i es desa sol en sortir de
// cada casella i en canviar de pàgina: el "Finalitza" de l'última només tanca
// amb el missatge de gràcies. Els camps són els mateixos que els de la fitxa
// del bolo (RouteSheetFields).
export default function PublicShareForm({ token, sections, recipientName, alreadySubmitted, concert, routeSheet, vehicles = [], assignedRiders = [], agency = null }: {
  token: string;
  sections: string[];
  recipientName: string;
  alreadySubmitted: boolean;
  concert: ConcertLite;
  routeSheet: RouteSheet;
  vehicles?: Vehicle[];
  assignedRiders?: { name: string; publicToken: string }[];
  agency?: { name: string; logo: string } | null;
}) {
  const [info, setInfo] = useState<ShareInfoPayload>({
    date: concert.date, time: concert.time, city: concert.city,
    venue: concert.venue, festaEntitat: concert.festaEntitat,
    canAnnounce: concert.canAnnounce, announceAfter: concert.announceAfter, ticketType: concert.ticketType,
  });
  function setInfoField<K extends keyof ShareInfoPayload>(key: K, value: ShareInfoPayload[K]) {
    setInfo((prev) => ({ ...prev, [key]: value }));
  }
  // "Adreça" (Lloc) i l'hora d'inici de la fase "Concert" (Horaris) són el
  // mateix camp que concerts.address/concerts.exact_time — igual que a
  // RouteSheetEditor, es desen també a la columna en directe (vegeu
  // submitShareFormAction), no només dins el JSON del full de ruta.
  const [address, setAddress] = useState(concert.address);
  const [addressAutofilled, setAddressAutofilled] = useState(false);
  const [venuePoint, setVenuePoint] = useState<VenuePoint | null>(null); // on és el recinte triat
  const [exactTime, setExactTime] = useState(concert.exactTime);
  const [rs, setRs] = useState<RouteSheet>(() => ({ ...routeSheet, schedule: editSchedule(routeSheet.schedule, { kind: concert.kind, time: concert.time, exactTime: concert.exactTime }) }));
  const hour = { kind: concert.kind, time: info.time, exactTime }, mainAt = mainPhaseIndex(rs.schedule, hour), live = { ...hour, address };
  const { updateSection, addItem, removeItem, reorder, dragHandlers } = useRouteSheetOps(setRs);
  // Eliminar una fila que ja té alguna cosa escrita demana confirmació
  // (diàleg propi, mai el del navegador); una de buida s'esborra
  // directament. El mateix per al document de contrarider ja penjat.
  const [pendingRemove, setPendingRemove] = useState<{ kind: "item"; section: RsSection; index: number } | { kind: "file" } | null>(null);
  const removing = !pendingRemove ? null : pendingRemove.kind === "file" ? { full: "el document", short: "el document" }
    : rsRemoveLabel(pendingRemove.section, (rs[pendingRemove.section] as unknown[])[pendingRemove.index]);
  function confirmedRemove(section: RsSection, i: number) {
    if (rsItemHasContent(section, (rs[section] as unknown[])[i], live)) setPendingRemove({ kind: "item", section, index: i });
    else dropItem(section, i);
  }
  function dropItem(section: RsSection, i: number) {
    if (section === "schedule" && i === mainAt) setExactTime("");
    removeItem(section, i);
  }
  function removeCounterFile() {
    updateSection("tecnic", (arr) => arr.map((x, xi) => xi === counterRiderIndex ? { ...x, counterFileUrl: undefined, counterFileMime: undefined, counterFileName: undefined } : x));
  }

  // Contrarider: el promotor hi penja el document (mai l'estat/notes, que
  // és cosa de l'agència — vegeu FieldRow). Es desa al mateix TecnicItem
  // "Contra rider" de la secció Detalls tècnics.
  const [uploadingCounter, setUploadingCounter] = useState(false);
  const [counterDragOver, setCounterDragOver] = useState(false);
  const [counterError, setCounterError] = useState<string | null>(null);
  const counterRiderIndex = rs.tecnic.findIndex((it) => it.label && it.label.trim().toLowerCase() === "contra rider");
  const counterRiderItem = counterRiderIndex >= 0 ? rs.tecnic[counterRiderIndex] : null;
  async function uploadCounterFile(file: File) {
    if (counterRiderIndex < 0) return;
    setCounterError(null);
    setUploadingCounter(true);
    try {
      const fd = new FormData();
      fd.append("token", token);
      fd.append("file", file);
      const res = await fetch("/api/share-file-upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!data.ok) { setCounterError(data.error || "No s'ha pogut pujar el document."); return; }
      updateSection("tecnic", (arr) => arr.map((x, xi) => xi === counterRiderIndex ? { ...x, counterFileUrl: data.url, counterFileMime: data.mime, counterFileName: data.name } : x));
    } finally {
      setUploadingCounter(false);
    }
  }
  function isFileDrag(e: React.DragEvent) {
    return Array.from(e.dataTransfer?.types || []).includes("Files");
  }

  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const showInfo = sections.includes("info");
  const showRuta = sections.some((s) => s !== "info");
  // Les pàgines del formulari, segons l'abast fi de l'enllaç.
  const pages = useMemo<Section[]>(() => ALL_SECTIONS.filter((s) => sections.includes(s)), [sections]);

  // Recinte dins el full de ruta (Lloc) — cas rar/heretat, sense resoldre
  // adreça (vegeu RecinteSearchField); el de més amunt, a "Informació
  // general", és el de veritat (VenueSearchField, amb resolvePlaceToVenueFields).
  function handleVenueCityChange(v: { name: string; city?: string; street?: string; housenumber?: string }) {
    setInfo((prev) => ({ ...prev, venue: v.name, ...(v.city ? { city: v.city } : {}) }));
    if (v.street || v.housenumber) setAddress([v.street, v.housenumber].filter(Boolean).join(" "));
  }
  function handleInfoVenueCommit(v: VenuePick) {
    setVenuePoint(v.address && v.lat != null && v.lon != null ? { address: v.address, lat: v.lat, lon: v.lon, placeId: v.placeId } : null);
    setInfo((prev) => ({ ...prev, venue: v.venue, ...(v.city ? { city: v.city } : {}) }));
    if (v.address) { setAddress(v.address); setAddressAutofilled(true); }
  }

  const searchAction = useMemo(() => (q: string) => searchVenuesGooglePublicAction(token, q), [token]);
  const detailsAction = useMemo(() => (id: string) => getPlaceDetailsPublicAction(token, id), [token]);
  const addressSearchAction = useMemo(() => (q: string) => searchVenuesPublicAction(token, q), [token]);
  const mapsLinkAction = useMemo(() => (link: string) => addressFromMapsLinkPublicAction(token, link), [token]);
  const reverseGeocodeAction = useMemo(() => (lat: number, lon: number) => reverseGeocodePublicAction(token, lat, lon), [token]);
  const contactSearchAction = useMemo(() => (q: string) => searchContactsPublicAction(token, q), [token]);
  const fieldRowCtx = {
    venue: info.venue, onVenueCityChange: handleVenueCityChange, address, onAddressChange: setAddress, vehicles,
    vehiclesEditable: false, contraRiderEditable: false,
    venueSearchAction: searchAction, venueDetailsAction: detailsAction, addressSearchAction, mapsLinkAction,
  };

  // Camps omplerts / a omplir de cada secció — mateix criteri que
  // RouteSheetEditor (vegeu sectionStats allà): compten files senceres
  // (contactes, horaris), no camps solts.
  // El mateix criteri que l'editor i la fitxa (vegeu rsSectionChecks).
  const sectionStats = (section: RsSection) => rsSectionStats(rs, section, live);
  function infoStats(): { filled: number; total: number } {
    let total = 0, filled = 0;
    const check = (v: unknown) => { total++; if (v && String(v).trim()) filled++; };
    // "Adreça" i l'hora exacta ja compten dins de sectionStats("lloc")/
    // ("schedule") — no es tornen a comptar aquí perquè el progrés no
    // s'infli (són el mateix camp compartit, editable des de tots dos
    // llocs, com al formulari normal amb els seus dos indicadors separats).
    // "Hora aproximada" no compta — no és un camp de veres necessari, és
    // orientatiu fins que hi hagi l'hora exacta.
    check(info.date); check(info.city); check(info.venue); check(info.festaEntitat);
    if (concert.kind === "bolo") {
      check(info.canAnnounce);
      // "Fins al dia" només compta si de veres cal (canAnnounce === "no") —
      // mateix criteri que la seva visibilitat al formulari normal.
      if (info.canAnnounce === "no") check(info.announceAfter);
      check(info.ticketType);
    }
    return { filled, total };
  }
  function statsFor(section: Section): { filled: number; total: number } {
    return section === "info" ? infoStats() : sectionStats(section);
  }
  function isComplete(section: Section): boolean {
    const st = statsFor(section);
    return st.filled >= st.total; // 0/0: res a dir, complet
  }

  // Pàgina actual — es comença per la primera que encara no estigui completa.
  const [page, setPage] = useState(() => {
    const idx = pages.findIndex((s) => !isComplete(s));
    return idx < 0 ? 0 : idx;
  });
  const current: Section = pages[Math.min(page, pages.length - 1)];

  // Progrés global del formulari (què queda per omplir) — només de les
  // seccions que aquest enllaç de veres dona.
  const progress = useMemo(() => {
    let total = 0, filled = 0;
    if (showInfo) { const s = infoStats(); total += s.total; filled += s.filled; }
    (["lloc", "contacts", "schedule", "hospitalitat", "tecnic"] as RsSection[]).forEach((s) => {
      if (!sections.includes(s)) return;
      const st = sectionStats(s);
      total += st.total; filled += st.filled;
    });
    return total ? Math.round((filled / total) * 100) : 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info, rs, address, exactTime, showInfo, sections]);

  // ---- Desat automàtic ----
  // En sortir d'una casella, en tocar un botó o triar una hora, en canviar de
  // pàgina i en deixar el navegador. Mai dos desats alhora: si n'arriba un
  // mentre un altre és en curs, s'espera i desa el que hagi canviat des de
  // llavors.
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const latest = useRef<FormState>({ info, rs, address, exactTime, venuePoint });
  latest.current = { info, rs, address, exactTime, venuePoint };
  const lastSaved = useRef<Record<string, string> | null>(null);
  lastSaved.current ??= freeze(latest.current); // el que ve del servidor ja és desat
  const card = useRef<HTMLDivElement>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);

  const persist = useCallback(async (): Promise<boolean> => {
    while (inFlight.current) await inFlight.current;
    const cur = latest.current, snap = freeze(cur), parts = partsOf(cur);
    const changed = Object.keys(snap).filter((k) => snap[k] !== lastSaved.current![k]);
    if (!changed.length) { setSaveState((st) => (st === "pending" ? "saved" : st)); return true; }
    setSaveState("saving");
    const run = (async () => {
      // "Adreça" i l'hora exacta són camps compartits (Informació general ↔ Full
      // de ruta): es poden editar des de qualsevol pàgina que hi hagi.
      const own = ["info", "address", "exactTime", "venuePoint"], sheet = changed.filter((k) => !own.includes(k));
      const res = await submitShareFormAction(token, {
        info: showInfo && changed.includes("info") ? cur.info : undefined,
        routeSheet: showRuta && sheet.length ? Object.fromEntries(sheet.map((k) => [k, parts[k]])) as Partial<RouteSheet> : undefined,
        exactTime: changed.includes("exactTime") ? cur.exactTime : undefined,
        address: changed.includes("address") ? cur.address : undefined,
        venuePoint: cur.venuePoint?.address === cur.address ? cur.venuePoint : null,
      }).catch(() => ({ ok: false, error: "No s'ha pogut desar. Mira si tens connexió." }));
      if (res.ok) { lastSaved.current = snap; setSaveState("saved"); setError(null); }
      else { setSaveState("error"); setError(res.error || "No s'ha pogut desar."); }
      return res.ok;
    })();
    inFlight.current = run;
    try { return await run; } finally { if (inFlight.current === run) inFlight.current = null; }
  }, [token, showInfo, showRuta]);

  // Mentre s'escriu en una casella, s'espera que se'n surti.
  const typing = () => { const a = document.activeElement; return !!a && !!card.current?.contains(a) && a.matches("input, textarea"); };
  useEffect(() => {
    const snap = freeze(latest.current);
    if (Object.keys(snap).every((k) => snap[k] === lastSaved.current![k])) return;
    setSaveState("pending");
    if (typing()) return;
    const timer = window.setTimeout(() => { void persist(); }, 150);
    return () => window.clearTimeout(timer);
  }, [info, rs, address, exactTime, venuePoint, persist]);
  const blurTimer = useRef<number | null>(null);
  function saveOnLeave() {
    if (blurTimer.current) window.clearTimeout(blurTimer.current);
    // Un instant després: en sortir, algunes caselles encara acaben de posar el valor.
    blurTimer.current = window.setTimeout(() => { blurTimer.current = null; void persist(); }, 60);
  }
  useEffect(() => {
    const leave = () => { if (document.visibilityState === "hidden") void persist(); };
    document.addEventListener("visibilitychange", leave);
    return () => document.removeEventListener("visibilitychange", leave);
  }, [persist]);

  function goTo(next: number) {
    if (next < 0 || next >= pages.length || next === page) return;
    void persist();
    setPage(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleFinish() {
    setSending(true);
    const ok = await persist();
    setSending(false);
    if (ok) { setSent(true); window.scrollTo({ top: 0, behavior: "smooth" }); }
  }

  const saveLabel =
    saveState === "pending" ? "Canvis pendents…"
    : saveState === "saving" ? "Desant…"
    : saveState === "saved" ? "Desat automàticament ✓"
    : saveState === "error" ? "No s'ha pogut desar — es tornarà a provar"
    : "Es desa sol en sortir de cada casella";

  function renderNav(position: "top" | "bottom") {
    const isFirst = page === 0, isLast = page === pages.length - 1;
    return (
      <div className={"pf-nav " + position}>
        <button
          type="button" className="pf-nav-btn" onClick={() => goTo(page - 1)} disabled={isFirst}
          style={{ visibility: isFirst ? "hidden" : "visible" }}
        >
          <ChevronLeft /> Enrere
        </button>
        {position === "top" && (
          <div className="pf-nav-center">
            <div className="pf-stepper">
              {pages.map((s, i) => {
                const done = isComplete(s);
                return (
                  <button
                    key={s} type="button"
                    className={"pf-step" + (i === page ? " current" : "") + (done ? " done" : "")}
                    title={PAGE_META[s].title} aria-current={i === page ? "step" : undefined}
                    onClick={() => goTo(i)}
                  >
                    {done && i !== page ? <CheckIcon size={12} /> : <SectionIcon title={PAGE_META[s].icon} size={13} />}
                  </button>
                );
              })}
            </div>
            <div className="pf-page-label">Pàgina {page + 1} de {pages.length}</div>
          </div>
        )}
        {isLast ? (
          <button type="button" className="pf-nav-btn primary finish" disabled={sending} onClick={handleFinish}>
            {sending ? "Enviant…" : "Finalitza"} <CheckIcon />
          </button>
        ) : (
          <button type="button" className="pf-nav-btn primary" onClick={() => goTo(page + 1)}>
            Següent <ChevronRight />
          </button>
        )}
      </div>
    );
  }

  function renderHead(section: Section) {
    const meta = PAGE_META[section];
    const st = statsFor(section);
    const complete = st.filled >= st.total;
    return (
      <>
        <div className="pf-card-head">
          <span className="pf-card-icon"><SectionIcon title={meta.icon} size={17} /></span>
          <div>
            <div className="pf-card-title">{meta.title}</div>
            <div className="pf-card-sub">{meta.sub}</div>
          </div>
          <span className={"pf-card-badge" + (complete ? " done" : "")}>{complete ? "✓ complet" : `${st.filled}/${st.total}`}</span>
        </div>
      </>
    );
  }

  function renderBody(section: Section) {
    if (section === "info") {
      return (
        <div className="cd-fgrid">
          <div className="cd-f span-2">
            <label className="cd-flabel" htmlFor="pf-title">Títol</label>
            <input id="pf-title" className="field-input" value={info.festaEntitat} onChange={(e) => setInfoField("festaEntitat", e.target.value)} placeholder="Festa major, ajuntament…" />
          </div>
          <div className="cd-f span-2">
            <span className="cd-flabel">Data</span>
            <InlineDatePicker value={info.date} onChange={(v) => setInfoField("date", v)} today={today()} />
          </div>
          <div className="cd-f half">
            <span className="cd-flabel">Hora aproximada</span>
            <TimePeriodBubble time={info.time} onChange={(v) => setInfoField("time", v)} />
          </div>
          <div className="cd-f half">
            <label className="cd-flabel" htmlFor="pf-exact">Hora exacta</label>
            <TimeField id="pf-exact" title="Hora exacta" suggest={info.time} value={exactTime} onChange={setExactTime} />
          </div>
          <div className="cd-f span-2">
            <span className="cd-flabel">Recinte</span>
            <VenueSearchField
              venue={info.venue} onCommit={handleInfoVenueCommit}
              searchAction={searchAction} detailsAction={detailsAction} reverseGeocodeAction={reverseGeocodeAction} linkAction={mapsLinkAction}
            />
          </div>
          <div className="cd-f span-2">
            <span className="cd-flabel">Adreça</span>
            <AddressInput value={address} read={mapsLinkAction} onText={(v) => { setAddress(v); setAddressAutofilled(false); }}
              onPlace={(p) => { const v = linkToVenue(p); handleInfoVenueCommit({ ...v, venue: info.venue || v.venue }); }} />
            {addressAutofilled && (
              <div className="rs-autofill-note"><WarnIcon />Adreça generada automàticament, comprova que sigui correcta</div>
            )}
          </div>
          {concert.kind === "bolo" && (
            <>
              <div className="cd-f half">
                <span className="cd-flabel">Es pot anunciar?</span>
                <div className="cd-seg compact" role="group" aria-label="Es pot anunciar?">
                  <button type="button" aria-pressed={info.canAnnounce === "yes"} className={"cd-seg-btn yes" + (info.canAnnounce === "yes" ? " on" : "")} onClick={() => setInfoField("canAnnounce", info.canAnnounce === "yes" ? "" : "yes")}>Sí</button>
                  <button type="button" aria-pressed={info.canAnnounce === "no"} className={"cd-seg-btn no" + (info.canAnnounce === "no" ? " on" : "")} onClick={() => setInfoField("canAnnounce", info.canAnnounce === "no" ? "" : "no")}>No</button>
                </div>
              </div>
              {/* Sempre muntat (només s'amaga) perquè en sortir no mogui res. */}
              <div className={"cd-f half" + (info.canAnnounce === "no" ? "" : " ghost")} aria-hidden={info.canAnnounce !== "no"}>
                <span className="cd-flabel">Fins al dia</span>
                <InlineDatePicker value={info.announceAfter || ""} onChange={(v) => setInfoField("announceAfter", v)} today={today()} title="No es pot anunciar fins al dia" optional base={info.date} />
              </div>
              <div className="cd-f span-2">
                <span className="cd-flabel">Tipus d&apos;entrada</span>
                <div className="cd-seg compact" role="group" aria-label="Tipus d'entrada">
                  <button type="button" aria-pressed={info.ticketType === "gratuit"} className={"cd-seg-btn" + (info.ticketType === "gratuit" ? " on" : "")} onClick={() => setInfoField("ticketType", info.ticketType === "gratuit" ? "" : "gratuit")}>Gratuïta</button>
                  <button type="button" aria-pressed={info.ticketType === "pagament"} className={"cd-seg-btn" + (info.ticketType === "pagament" ? " on" : "")} onClick={() => setInfoField("ticketType", info.ticketType === "pagament" ? "" : "pagament")}>De pagament</button>
                </div>
              </div>
            </>
          )}
        </div>
      );
    }

    if (section === "lloc") {
      // Les files i els noms els decideix el grup: aquí només s'hi posa l'adreça
      // (i, al Pàrquing, quants vehicles).
      const pack = llocPack(rs.lloc);
      const set = (i: number) => (patch: object) => updateSection("lloc", (arr) => arr.map((x, xi) => xi === i ? { ...x, ...patch } : x) as never);
      return (
        <div className="rs-repeater" data-rs-section="lloc">
          {rs.lloc.map((it, i) => {
            if (pack.skip.has(i)) return null;
            const vi = pack.inside.get(i);
            return (
              <FieldRow
                key={i} section="lloc" item={it} ctx={fieldRowCtx} fixed
                onChange={set(i)} onRemove={() => {}} dragProps={dragHandlers("lloc", i)}
                vehicles={vi != null ? { item: rs.lloc[vi], onChange: set(vi) } : undefined}
              />
            );
          })}
        </div>
      );
    }

    if (section === "contacts") {
      return (
        <>
          <div className="rs-repeater" data-rs-section="contacts">
            {rs.contacts.map((ct, i) => (
              <ContactRow
                key={i} item={ct} contacts={NO_CONTACTS} stacked
                searchAction={contactSearchAction}
                onCreateContact={(it) => createContactPublicAction(token, it)}
                onChange={(patch) => updateSection("contacts", (arr) => arr.map((x, xi) => xi === i ? { ...x, ...patch } : x))}
                onRemove={() => confirmedRemove("contacts", i)}
                dragProps={dragHandlers("contacts", i)}
              />
            ))}
          </div>
          <AddRowBtn label="Afegeix contacte" onClick={() => addItem("contacts")} />
        </>
      );
    }

    if (section === "schedule") {
      return (
        <>
          <div className="rs-phase-header rs-phase-header-inner">
            <span></span>
            <span className="rs-col-label">Fase</span>
            <span className="rs-col-label">Inici</span>
            <span className="rs-col-label">Fi</span>
            <span></span>
          </div>
          <PhaseList schedule={rs.schedule} exactTime={exactTime || info.time} onMove={(from, to) => reorder("schedule", from, to)} onSettle={(next) => updateSection("schedule", () => next)}
            row={(i, drag) => (
              <PhaseRow
                key={i} item={rs.schedule[i]} drag={drag} start={i === mainAt ? mainStart(rs.schedule[i], hour) : rs.schedule[i].start || ""} suggest={exactTime || info.time} canHighlight={false}
                onChange={(patch) => {
                  const next = patchPhase(rs.schedule, i, patch, hour);
                  updateSection("schedule", () => next.schedule);
                  if (next.exactTime !== undefined) setExactTime(next.exactTime);
                }}
                onRemove={() => confirmedRemove("schedule", i)}
              />
            )} />
          <AddRowBtn label="Afegeix fase" onClick={() => addItem("schedule", nextPhaseTimes(rs.schedule, exactTime))} />
        </>
      );
    }

    if (section === "hospitalitat") {
      return (
        <>
          <div className="rs-repeater" data-rs-section="hospitalitat">
            {rs.hospitalitat.map((it, i) => {
              const update = (patch: Partial<HospitalitatItem>) => updateSection("hospitalitat", (arr) => arr.map((x, xi) => xi === i ? patchOwned(x, patch) : x));
              const row = { item: it, fixed: true, editName: true, onChange: update, onRemove: () => confirmedRemove("hospitalitat", i), dragProps: dragHandlers("hospitalitat", i) };
              return (it.label || "").trim().toLowerCase() === "allotjament" ? (
                <HotelBlock
                  key={i} item={it} fixed vehicles={vehicles} parkingVehiclesEditable={false} restrictToNameForGroup onUpdate={update}
                  addressSearchAction={addressSearchAction} mapsLinkAction={mapsLinkAction}
                />
              ) : (
                i === dietesIndex(rs.hospitalitat) ? (
                  <DietesRow key={i} {...row} ctx={{
                    schedule: rs.schedule, onTime: (meal, time) => updateSection("schedule", (arr) => withMealTime(arr, meal, time, exactTime || info.time)),
                    onMeals: (before, after) => updateSection("schedule", (arr) => withMealPhases(arr, before, after, exactTime || info.time)),
                    canTime: sections.includes("schedule"), promoter: true, addressSearchAction, mapsLinkAction,
                  }} />
                ) : <HospRow key={i} {...row} />
              );
            })}
          </div>
          <AddRowBtn label="Afegeix camp" onClick={() => addItem("hospitalitat")} />
        </>
      );
    }

    // Detalls tècnics: els que l'app necessita pel seu nom no es poden canviar.
    return (
      <>
        <div className="rs-repeater" data-rs-section="tecnic">
          {rs.tecnic.map((it, i) => (
            <FieldRow
              key={i} section="tecnic" item={it} ctx={fieldRowCtx} fixed editName={!["pantalla led", "contra rider"].includes((it.label || "").trim().toLowerCase())}
              onChange={(patch) => updateSection("tecnic", (arr) => arr.map((x, xi) => xi === i ? { ...x, ...patch } : x) as never)}
              onRemove={() => confirmedRemove("tecnic", i)}
              dragProps={dragHandlers("tecnic", i)}
            />
          ))}
        </div>
        <AddRowBtn label="Afegeix camp" onClick={() => addItem("tecnic")} />
        <div className="pf-tecnic-bubbles">
          {assignedRiders.length === 0 && (
            <button type="button" className="pf-bubble-btn" disabled title="El grup encara no ha assignat cap rider">
              <RiderIcon /> Rider del grup (cap assignat)
            </button>
          )}
          {assignedRiders.map((r) => (
            <button key={r.publicToken} type="button" className="pf-bubble-btn" title="Obre el rider del grup" onClick={() => window.open(paths.links.pdf(r.publicToken), "_blank")}>
              <RiderIcon /> {assignedRiders.length > 1 ? r.name : "Rider del grup"}
            </button>
          ))}
          {counterRiderItem && (
            <div className="pf-bubble-col">
              <label
                className={"pf-bubble-btn pf-bubble-upload" + (counterDragOver ? " dragover" : "")}
                onDragEnter={(e) => { if (isFileDrag(e)) { e.preventDefault(); setCounterDragOver(true); } }}
                onDragOver={(e) => { if (isFileDrag(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setCounterDragOver(false); }}
                onDrop={(e) => {
                  if (!isFileDrag(e)) return;
                  e.preventDefault();
                  setCounterDragOver(false);
                  const f = e.dataTransfer.files[0];
                  if (f) uploadCounterFile(f);
                }}
              >
                <input type="file" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadCounterFile(f); e.target.value = ""; }} />
                {uploadingCounter ? "Pujant…" : <><PaperclipIcon /> Contra rider — arrossega o tria un document</>}
              </label>
              {counterRiderItem.counterFileName && (
                <div className="pf-counter-file-chip">
                  <PaperclipIcon />
                  <span>{counterRiderItem.counterFileName}</span>
                  <button type="button" className="pf-counter-file-remove" title="Elimina el document"
                    onClick={() => setPendingRemove({ kind: "file" })}
                  ><XIcon /></button>
                </div>
              )}
            </div>
          )}
        </div>
        {counterError && <div className="pf-error" style={{ marginTop: 8 }}>{counterError}</div>}
        {/* Detalls: un apartat extra al final, opcional (no compta per completar). */}
        <div className="pf-notes">
          <div className="pf-notes-title"><SectionIcon title="Detalls" /> Detalls</div>
          <LlocNotesField value={rs.llocNotes || ""} onChange={(v) => setRs((r) => ({ ...r, llocNotes: v }))} />
        </div>
      </>
    );
  }

  return (
    <div className="pf-screen">
      <div className="pf-container">
        <div className="pf-gate-brand-row">
          <img className="brand-mark pf-gate-mark" src="/logo-mark.png" alt="" />
          <span className="brand-name pf-gate-name">ESCENARI</span>
          {agency?.logo && (
            <>
              <span className="page-header-sep">/</span>
              <BandLogo className="pf-gate-agency-logo" src={agency.logo} alt={agency.name} />
            </>
          )}
        </div>

        <div className="pf-hero pf-hero-share">
          <div className="pf-hero-band">Actuació musical — &quot;{concert.bandName}&quot;</div>
          {concert.festaEntitat && <div className="pf-hero-title">{concert.festaEntitat}</div>}
          <div className="pf-hero-date">{capitalize(formatDateFull(concert.date))}{concert.city ? ` · ${concert.city}` : ""}</div>
          <p className="pf-hero-text">
            Hola{recipientName ? ` ${recipientName}` : ""}! <Icon name="hand" /> Ens ajudes a completar les dades d&apos;aquesta actuació?
            Tot es desa sol a mesura que ho omples — pots tancar i tornar-hi més tard mentre l&apos;enllaç sigui vàlid.
          </p>
          <p className="pf-hero-privacy">
            Aquest formulari és privat i queda prohibit reenviar-lo a gent de fora de l&apos;organització de l&apos;esdeveniment.
          </p>
          <div className="pf-progress">
            <div className="pf-progress-track"><div className="pf-progress-fill" style={{ width: progress + "%" }}></div></div>
            <span>{progress}% complet</span>
          </div>
          <div className={"pf-save-state " + saveState} aria-live="polite">{saveLabel}</div>
          {alreadySubmitted && !sent && <div className="pf-note">Ja s&apos;havia enviat una resposta — pots seguir editant-la.</div>}
        </div>

        {sent ? (
          <div className="pf-done">
            <div className="pf-done-icon">✓</div>
            <h2>Dades enviades!</h2>
            <p>Moltes gràcies. Si has de canviar res, torna a obrir aquest mateix enllaç.</p>
            <button type="button" className="pf-btn-secondary" onClick={() => setSent(false)}>Torna a editar</button>
          </div>
        ) : (
          <>
            {renderNav("top")}
            <div className="pf-card" key={current} ref={card} onBlur={saveOnLeave}>
              {renderHead(current)}
              <div className="rs-form"><div className="rs-form-box">{renderBody(current)}</div></div>
            </div>
            {error && <div className="pf-error">{error}</div>}
            {renderNav("bottom")}
            <div className="pf-footer">Formulari segur generat amb Escenari · les dades només arriben al gestor del grup</div>
          </>
        )}
      </div>
      {pendingRemove && removing && (
        <ConfirmDialog
          title={`Eliminar ${removing.full}`}
          message={pendingRemove.kind === "file" ? "El document de contrarider es traurà del full de ruta." : "S'esborrarà del full de ruta amb el que hi ha escrit. La resta es queda com està."}
          confirmLabel={`Eliminar ${removing.short}`}
          onCancel={() => setPendingRemove(null)}
          onConfirm={() => {
            if (pendingRemove.kind === "file") removeCounterFile();
            else dropItem(pendingRemove.section, pendingRemove.index);
            setPendingRemove(null);
          }}
        />
      )}
    </div>
  );
}
