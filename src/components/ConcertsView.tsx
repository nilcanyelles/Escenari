"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import AttTooltipBox, { type AttTooltipState } from "@/components/AttTooltipBox";
import EventFilters, { type PaidFilter, STATUS_OPTS } from "@/components/EventFilters";
import { createPortal } from "react-dom";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import type { Band, Concert, Contact, Formation } from "@/lib/types";
import { formatDate, statusColors, isConcertOver, formatCurrency } from "@/lib/format";
import { showFail, showSoon } from "@/components/Soon";
import { KIND_META, KIND_ORDER } from "@/components/CalendariView";
import { bareEvent, deleteEventText, theEvent } from "@/lib/event-kind";


// Plural de cada tipus, per al desglossament "Bolos X, Assajos Y..." de les
// capçaleres de secció (propers / realitzats).
const KIND_PLURAL: Record<string, string> = { bolo: "Bolos", assaig: "Assajos", reunio: "Reunions", altre: "Altres", premsa: "Premsa" };

// El tooltip d'assistència viu fora de l'estat de ConcertsView a propòsit:
// si en passar-hi el cursor es cridés un setState del component pare,
// ConcertRow (definida dins del seu cos) es tornaria a redefinir i React
// desmuntaria i remuntaria totes les files de la llista a cada hover —
// perdent l'estat local de cada fila i saltant l'scroll. Amb aquest
// mini pub/sub, mostrar/amagar el tooltip només actualitza aquest petit
// component propi.
let attTooltipListeners: ((s: AttTooltipState) => void)[] = [];
function emitAttTooltip(s: AttTooltipState) { attTooltipListeners.forEach((l) => l(s)); }
function AttTooltipPortal() {
  const [state, setState] = useState<AttTooltipState>(null);
  useEffect(() => {
    attTooltipListeners.push(setState);
    return () => { attTooltipListeners = attTooltipListeners.filter((l) => l !== setState); };
  }, []);
  const stateRef = useRef<AttTooltipState>(null);
  stateRef.current = state;
  const close = useCallback(() => { stateRef.current?.onClosed?.(); setState(null); }, []);
  if (!state) return null;
  return <AttTooltipBox state={state} onClose={close} />;
}
// Quan el grup encara no té cap esdeveniment: tota la pàgina queda a les fosques
// menys el botó "+ Nou esdeveniment" (mesurat amb getBoundingClientRect, perquè
// la llum hi caigui de veres sigui quina sigui la mida de la finestra). No tapa
// res: tot es pot clicar, i al primer clic o tecla la pàgina s'il·lumina.
const SPOT_MARGIN = 14;
// El botó de crear: sempre el mateix, i un sol moviment. Va dins d'una columna
// invisible que comença al seu lloc i arriba fins al final de la pàgina, i és
// «sticky»: puja amb la llista i es queda a la cantonada, just sota la
// capçalera, sense que calgui moure'l a cada desplaçament.
// A l'ordinador és rodó i té el lloc a la barra de filtres. Al mòbil hi diu
// «+ Nou» i va a la línia del primer títol de la llista (line) o, si no n'hi ha
// cap, a sota del cercador; mentre s'acosta a la cantonada es va arrodonint al
// ritme del dit (--t, de 0 a 1), i en tornar enrere, al revés.
const MORPH_PX = 130; // el tros de pantalla on canvia de forma
function NewEventTrigger({ slotRef, line, open }: { slotRef: React.RefObject<HTMLSpanElement>; line: HTMLElement | null; open: () => void }) {
  const railRef = useRef<HTMLDivElement>(null);
  const t = useRef<number | null>(null); // la forma que es veu ara
  const place = useCallback((ms: number) => {
    const rail = railRef.current, root = rail?.offsetParent, phone = window.matchMedia("(max-width: 640px)").matches, slot = (phone && line) || slotRef.current;
    if (!rail || !root || !slot) return;
    const r = slot.getBoundingClientRect(), box = root.getBoundingClientRect();
    if (!r.width) return;
    const corner = (document.querySelector(".app-head")?.getBoundingClientRect().bottom || 0) + 12, left = r.top - corner; // el que li falta per arribar a la cantonada
    const set = (k: string, v: string) => { if (rail.style.getPropertyValue(k) !== v) rail.style.setProperty(k, v); };
    set("top", Math.round((r.top - box.top) * 2) / 2 + "px");
    set("right", Math.round((box.right - r.right) * 2) / 2 + "px");
    set("--w", Math.round(r.width) + "px");
    set("--corner", Math.round(corner) + "px");
    rail.classList.add("on");
    // A dalt de tot de la pàgina ha de ser sencer, encara que hi hagi poc tros.
    const to = !phone ? 0 : left <= 0 ? 1 : Math.max(0, 1 - left / Math.min(MORPH_PX, Math.max(1, left + window.scrollY)));
    // Segueix el dit amb una mica d'inèrcia, perquè una rodeta a batzegades no es noti.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches, goal = still ? Math.round(to) : to;
    const now = !ms || still || t.current === null ? goal : t.current + (goal - t.current) * (1 - Math.exp(-ms / 50));
    t.current = Math.abs(goal - now) < 0.004 ? goal : now;
    // Arrenca i s'atura a poc a poc.
    set("--t", (t.current * t.current * (3 - 2 * t.current)).toFixed(4));
    return t.current !== goal;
  }, [slotRef, line]);
  // També després de cada canvi de la llista (filtres, més files…).
  useLayoutEffect(() => { place(0); });
  useEffect(() => {
    let raf = 0, last = 0;
    const step = (now: number) => {
      const more = place(last ? Math.min(50, now - last) : 16);
      last = more ? now : 0;
      raf = more ? requestAnimationFrame(step) : 0;
    };
    const go = () => { if (!raf) raf = requestAnimationFrame(step); };
    window.addEventListener("scroll", go, { passive: true });
    window.addEventListener("resize", go);
    const ro = new ResizeObserver(go), root = railRef.current?.offsetParent;
    if (root) ro.observe(root);
    if (slotRef.current?.parentElement) ro.observe(slotRef.current.parentElement);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", go);
      window.removeEventListener("resize", go);
      ro.disconnect();
    };
  }, [place, slotRef]);
  return (
    <div ref={railRef} className="ev-new-rail">
      <button type="button" className="glow-cta ev-new" aria-label="Nou esdeveniment" title="Nou esdeveniment" onClick={open} data-help="esdeveniment-nou">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        <span>Nou</span>
      </button>
    </div>
  );
}

function EmptySpotlight({ targetRef }: { targetRef: React.RefObject<HTMLElement | null> }) {
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [lit, setLit] = useState(false);
  useEffect(() => {
    const el = targetRef.current;
    if (!el) return;
    function measure() {
      const r = el!.getBoundingClientRect();
      setBox(r.width ? { left: r.left - SPOT_MARGIN, top: r.top - SPOT_MARGIN, width: r.width + 2 * SPOT_MARGIN, height: r.height + 2 * SPOT_MARGIN } : null);
    }
    const light = () => setLit(true);
    measure();
    // El botó també es pot moure sense canviar la finestra (tipografia, avisos).
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(document.body);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    window.addEventListener("pointerdown", light, true);
    window.addEventListener("keydown", light, true);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("pointerdown", light, true);
      window.removeEventListener("keydown", light, true);
    };
  }, [targetRef]);
  if (!box) return null;
  return createPortal(<div className={"empty-spotlight" + (lit ? " lit" : "")} style={box} aria-hidden="true" />, document.body);
}
// Tot el text d'un esdeveniment, per al cercador: qualsevol cosa que hi
// hagis escrit (lloc, adreça, títol, contacte, músics, suplents, full de
// ruta, horaris…) i també la data, el tipus i l'estat tal com es llegeixen.
// Es salten els identificadors interns, els enllaços secrets, les imatges
// i el text llarg del contracte, que faria coincidir gairebé qualsevol cosa.
const HAY_SKIP = /(^id$|Id$|Ids$|token|Token|FileId$|^contract$|^payouts$)/;
function hayCollect(v: unknown, out: string[], depth = 0) {
  if (v == null || depth > 8) return;
  if (typeof v === "string") { if (v && v.length < 600 && !v.startsWith("data:")) out.push(v); return; }
  if (typeof v === "number") { out.push(String(v)); return; }
  if (Array.isArray(v)) { v.forEach((x) => hayCollect(x, out, depth + 1)); return; }
  if (typeof v === "object") {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (HAY_SKIP.test(k)) continue;
      hayCollect(x, out, depth + 1);
    }
  }
}
function concertHaystack(c: Concert): string {
  const out: string[] = [];
  hayCollect(c, out);
  // Noms de les persones (són les claus d'assistència, suplents i exclosos).
  out.push(...Object.keys(c.attendance || {}), ...Object.keys(c.substitutes || {}), ...Object.keys(c.convocatoriaExcluded || {}));
  const kind = c.kind && KIND_META[c.kind] ? c.kind : "bolo";
  out.push(formatDate(c.date), KIND_META[kind].label, STATUS_OPTS.find((s) => s.value === c.status)?.label || c.status);
  if (c.amount) out.push(formatCurrency(c.amount));
  return normalize(out.join(" \n "));
}

function kindCounts(list: { kind?: string | null; status?: string }[]): Record<string, number> {
  const out: Record<string, number> = { bolo: 0, assaig: 0, reunio: 0, altre: 0, premsa: 0 };
  list.forEach((c) => {
    if (c.status === "cancel·lat") return;
    const k = c.kind && KIND_META[c.kind] ? c.kind : "bolo";
    out[k] = (out[k] || 0) + 1;
  });
  return out;
}
import { bandPhotoDataUri, uniqueTags } from "@/lib/tags";
import BandLogo from "@/components/BandLogo";
import Icon from "@/components/Icon";
import type { EventRights } from "@/lib/events-list";
import { baseOf, type GroupArea } from "@/lib/my-groups";
import { openEvent } from "@/lib/event-preview";
import { normalize } from "@/lib/text";
import { rsCompletionPercent } from "@/lib/route-sheet";
import { memberPerms } from "@/lib/perms";
import { callupSize, excludedNames } from "@/lib/callup";
import { bandRoster } from "@/lib/roster";
import NewEventButton from "@/components/NewEventButton";
import ImportConcertsModal from "@/components/ImportConcertsModal";
import ConfirmDialog from "@/components/ConfirmDialog";
import { rsIsComplete } from "@/lib/route-sheet";
import { deleteConcertAction, setConcertStatusAction, setConcertPaidAction } from "@/app/(app)/concerts/actions";
import { isCalledTo } from "@/lib/event-screen";
import { publishBackupSearchAction, setMyAttendanceAction } from "@/app/(artist)/actions";
import EventsSwitch from "@/components/EventsSwitch";
import ConcertModal from "@/components/ConcertModal";
import RouteSheetModal from "@/components/RouteSheetModal";
import RouteSheetPreview from "@/components/RouteSheetPreview";

function HourglassIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: "-1px", flex: "none" }}>
      <path d="M5 22h14"></path>
      <path d="M5 2h14"></path>
      <path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"></path>
      <path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"></path>
    </svg>
  );
}
function PaidCrossIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>
    </svg>
  );
}
function PaidCheckIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12"></polyline>
    </svg>
  );
}

const STATUS_CYCLE = ["cancel·lat", "pendent", "reservat", "confirmat"];
// Els assajos no tenen reserva ni pendent — només es confirmen o es
// cancel·len.
const ASSAIG_STATUS_CYCLE = ["cancel·lat", "confirmat"];
function nextStatus(status: string, kind?: string): string {
  const cycle = kind === "assaig" ? ASSAIG_STATUS_CYCLE : STATUS_CYCLE;
  const i = cycle.indexOf(status);
  return cycle[(i === -1 ? 0 : i + 1) % cycle.length];
}

// Xarxa de seguretat contra el salt de l'scroll: es fixa la posició en
// clicar qualsevol cosa dins una fila i, si en algun moment dels propers
// ~1,2 s es mou sola (per qualsevol motiu — ancoratge de l'scroll del
// navegador, un re-render que no hem previst...), es torna a posar on era.
// No substitueix arreglar la causa quan la coneixem (com el remuntatge de
// ConcertRow); és per als casos que encara ens passin per alt.
function guardScroll() {
  const y0 = window.scrollY;
  let checks = 0;
  const id = window.setInterval(() => {
    if (window.scrollY !== y0) window.scrollTo(0, y0);
    checks++;
    if (checks >= 24) window.clearInterval(id);
  }, 50);
}

// Creueta d'eliminar un concert d'una llista, amb diàleg de confirmació
// propi (mai el del navegador). "label" és com anomenar el concert al
// diàleg; "onDeleted" substitueix el refresc de pàgina per defecte.
export function DeleteConcertBtn({ id, label, kind, onDeleted }: { id: string; label?: string; kind?: string; onDeleted?: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button
        className="row-delete-btn"
        title={`Eliminar ${bareEvent(kind)}`}
        aria-label={`Eliminar ${bareEvent(kind)}`}
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
      >
        <svg className="del-trash" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M10 11v6" /><path d="M14 11v6" />
        </svg>
      </button>
      {open && (
        <ConfirmDialog
          title={`Eliminar ${theEvent(kind)}`}
          message={<>{label && <><strong>{label}</strong><br /></>}{deleteEventText(kind)}</>}
          confirmLabel={`Eliminar ${theEvent(kind)}`} busy={busy}
          onCancel={() => setOpen(false)}
          onConfirm={async () => {
            setBusy(true);
            await deleteConcertAction(id);
            setBusy(false);
            setOpen(false);
            if (onDeleted) onDeleted(); else router.refresh();
          }}
        />
      )}
    </>
  );
}

function RouteSheetBtns({ c, onEdit, onPreview }: { c: Concert; onEdit: () => void; onPreview: () => void }) {
  return (
    <>
      <button className="row-rs-btn" title="Edita el full de ruta" aria-label="Edita el full de ruta" onClick={(e) => { e.stopPropagation(); onEdit(); }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path>
        </svg>
      </button>
      <button className={"row-rs-btn" + (rsIsComplete(c) ? " rs-complete" : "")} title="Previsualitza el full de ruta" aria-label="Previsualitza el full de ruta" onClick={(e) => { e.stopPropagation(); onPreview(); }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"></path><circle cx="12" cy="12" r="3"></circle>
        </svg>
      </button>
    </>
  );
}

export default function ConcertsView({ area, bands, concerts, rights, selectedBandId = "", contacts = [], myNames, formations = [], today, fullHistoryLoaded = true, showMineToggle = false }: {
  area: GroupArea; // l'àrea de la pantalla
  bands: Band[];
  concerts: Concert[];
  rights: Record<string, EventRights>; // què pot fer a cada grup
  selectedBandId?: string; // "" = tots els grups
  contacts?: Contact[];
  myNames?: Record<string, string>; // el seu nom als grups on entra com a músic
  formations?: Formation[];
  today: string;
  fullHistoryLoaded?: boolean;
  showMineToggle?: boolean;
}) {
  const rightsIn = (bandId: string): EventRights => rights[bandId] || { area, events: area === "manager", admin: area === "manager" };
  const creatable = bands.filter((b) => (!selectedBandId || b.id === selectedBandId) && rightsIn(b.id).events);
  const canCreate = area === "manager" || creatable.length > 0;
  const inBand = !!selectedBandId; // dins d'un grup, la columna Grup s'amaga
  const colsClass = "ccols" + (inBand ? " ccols-noband" : "");
  const router = useRouter();
  const pathname = usePathname();
  const [search, setSearch] = useState("");
  // Qui té el permís "Veure tots els esdeveniments" pot alternar entre
  // veure'ls tots o només aquells als quals estigui convocat — mateix
  // càlcul de convocatòria que fa servir el servidor sense aquest permís.
  // L'última tria es recorda (localStorage) perquè torni a sortir igual
  // cada cop que s'obre la pestanya.
  const MINE_KEY = "escenari_events_only_mine";
  const [onlyMine, setOnlyMineState] = useState(false);
  useEffect(() => {
    try { if (localStorage.getItem(MINE_KEY) === "1") setOnlyMineState(true); } catch { /* localStorage no disponible */ }
  }, []);
  function setOnlyMine(v: boolean) {
    setOnlyMineState(v);
    try { localStorage.setItem(MINE_KEY, v ? "1" : "0"); } catch { /* localStorage no disponible */ }
  }
  function amIConvoked(c: Concert): boolean {
    const myName = myNames?.[c.bandId];
    if (!myName) return true;
    if ((c.convocatoriaExcluded || {})[myName]) return false;
    const kind = c.kind && KIND_META[c.kind] ? c.kind : "bolo";
    if (kind === "bolo") return true;
    const invited = c.invited || [];
    return invited.length === 0 || invited.includes(myName);
  }
  const [importFor, setImportFor] = useState<GroupArea | null>(null);
  // Filtres (botó «Filtres»): cada grup de fitxes es pot combinar; buit = tots.
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [paidFilter, setPaidFilter] = useState<PaidFilter>("");
  // Com la llegenda del calendari: cada tipus es pot amagar/mostrar per
  // separat (no és un sol filtre d'un en un).
  // Tipus triats a «Filtres» (cap = tots).
  const [kindFilter, setKindFilter] = useState<string[]>([]);
  const [modal, setModal] = useState<{ concertId: string } | null>(null);
  const [draftConcert, setDraftConcert] = useState<Concert | null>(null);
  const PAGE_SIZE = 50;
  const [upcomingVisible, setUpcomingVisible] = useState(PAGE_SIZE);
  const [pastVisible, setPastVisible] = useState(PAGE_SIZE);
  const [rsModalConcertId, setRsModalConcertId] = useState<string | null>(null);
  const [rsPreviewConcertId, setRsPreviewConcertId] = useState<string | null>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const newEventBtnRef = useRef<HTMLSpanElement>(null);
  const [newLine, setNewLine] = useState<HTMLElement | null>(null); // la línia del primer títol, on va «+ Nou» al mòbil

  useEffect(() => {
    if (modal?.concertId) {
      const el = rowRefs.current[modal.concertId];
      if (el) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [modal]);

  useEffect(() => {
    setUpcomingVisible(PAGE_SIZE);
    setPastVisible(PAGE_SIZE);
  }, [search, statusFilter, tagFilter, paidFilter, onlyMine, kindFilter]);

  // Cerca sense distingir accents ni majúscules (Sant Adrià = sant adria),
  // a tota la informació de l'esdeveniment; amb diverses paraules, han de
  // sortir-hi totes (en qualsevol ordre i camp).
  const haystacks = useMemo(() => new Map(concerts.map((c) => [c.id, concertHaystack(c)])), [concerts]);
  const searchWords = normalize(search).split(/\s+/).filter(Boolean);
  const list = concerts.filter((c) => {
    const kind = c.kind && KIND_META[c.kind] ? c.kind : "bolo";
    if (kindFilter.length && !kindFilter.includes(kind)) return false;
    if (statusFilter.length && !statusFilter.includes(c.status)) return false;
    if (tagFilter.length && !(c.tags || []).some((t) => tagFilter.includes(t))) return false;
    // Cobrament: només bolos. «Pendent de cobrar» són els ja fets sense cobrar
    // (els que encara han de venir no es cobren fins després).
    if (paidFilter === "paid" && !(kind === "bolo" && c.paid)) return false;
    if (paidFilter === "pending" && !(kind === "bolo" && !c.paid && isConcertOver(c.date, c.time))) return false;
    if (showMineToggle && onlyMine && !amIConvoked(c)) return false;
    if (searchWords.length) {
      const hay = haystacks.get(c.id) || "";
      if (!searchWords.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
  // "Realitzat" mira si el concert ja s'ha acabat del tot (data i hora
  // exactes, amb un marge prudent — vegeu isConcertOver) — no es dona per
  // fet només perquè ja hagi començat, ni perquè el calendari ja hagi
  // passat del seu dia efectiu (per a un concert de matinada).
  const upcomingList = list.filter((c) => !isConcertOver(c.date, c.time)).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const pastList = list.filter((c) => isConcertOver(c.date, c.time)).sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time));
  const upcomingKindCounts = kindCounts(upcomingList);
  const pastKindCounts = kindCounts(pastList);

  const tagOpts = uniqueTags(concerts);

  const logoOf = (id: string, name: string) => {
    const b = bands.find((x) => x.id === id);
    return b?.logo || bandPhotoDataUri(b || { id, name });
  };

  // «?dia=» (el calendari petit de l'Inici): la llista, posada en aquella data.
  const asked = useSearchParams(), [day] = useState(asked.get("dia")), [wantsCalendar] = useState(asked.get("vista") === "calendari");
  // «?vista=calendari»: quan el Calendari es pugui obrir, s'ha d'ensenyar aquí. De moment, la llista i un avís, un sol cop.
  useEffect(() => {
    if (!wantsCalendar) return;
    const t = window.setTimeout(() => {
      showSoon("Calendari");
      const u = new URL(window.location.href);
      u.searchParams.delete("vista");
      // Directe al navegador, sense passar per Next: si no, tornaria a pintar la llista i es perdria el dia marcat.
      History.prototype.replaceState.call(window.history, window.history.state, "", u);
    }, 300);
    return () => window.clearTimeout(t);
  }, [wantsCalendar]);
  const dayRef = useRef(false), flash = useRef(0); // fins quan es ressalta: les files es poden tornar a muntar mentrestant
  useEffect(() => {
    if (!day || dayRef.current) return;
    const at = (l: Concert[]) => l.findIndex((c) => c.date === day), up = at(upcomingList), past = at(pastList), c = upcomingList[up] || pastList[past];
    if (!c) return;
    // Si és més avall del que s'ensenya d'entrada, primer s'allarga la llista.
    if (up >= upcomingVisible) return setUpcomingVisible(up + PAGE_SIZE);
    if (up < 0 && past >= pastVisible) return setPastVisible(past + PAGE_SIZE);
    const el = rowRefs.current[c.id];
    if (!el) return;
    dayRef.current = true;
    flash.current = Date.now() + 2600;
    el.scrollIntoView({ block: "center" });
    [...upcomingList, ...pastList].filter((x) => x.date === day).forEach((x) => rowRefs.current[x.id]?.classList.add("at-day"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, upcomingVisible, pastVisible]);

  function ConcertRow({ c }: { c: Concert }) {
    // Estat local de la fila (no al component pare): clicar assistència,
    // estat o pagat no toca cap estat de ConcertsView, així que la llista
    // sencera no es torna a renderitzar i la pàgina no salta amunt — abans
    // aquests clics vivien a estat del pare, i com que ConcertRow està
    // definida dins del seu cos, cada re-render en creava una versió nova
    // (tipus de component diferent) que React desmuntava i remuntava.
    const [statusOverride, setStatusOverride] = useState<string | undefined>(undefined);
    const [attOverride, setAttOverride] = useState<"yes" | "no" | null | undefined>(undefined);
    const [attEditingLocal, setAttEditingLocal] = useState(false);
    const [seeking, setSeeking] = useState(!!c.noSubstitute?.[myNames?.[c.bandId] || ""]), [seekBusy, setSeekBusy] = useState(false);
    // La resposta es veu a l'acte; si no s'ha pogut desar, torna a com era i ho diu.
    async function answer(next: "yes" | "no") {
      const before = attOverride;
      setAttOverride(next);
      setAttEditingLocal(false);
      setAttHovering(next === "yes"); // si no pot, el que toca és «Suplent»: que no el tapi
      if (next === "yes") setSeeking(false);
      try { await setMyAttendanceAction(c.id, next); } catch {
        setAttOverride(before);
        setAttHovering(false);
        emitAttTooltip(null);
        showFail("No s'ha pogut desar la resposta. Torna-ho a provar.");
      }
    }
    async function seekSub() {
      setSeekBusy(true);
      const done = await publishBackupSearchAction(c.id).catch(() => null);
      setSeekBusy(false);
      if (done?.ok) setSeeking(true); else showFail("No s'ha pogut publicar la cerca. Torna-ho a provar.");
    }
    const [paidOverride, setPaidOverride] = useState<boolean | undefined>(undefined);
    const statusSaveTimerRef = useRef<number | undefined>(undefined);
    const [attHovering, setAttHovering] = useState(false);
    const attBarRef = useRef<HTMLDivElement | null>(null);
    // Al mòbil: primer toc obre la llista, segon toc (o el botó) canvia la resposta.
    const attTouchRef = useRef(false);
    function showAttTip(el: HTMLElement) {
      setAttHovering(true);
      emitAttTooltip({ anchor: el, content: attTooltipContentNow(), interactive: attTouchRef.current, onClosed: () => setAttHovering(false) });
    }
    const displayStatus = statusOverride ?? c.status;
    const sc = statusColors(displayStatus);
    const isSelected = modal?.concertId === c.id;
    // Assistència de músics i crew — mateix càlcul que la barra del bànner
    // del concert (AttendanceMeter): els exclosos de la convocatòria
    // d'aquest concert no compten enlloc (ni al total).
    const kind = c.kind && KIND_META[c.kind] ? c.kind : "bolo";
    const rowBand = bands.find((b) => b.id === c.bandId);
    const can = rightsIn(c.bandId), isMgr = can.area === "manager";
    const attPeople = rowBand ? bandRoster(rowBand) : [];
    // Amb una formació, només qui hi té plaça (i el crew): vegeu lib/callup.
    const slots = c.formationId ? formations.find((f) => f.id === c.formationId)?.slots : null;
    const attExcluded = excludedNames(rowBand, c.convocatoriaExcluded, slots, c.formationAssignments);
    const attActive = attPeople.filter((p) => !attExcluded[p.name]);
    const attTotal = rowBand ? callupSize(rowBand, c.convocatoriaExcluded, slots, c.formationAssignments).total : 0;
    const myName = myNames?.[c.bandId];
    // La teva pròpia resposta, instantània (estat local) en comptes
    // d'esperar el proper refresc — la barra/recompte de sota també l'ha de
    // reflectir a l'acte, no només el botó actiu.
    const attendanceMap = myName && attOverride !== undefined
      ? (() => { const m = { ...(c.attendance || {}) }; if (attOverride) m[myName] = attOverride; else delete m[myName]; return m; })()
      : (c.attendance || {});
    const attSubs = c.substitutes || {};
    const attYesNames = attActive.filter((p) => attendanceMap[p.name] === "yes").map((p) => p.name);
    const attNoNames = attActive.filter((p) => attendanceMap[p.name] === "no").map((p) => p.name);
    // Un "no" amb suplent ja assignat ja no és un buit real a la convocatòria
    // — es distingeix en blau de la resta de "no" (vermell, sense cobrir).
    const attNoSubNames = attNoNames.filter((n) => attSubs[n]);
    const attNoPlainNames = attNoNames.filter((n) => !attSubs[n]);
    const attPendingNames = attActive.filter((p) => attendanceMap[p.name] !== "yes" && attendanceMap[p.name] !== "no").map((p) => p.name);
    const attYes = attYesNames.length;
    const attYesPct = attTotal ? (attYes / attTotal) * 100 : 0;
    const attNoPlainPct = attTotal ? (attNoPlainNames.length / attTotal) * 100 : 0;
    const attNoSubPct = attTotal ? (attNoSubNames.length / attTotal) * 100 : 0;
    const rsPct = rsCompletionPercent(c);
    // Ets tu qui hi és convocat (no el gestor, i no exclòs d'aquesta
    // convocatòria en concret) — llavors marques la teva pròpia assistència
    // amb tick/creu en comptes de només veure el resum de tothom.
    const myAns = myName ? attendanceMap[myName] : undefined;
    const myPerson = myName ? attPeople.find((p) => p.name === myName) : undefined;
    const myIsAdmin = myPerson ? memberPerms(myPerson).admin : false;
    // Import que surt al tooltip de "Pagat": el gestor (sempre) i qui té
    // «Dades econòmiques» hi veuen el total del bolo — la resta, només la
    // seva pròpia part del repartiment.
    const seesFee = isMgr || (!!myPerson && memberPerms(myPerson).finances);
    const displayPaid = paidOverride ?? c.paid;
    const paidAmount = seesFee ? c.amount : (c.payouts?.[myName || ""] ?? 0);
    // Si t'han exclòs d'aquesta convocatòria en concret: si ets admin del
    // grup, t'ho diem directament a la columna ("No convocat", sense haver
    // de passar-hi el cursor) — si no ho ets, no et surt res especial (com
    // si la columna no existís per a tu). El tooltip de l'agregat, en canvi,
    // només llista gent convocada.
    const myIsExcluded = !isMgr && !!myName && !!attExcluded[myName];
    // Qui porta el grup i també hi va, respon els que encara han de venir; dels fets, en veu el recompte.
    const iAmConvoked = isCalledTo(c, rowBand || null, myName || "", slots || undefined) && !(isMgr && isConcertOver(c.date, c.time));
    const showButtons = iAmConvoked && (!myAns || attEditingLocal);
    // Esdeveniment on no hi estàs convocat (bolo exclòs, o assaig/reunió/
    // altre amb una llista d'invitats que no t'hi inclou) — fila atenuada.
    const notConvoked = !isMgr && !!myName && !amIConvoked(c);
    function attTooltipContentNow() {
      return (
        <>
          <div className="cc-att-tooltip-title">Assistència:</div>
          <div className="cc-att-tooltip-list">
            {attYesNames.map((n) => <span key={n} className="cd-att-bubble yes">✓ {n}</span>)}
            {attNoPlainNames.map((n) => <span key={n} className="cd-att-bubble no">✕ {n}</span>)}
            {attNoSubNames.map((n) => (
              <span key={n} className="cd-att-bubble" style={{ background: "oklch(0.7 0.14 230 / 0.16)", color: "oklch(var(--tag-l) 0.13 230)" }}>
                ✕ {n} → {attSubs[n]}
              </span>
            ))}
            {attPendingNames.map((n) => <span key={n} className="cd-att-bubble pending"><HourglassIcon />{n}</span>)}
          </div>
          {attTouchRef.current && iAmConvoked && (
            <button type="button" className="cc-att-tooltip-change" onClick={(e) => { e.stopPropagation(); setAttHovering(false); emitAttTooltip(null); setAttEditingLocal(true); }}>Canvia la meva resposta</button>
          )}
        </>
      );
    }
    // Si el tooltip ja era obert (o acabes de confirmar amb el cursor
    // encara a sobre), el torna a mostrar amb el contingut ja actualitzat en
    // comptes d'esperar un nou "mouseenter" (que no sempre arriba si el
    // cursor no es mou, p. ex. en clicar Hi seré/No hi seré).
    useEffect(() => {
      if (attHovering && attBarRef.current) showAttTip(attBarRef.current);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [attHovering, attOverride]);
    return (
      <div
        ref={(el) => { rowRefs.current[c.id] = el; }}
        className={"t-row " + (c.date === day && Date.now() < flash.current ? "at-day " : "") + colsClass + " clickable " + (displayStatus === "cancel·lat" ? "ck-off" : "ck-" + kind) + (isSelected ? " selected" : "") + (notConvoked ? " t-row-not-convoked" : "") + (kind === "assaig" ? (c.festaEntitat ? " by-title" : c.venue ? " by-venue" : "") : "")}
        onClick={() => openEvent(router, `${baseOf(can.area)}/concerts/${c.id}`, c)}
        onClickCapture={guardScroll}
      >
        {/* Les classes cc-c-* i ck-*: al mòbil, la fila es torna una targeta del color del tipus (vegeu style.css). */}
        <div className="t-dim cc-c-date">{formatDate(c.date)}{c.time ? <span className="cc-time"> · {c.time}</span> : ""}</div>
        <div className="cc-c-kind">
          <span className="cc-kind" style={{ background: KIND_META[kind].bg, color: KIND_META[kind].color }}>{KIND_META[kind].label}</span>
        </div>
        {!inBand && (
          <div className="t-strong cc-c-band">
            <span className="cc-band"><BandLogo src={logoOf(c.bandId, c.bandName)} alt="" />{c.bandName}</span>
          </div>
        )}
        <div className="cc-bold cc-c-city">{c.city ? c.city.split(",")[0] : "—"}</div>
        <div className={"cc-bold cc-c-venue" + (c.venue ? "" : " cc-c-empty")}>{c.venue || "—"}</div>
        <div className={"cc-bold cc-c-title" + (c.festaEntitat ? "" : " cc-c-empty")}>{c.festaEntitat || "—"}</div>
        <div className="cc-c-att" style={{ textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
          {displayStatus === "cancel·lat" ? (
            <span className="t-dim">—</span>
          ) : myIsExcluded ? (
            myIsAdmin ? <span className="t-dim">No convocat</span> : <span className="t-dim">—</span>
          ) : showButtons ? (
            <span className="cc-ask">
              <span className="cd-att-controls" data-help="assistencia-llista">
                {(["yes", "no"] as const).map((v) => (
                  <button key={v} type="button" className={"cd-att-btn cd-att-icon-btn " + v + (attEditingLocal && myAns === v ? " active" : "")}
                    title={v === "yes" ? "Disponible" : "No disponible"} aria-label={v === "yes" ? "Disponible" : "No disponible"} onClick={() => answer(v)}>
                    <Icon name={v === "yes" ? "check" : "x"} size={16} />
                  </button>
                ))}
              </span>
              {/* Qui porta el grup no perd de vista quants n'hi ha. */}
              {isMgr && <span className="cc-att-count">{attYes}/{attTotal}</span>}
            </span>
          ) : attTotal > 0 ? (
            <div
              ref={attBarRef}
              className="cc-att" style={iAmConvoked ? { cursor: "pointer", margin: "0 auto" } : { margin: "0 auto" }}
              title={iAmConvoked ? "Toca per canviar la teva resposta" : undefined}
              onPointerDown={(e) => { attTouchRef.current = e.pointerType !== "mouse"; }}
              onClick={(e) => {
                e.stopPropagation();
                if (attTouchRef.current && !attHovering) { showAttTip(e.currentTarget); return; }
                if (!iAmConvoked) { if (attTouchRef.current) { setAttHovering(false); emitAttTooltip(null); } return; }
                setAttHovering(false); emitAttTooltip(null); setAttEditingLocal(true);
              }}
              onPointerEnter={(e) => { if (e.pointerType === "mouse") { attTouchRef.current = false; showAttTip(e.currentTarget); } }}
              onPointerLeave={(e) => { if (e.pointerType === "mouse") { setAttHovering(false); emitAttTooltip(null); } }}
            >
              <div className="cc-att-track">
                <div className="cc-att-fill" style={{ width: attYesPct + "%", background: "oklch(0.72 0.15 155)" }}></div>
                <div className="cc-att-fill" style={{ width: attNoPlainPct + "%", background: "var(--red)" }}></div>
                <div className="cc-att-fill" style={{ width: attNoSubPct + "%", background: "oklch(0.75 0.14 230)" }}></div>
              </div>
              <div className="cc-att-count">{attYes}/{attTotal}</div>
            </div>
          ) : <span className="t-dim">—</span>}
          {/* Acabat de dir que no pot: des d'aquí mateix busca suplent, com dins de l'esdeveniment. */}
          {attOverride === "no" && !showButtons && iAmConvoked && !attSubs[myName!] && (seeking
            ? <span className="cc-sub on"><Icon name="search" size={13} />Buscant</span>
            : <button type="button" className="cc-sub" title="Busca un suplent a Escenari" disabled={seekBusy} onClick={seekSub}><Icon name="search" size={13} />Suplent</button>)}
        </div>
        <div className="cc-c-status" onClick={(e) => e.stopPropagation()}>
          {can.events ? (
            <button type="button" className="badge-btn" style={{ background: sc.bg, color: sc.color }}
              title="Canvia l'estat" aria-label="Canvia l'estat" data-help="bolo-fila-estat"
              onClick={(e) => {
                e.stopPropagation();
                const next = nextStatus(displayStatus, kind);
                setStatusOverride(next);
                if (statusSaveTimerRef.current) window.clearTimeout(statusSaveTimerRef.current);
                statusSaveTimerRef.current = window.setTimeout(async () => {
                  await setConcertStatusAction(c.id, next);
                }, 400);
              }}>{displayStatus}</button>
          ) : (
            <span className="badge" style={{ background: sc.bg, color: sc.color }}>{displayStatus}</span>
          )}
        </div>
        <div className="cc-fdr cc-c-fdr">
          {kind === "bolo" && (
            <>
              <span className="cc-fdr-pct" style={{ color: rsPct >= 100 ? "oklch(var(--tag-l) 0.15 155)" : rsPct >= 50 ? "oklch(var(--tag-l) 0.15 80)" : "var(--text-faint)" }}>{rsPct}%</span>
              <button className="row-rs-btn" title="Previsualitza el full de ruta" aria-label="Previsualitza el full de ruta" data-help="bolo-fila-fdr" onClick={(e) => { e.stopPropagation(); setRsPreviewConcertId(c.id); }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"></path><circle cx="12" cy="12" r="3"></circle>
                </svg>
              </button>
            </>
          )}
        </div>
        {/* cc-c-paid-upcoming: al mòbil, el cobrament no surt fins que el bolo ja s'ha fet (style.css). */}
        <div className={"cc-c-paid" + (isConcertOver(c.date, c.time) ? "" : " cc-c-paid-upcoming")} style={{ textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
          {kind === "bolo" && (
            <span className="cc-paid-wrap">
              <button
                type="button"
                className={"cc-paid-btn" + (displayPaid ? " paid" : "")} data-help="bolo-fila-cobrat"
                disabled={!isMgr}
                aria-label={displayPaid ? "Pagat" : "No pagat"}
                onClick={async () => {
                  const next = !displayPaid;
                  setPaidOverride(next);
                  await setConcertPaidAction(c.id, next);
                }}
              >
                {displayPaid ? <PaidCheckIcon /> : <PaidCrossIcon />}
                {/* Només a les targetes del mòbil (style.css): el text al costat de la icona. */}
                <span className="cc-paid-label">{displayPaid ? "Cobrat" : "Pendent de cobrar"}</span>
              </button>
              <span className="cc-paid-tooltip">{formatCurrency(paidAmount)}</span>
            </span>
          )}
        </div>
        <div className="cc-c-del" onClick={(e) => e.stopPropagation()}>{can.events && <DeleteConcertBtn id={c.id} kind={kind} label={`${formatDate(c.date)} · ${c.bandName}${c.city ? " · " + c.city.split(",")[0] : ""}`} />}</div>
      </div>
    );
  }

  const editingConcert = modal
    ? concerts.find((c) => c.id === modal.concertId) || (draftConcert && draftConcert.id === modal.concertId ? draftConcert : null)
    : null;
  const isNewDraft = !!draftConcert && modal?.concertId === draftConcert.id;
  const rsModalConcert = rsModalConcertId ? concerts.find((c) => c.id === rsModalConcertId) || null : null;
  const rsPreviewConcert = rsPreviewConcertId ? concerts.find((c) => c.id === rsPreviewConcertId) || null : null;

  const navigableList = [...upcomingList, ...pastList];
  const navigableIndex = editingConcert ? navigableList.findIndex((c) => c.id === editingConcert.id) : -1;
  function navigateConcert(dir: "prev" | "next") {
    if (navigableIndex === -1) return;
    const nextIndex = dir === "prev" ? navigableIndex - 1 : navigableIndex + 1;
    const target = navigableList[nextIndex];
    if (target) setModal({ concertId: target.id });
  }

  async function discardDraftAndClose() {
    if (draftConcert) {
      await deleteConcertAction(draftConcert.id);
      router.refresh();
    }
    setModal(null);
    setDraftConcert(null);
  }

  return (
    <div className="glow" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="glow-blooms" aria-hidden="true"></div>
      <EventsSwitch base={baseOf(area)} bands={selectedBandId ? bands.filter((b) => b.id === selectedBandId) : bands} concerts={concerts} today={today} />
      <div className="filter-bar concerts-filterbar">
        <div className="ev-search-row">
          <input className="input search" type="search" placeholder="Cerca població, sala, contacte, músic…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Cerca als esdeveniments" data-help="esdeveniments-cerca" />
          <EventFilters
            kinds={kindFilter} setKinds={setKindFilter}
            kindOpts={KIND_ORDER.map((k) => ({ value: k, label: KIND_META[k].label, color: KIND_META[k].color, bg: KIND_META[k].bg }))}
            statuses={statusFilter} setStatuses={setStatusFilter}
            paid={paidFilter} setPaid={setPaidFilter}
            tags={tagFilter} setTags={setTagFilter} tagOpts={tagOpts}
            showMine={showMineToggle} onlyMine={onlyMine} setOnlyMine={setOnlyMine}
          />
        </div>
        {canCreate && <span ref={newEventBtnRef} className={"ev-new-slot" + (newLine ? " in-line" : "")} />}
        {canCreate && concerts.length === 0 && <EmptySpotlight targetRef={newEventBtnRef} />}
      </div>
      {canCreate && (
        <NewEventButton trigger={(open) => <NewEventTrigger slotRef={newEventBtnRef} line={newLine} open={open} />}
          // Els bolos i importar-ne, només als grups on és Admin.
          onImport={(id) => setImportFor(rightsIn(id).area)}
          bands={creatable} selectedBandId={selectedBandId} allowBolo={(id) => rightsIn(id).admin} defaultDate={today} detailBase={(id) => baseOf(rightsIn(id).area) + "/concerts"} />
      )}

      {importFor && <ImportConcertsModal bands={bands.filter((b) => rightsIn(b.id).area === importFor && (importFor === "manager" || creatable.includes(b) && rightsIn(b.id).admin))} asMember={importFor === "artist"} onClose={() => setImportFor(null)} />}

      <AttTooltipPortal />

      {upcomingList.length === 0 && pastList.length === 0 ? (
        concerts.length > 0 && <div className="empty-state">Cap concert coincideix amb els filtres.</div>
      ) : (
        <div className="concerts-list">
          {upcomingList.length > 0 && (
            <div className="concerts-section-divider">
              <span>Propers esdeveniments{canCreate && <i ref={setNewLine} className="ev-new-line" />}</span>
              {KIND_ORDER.filter((k) => upcomingKindCounts[k] > 0).map((k) => (
                <span key={k} className="cc-kind concerts-kind-count" style={{ background: KIND_META[k].bg, color: KIND_META[k].color }}>
                  {KIND_PLURAL[k]}
                  <span className="concerts-section-divider-count">{upcomingKindCounts[k]}</span>
                </span>
              ))}
            </div>
          )}
          <div className={"t-row t-head " + colsClass}>
            <div>Data</div><div>Tipus</div>{!inBand && <div>Grup</div>}<div>Població</div><div>Ubicació</div><div>Títol</div>
            <div style={{ textAlign: "center" }}>Assistència</div><div style={{ textAlign: "center" }}>Estat</div>
            <div style={{ textAlign: "center" }}>FDR</div><div style={{ textAlign: "center" }}>Pagat</div><div></div>
          </div>
          <div className="table-wrap no-clip">
            {upcomingList.slice(0, upcomingVisible).map((c) => <ConcertRow key={c.id} c={c} />)}
          </div>
          {upcomingVisible < upcomingList.length && (
            <button type="button" className="load-more-btn" onClick={() => setUpcomingVisible((v) => v + PAGE_SIZE)}>
              Mostra {Math.min(PAGE_SIZE, upcomingList.length - upcomingVisible)} més ({upcomingList.length - upcomingVisible} restants)
            </button>
          )}
          {pastList.length > 0 && (
            <>
              <div className="concerts-section-divider">
                <span>Esdeveniments realitzats{canCreate && upcomingList.length === 0 && <i ref={setNewLine} className="ev-new-line" />}</span>
                {KIND_ORDER.filter((k) => pastKindCounts[k] > 0).map((k) => (
                  <span key={k} className="cc-kind concerts-kind-count" style={{ background: KIND_META[k].bg, color: KIND_META[k].color }}>
                    {KIND_PLURAL[k]}
                    <span className="concerts-section-divider-count">{pastKindCounts[k]}</span>
                  </span>
                ))}
              </div>
              <div className="table-wrap no-clip">
                {pastList.slice(0, pastVisible).map((c) => <ConcertRow key={c.id} c={c} />)}
              </div>
            </>
          )}
          {pastVisible < pastList.length && (
            <button type="button" className="load-more-btn" onClick={() => setPastVisible((v) => v + PAGE_SIZE)}>
              Mostra {Math.min(PAGE_SIZE, pastList.length - pastVisible)} més ({pastList.length - pastVisible} restants)
            </button>
          )}
          {!fullHistoryLoaded && (
            <button type="button" className="load-more-btn" onClick={() => router.push(`${pathname}?full=1`)}>
              Només es mostren els últims 12 mesos — Carrega tot l&apos;historial
            </button>
          )}
        </div>
      )}

      {modal && (
        <ConcertModal
          key={"edit:" + modal.concertId}
          mode="edit"
          concert={editingConcert}
          bands={bands}
          isDraft={isNewDraft}
          startInEditMode={isNewDraft}
          onDiscardDraft={discardDraftAndClose}
          onClose={() => { setModal(null); setDraftConcert(null); }}
          onOpenRouteSheetPreview={editingConcert ? () => { setModal(null); setDraftConcert(null); setRsPreviewConcertId(editingConcert.id); } : undefined}
          onNavigate={navigateConcert}
          hasPrev={navigableIndex > 0}
          hasNext={navigableIndex !== -1 && navigableIndex < navigableList.length - 1}
        />
      )}

      {rsModalConcert && (
        <RouteSheetModal
          key={rsModalConcert.id}
          concert={rsModalConcert}
          onClose={() => setRsModalConcertId(null)}
          onOpenPreview={() => { setRsModalConcertId(null); setRsPreviewConcertId(rsModalConcert.id); }}
          contacts={rightsIn(rsModalConcert.bandId).area === "manager" ? contacts : []}
        />
      )}
      {rsPreviewConcert && (
        <RouteSheetPreview
          concert={rsPreviewConcert}
          onClose={() => setRsPreviewConcertId(null)}
          onEdit={() => { setRsPreviewConcertId(null); setRsModalConcertId(rsPreviewConcert.id); }}
        />
      )}
    </div>
  );
}
