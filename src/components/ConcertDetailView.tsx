"use client";

import EventHead from "@/components/EventHead";
import FoldTitle from "@/components/FoldTitle";
import Icon, { type IconName } from "@/components/Icon";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import SaveChangesDialog from "@/components/SaveChangesDialog";
import { setLeaveGuard, clearLeaveGuard } from "@/lib/leave-guard";
import { useRouter } from "next/navigation";
import Dropdown from "@/components/Dropdown";
import { CONCERT_TABS } from "@/lib/event-preview";
import type { Band, Concert, CompanyInfo, ClientDetails, Contact, Formation } from "@/lib/types";
import { formatCurrency, formatDate, formatDateFull, capitalize, statusColors, pad2 } from "@/lib/format";
import { bandColor, personPhotoDataUri, instrumentsFor } from "@/lib/tags";
import { instrumentIconKey } from "@/lib/instruments";
import { InstrumentIcon } from "@/components/InstrumentPicker";
import FormationEditor from "@/components/FormationEditor";
import { InfoButton, type InfoRow } from "@/components/ShareBits";
import { normalizeRouteSheet, rsCompletionPercent, rsSectionChecks, venuePointOf, type RouteSheet, type RouteSheetDefaults, type VenuePoint } from "@/lib/route-sheet";
import { normalize } from "@/lib/text";
import type { LinkedMember, BackupRequest } from "@/lib/group-data";
import type { Rider, RiderApproval } from "@/lib/material-types";
import type { ShareLink } from "@/lib/share-data";
import { setConcertRidersAction, sendRiderApprovalAction, acceptCounterRiderAction, deleteRiderApprovalAction } from "@/app/(app)/grup/material-actions";
import { sendApprovalEmailAction } from "@/app/a/actions";
import RiderPicker from "@/components/RiderPicker";
import SpecularButton from "@/components/SpecularButton";
import { shareLinkStatus } from "@/lib/share-data";
import { saveConcertAction, setVenuePointAction, savePayoutsAction, setConcertKindAction, setAgencyPctAction, repeatConcertAction, deleteConcertAction, searchVenuesAction, addressFromMapsLinkAction, searchVenuesGoogleAction, getPlaceDetailsAction } from "@/app/(app)/concerts/actions";
import { upsertClientDetailsAction } from "@/app/(app)/base-de-dades/actions";
import { ALL_SHARE_SECTIONS, SHARE_SECTION_LABELS } from "@/lib/share-sections";
import { CheckedAddressField, MapsCheckButton, TickCrossButtons, type RsSection } from "@/components/RouteSheetFields";
import ConvocatoriaShare from "@/components/ConvocatoriaShare";
import { publishBackupRequestAction, setBackupRequestStatusAction, respondBackupApplicationAction } from "@/app/(app)/grup/actions";
import { calledPeople, callupCount, excludedAfterFormation, excludedNames, leftOut } from "@/lib/callup";
import { shareOut } from "@/lib/payouts";
import { feeParts, feePercent } from "@/lib/fee-chart";
import { numberText } from "@/lib/number-text";
import { EXPENSE_PAYER_LABELS, type Transaction, type ExpensePayer } from "@/lib/finance";
import { saveTransactionAction, setTransactionAmountAction, deleteTransactionAction, setTransactionPayerAction } from "@/app/(app)/estadistiques/finance-actions";
import TripsPanel from "@/components/TripsPanel";
import RouteSheetEditor from "@/components/RouteSheetEditor";
import FoldPanel from "@/components/FoldPanel";
import FillProgress from "@/components/FillProgress";
import PromoterForm, { type SectionTrack } from "@/components/PromoterForm";
import ContractPanel from "@/components/ContractPanel";
import PlanLock from "@/components/PlanLock";
import type { BillingInfo } from "@/lib/plans";
import RouteSheetPreview from "@/components/RouteSheetPreview";
import InlineDatePicker from "@/components/InlineDatePicker";
import { linkToVenue, resolvePlaceToVenueFields, type VenuePick } from "@/components/VenueSearchField";
import type { LinkPlace } from "@/lib/maps-link";
import { KIND_META } from "@/components/CalendariView";
import { bareEvent, deleteEventText, theEvent } from "@/lib/event-kind";
import TimePeriodBubble from "@/components/TimePeriodBubble";
import ContactAutocomplete from "@/components/ContactAutocomplete";
import VerifiedTick from "@/components/VerifiedTick";
import ConfirmDialog from "@/components/ConfirmDialog";
import BackLink from "@/components/BackLink";
import { TimeField } from "@/components/WheelPicker";
import DeleteButton from "@/components/DeleteButton";
import NumberField from "@/components/NumberField";
import { compactNames } from "@/lib/names";
import { InstrumentLine, PersonSheet, type PersonInstrument } from "@/components/CallupRow";

const STATUS_CYCLE = ["pendent", "reservat", "confirmat", "cancel·lat"];
const EVENT_KINDS = ["bolo", "assaig", "reunio", "premsa", "altre"] as const;

// Percentatge de la pestanya Informació: només compten els camps
// d'Informació general i de Contacte (els Documents van a part).
// "amountFilled" ve a part perquè "0 € (de veres)" i "encara buit" tots dos
// es guarden com el mateix 0 numèric — només l'estat local de l'input (un
// text, no un número) sap distingir-los mentre s'edita.
export function infoCompletion(c: Concert, opts?: { amountFilled?: boolean }): { percent: number; missing: string[]; filled: string[] } {
  const bolo = !c.kind || c.kind === "bolo";
  const ct = c.contact || { name: "", phone: "", email: "", company: "" };
  const checks: [string, boolean][] = [
    // Informació general
    ["Títol", !!(c.festaEntitat || "").trim()],
    ["Data", !!c.date],
    ["Hora aproximada", !!c.time],
    ["Hora exacta", !!c.exactTime],
    ["Recinte", !!c.venue.trim() && c.venue !== "Sala per determinar"],
    // Només els bolos tenen aquests camps.
    ...(bolo ? [
      ["Import", opts?.amountFilled ?? c.amount > 0],
      ["Es pot anunciar?", !!c.canAnnounce],
      ["Tipus d'entrada", !!c.ticketType],
    ] as [string, boolean][] : []),
    // Contacte
    ["Nom del contacte", !!(ct.name || "").trim()],
    ["Telèfon del contacte", !!(ct.phone || "").trim()],
    ["Correu del contacte", !!(ct.email || "").trim()],
    ["Empresa del contacte", !!(ct.company || "").trim()],
  ];
  const filledChecks = checks.filter(([, ok]) => ok);
  return {
    percent: Math.round((filledChecks.length / checks.length) * 100),
    missing: checks.filter(([, ok]) => !ok).map(([label]) => label),
    filled: filledChecks.map(([label]) => label),
  };
}



// Què hi és i què falta d'UNA secció del full de ruta — el seguiment de
// "Comparteix" el crida per secció (només les que l'enllaç de veres dona),
function rsSectionTracking(c: Concert, section: RsSection): { filled: string[]; missing: string[] } {
  // El mateix criteri que el comptador de cada secció de l'editor.
  const checks = rsSectionChecks(c.routeSheet as RouteSheet | null, section, { address: c.address, exactTime: c.exactTime });
  return { filled: checks.filter((x) => x.done).map((x) => x.label), missing: checks.filter((x) => !x.done).map((x) => x.label) };
}

const ALL_RS_SECTIONS: RsSection[] = ["lloc", "contacts", "schedule", "hospitalitat", "tecnic"];

// Cerca de suplent oberta d'un membre: d'on ve (borsa o enllaç de
// confirmació), l'enllaç del suplent proposat (per copiar-lo) i les
// candidatures, que el gestor accepta o rebutja aquí mateix — en acceptar,
// la persona passa a suplent d'aquest concert i a suplent de confiança.
function SubRequestBox({ req, onDecided, onWithdraw }: {
  req: BackupRequest;
  onDecided: (app: BackupRequest["applications"][number], status: "acceptada" | "rebutjada") => void;
  onWithdraw: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  async function decide(app: BackupRequest["applications"][number], status: "acceptada" | "rebutjada") {
    setBusy(app.clerkUserId + status);
    await respondBackupApplicationAction(req.id, app.clerkUserId, status);
    setBusy(null);
    onDecided(app, status);
  }
  const n = req.applications.length;
  return (
    <div className="cd-sub-box">
      <span className="cd-search-open">
        {req.proposedBy ? "Suplent proposat des de l'enllaç de confirmació" : "Cerca publicada"} · {n} {n === 1 ? "candidatura" : "candidatures"}
        {req.token && (
          <button type="button" className="link-btn" onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/s/${req.token}`); setCopied(true); window.setTimeout(() => setCopied(false), 1500); }}>
            {copied ? "enllaç copiat ✓" : "copia l'enllaç del suplent"}
          </button>
        )}
        <button type="button" className="link-btn" onClick={onWithdraw}>retira</button>
      </span>
      {n > 0 && (
        <div className="cd-sub-apps">
          {req.applications.map((a) => (
            <div key={a.clerkUserId} className="cd-sub-app">
              <span className="cd-sub-app-name">
                {a.name}<VerifiedTick size={11} />
                {a.instruments.length > 0 && <span className="t-dim"> · {a.instruments.slice(0, 2).join(", ")}</span>}
              </span>
              {a.message && <span className="cd-sub-app-msg t-dim">&ldquo;{a.message}&rdquo;</span>}
              {a.status === "pendent" ? (
                <span className="cd-sub-app-actions">
                  <button type="button" className="btn-save" disabled={!!busy} onClick={() => decide(a, "acceptada")}>{busy === a.clerkUserId + "acceptada" ? "…" : "Accepta"}</button>
                  <button type="button" className="btn-outline" disabled={!!busy} onClick={() => decide(a, "rebutjada")}>Rebutja</button>
                </span>
              ) : (
                <span className={"cfm-badge " + (a.status === "acceptada" ? "yes" : "no")}>{a.status}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const AGENCY_PAYOUT_NAME = "Agència";

// Qui paga cada despesa — les d'abans d'existir el camp (sense "paidBy")
// segueixen el criteri antic del concert: "tots dos" si l'agència assumia
// despeses, "grup" si no.
function expensePayer(t: Transaction, legacyAgencyAssumes: boolean): ExpensePayer {
  const p = t.paidBy;
  if (p === "agencia" || p === "grup" || p === "ambdos" || p === "altre") return p;
  return legacyAgencyAssumes ? "ambdos" : "grup";
}
function splitExpenses(list: Transaction[], legacyAgencyAssumes: boolean): Record<ExpensePayer, number> {
  const out: Record<ExpensePayer, number> = { agencia: 0, grup: 0, ambdos: 0, altre: 0 };
  list.forEach((t) => { out[expensePayer(t, legacyAgencyAssumes)] += t.amount; });
  return out;
}
const EXPENSE_PAYER_KEYS = Object.keys(EXPENSE_PAYER_LABELS) as ExpensePayer[];
// Els imports del repartiment es mouen en cèntims per dins (nombres
// enters), perquè un repartiment entre 3 persones (33,33 / 33,33 / 33,34)
// no arrossegui errors d'arrodoniment de coma flotant — es converteixen a
// € (amb 2 decimals) només en entrar/sortir.
function round2(x: number): number {
  return Math.round(x * 100) / 100;
}
function toCents(x: number): number {
  return Math.round(x * 100);
}
// La marca de l'ajuda guiada (data-help) de cada pestanya.
const helpOf: Record<string, string> = { info: "bolo-tab-info", ruta: "bolo-tab-ruta", assistencia: "bolo-tab-convocatoria", viatges: "bolo-tab-desplacaments", facturacio: "bolo-tab-balanc" };
// Repartiment de fàbrica (quan el bolo no en té cap de desat): l'agència s'emporta sempre un 20% fix i la resta
// es reparteix a parts iguals entre tothom més.
const AGENCY_DEFAULT_PCT = 20;
// Gràfic del repartiment: l'anell sencer és el caixet. Hi ha un tros per persona
// i, en tons neutres, les despeses, la comissió de l'agència i el que quedi per
// repartir. En passar-hi per sobre en diu el nom, l'import i el percentatge.
const AGENCY_COLOR = "oklch(var(--agency-l) 0.02 280)"; // neutre: no es confon amb cap persona
const EXPENSES_COLOR = "oklch(var(--expenses-l) 0.02 280)", LEFT_COLOR = "oklch(var(--left-l) 0.015 280)";
const payoutColor = (i: number) => `oklch(0.7 0.14 ${(i * 47 + 250) % 360})`;
function PayoutDonut({ segments, total, fee }: { segments: { color: string; amount: number; label: string }[]; total: number; fee: number }) {
  const r = 42, c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label={`Repartiment del caixet, ${formatCurrency(fee)}: ` + segments.filter((s) => s.amount > 0).map((s) => `${s.label} ${formatCurrency(s.amount)}`).join(", ")}>
      <circle cx="50" cy="50" r={r} fill="none" style={{ stroke: "var(--border)" }} strokeWidth="13" />
      {segments.map((s, i) => {
        if (s.amount <= 0 || total <= 0) return null;
        const full = Math.min(1, s.amount / total) * c;
        const dash = Math.max(0.6, full - 0.9); // un filet entre trossos
        const at = -offset;
        offset += full;
        return (
          <circle key={i} cx="50" cy="50" r={r} fill="none" stroke={s.color} strokeWidth="13"
            strokeDasharray={`${dash} ${c - dash}`} strokeDashoffset={at} transform="rotate(-90 50 50)">
            <title>{[`${s.label}: ${formatCurrency(s.amount)}`, feePercent(s.amount, fee)].filter(Boolean).join(" · ")}</title>
          </circle>
        );
      })}
    </svg>
  );
}
// Desplegable propi (no un <select> natiu) perquè el menú surti sempre just
// a sota de la casella i amb la seva mateixa amplada — el navegador decideix
// això tot sol en un <select> natiu i no es pot forçar amb CSS.
function FormationSelect({ value, formations, onChange }: { value: string; formations: Formation[]; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onDocClick(e: MouseEvent) { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);
  const current = formations.find((f) => f.id === value);
  return (
    <div ref={ref} className="cd-dropdown">
      <button type="button" className="field-input form-field cd-dropdown-trigger" onClick={() => setOpen((v) => !v)}>
        <span>{current ? (current.preferred ? "★ " : "") + current.name : "Sense formació (convocatòria lliure)"}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
      </button>
      {open && (
        <div className="cd-dropdown-menu">
          <button type="button" className="cd-dropdown-item" onClick={() => { onChange(""); setOpen(false); }}>Sense formació (convocatòria lliure)</button>
          {formations.map((f) => (
            <button key={f.id} type="button" className="cd-dropdown-item" onClick={() => { onChange(f.id); setOpen(false); }}>
              {f.preferred ? "★ " : ""}{f.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Mateixa idea per a la casella de suplent: escriure hi filtra la llista de
// confiança del grup, i la tria surt sempre a sota, amb l'amplada de la
// casella — no el "datalist" natiu, que cada navegador el posiciona com vol.
function BackupSuggestInput({ value, backups, placeholder, onCommit }: { value: string; backups: { name: string }[]; placeholder: string; onCommit: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(value);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    function onDocClick(e: MouseEvent) { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);
  const filtered = backups.filter((b) => normalize(b.name).includes(normalize(text)));
  return (
    <div ref={ref} className="cd-dropdown">
      <input
        className="cd-formation-slot-input"
        value={text} placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        onChange={(e) => { setText(e.target.value); setOpen(true); }}
        onBlur={() => { onCommit(text.trim()); setOpen(false); }}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      />
      {open && filtered.length > 0 && (
        <div className="cd-dropdown-menu">
          {filtered.map((b) => (
            <button
              key={b.name} type="button" className="cd-dropdown-item"
              onMouseDown={(e) => { e.preventDefault(); setText(b.name); onCommit(b.name); setOpen(false); }}
            >
              {b.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const FORMATION_HELP: InfoRow[] = [
  { icon: "users", title: "Què és", text: "Les places que necessita un bolo: per exemple, veu, guitarra, baix i bateria." },
  { icon: "check", title: "Per a què serveix", text: "La tries aquí i assignes qui ocupa cada plaça. Qui ja no hi cap queda fora de la convocatòria." },
  { icon: "refresh", title: "Es fa un sol cop", text: "Es guarda al grup i la pots fer servir a tots els bolos." },
];

export default function ConcertDetailView({
  concert, band, bands, companyInfo, clientDetails, contacts = [], linkedMembers, unavailByMember = {}, shareLinks, backupRequests, riders, formations = [], riderApprovals, clashes, clientHistory, concertExpenses: expenseList, emailReady, photosByName = {}, today, managerName,
  billing, activeLinks, canUpgrade = true, base = "",
}: {
  concert: Concert;
  band: Band | null;
  bands: Band[];
  companyInfo: CompanyInfo;
  clientDetails: Record<string, ClientDetails>;
  contacts?: Contact[];
  linkedMembers: LinkedMember[];
  // Nom del membre → títol del seu esdeveniment personal de "no disponible"
  // que cobreix la data d'aquest concert (vegeu src/lib/unavailability.ts).
  unavailByMember?: Record<string, string>;
  shareLinks: ShareLink[];
  backupRequests: BackupRequest[];
  riders: Rider[];
  formations?: Formation[];
  riderApprovals: RiderApproval[];
  clashes: string[];
  clientHistory: { date: string; city: string; amount: number; status: string; paid: boolean }[];
  concertExpenses: Transaction[];
  emailReady: boolean;
  photosByName?: Record<string, string>; // nom normalitzat → id de fitxer de foto
  today: string;
  managerName: string;
  // Pla del workspace: què està bloquejat (contractes, factures, enllaços).
  billing: BillingInfo;
  activeLinks: { count: number; cap: number | null; reached: boolean };
  canUpgrade?: boolean;
  // "" (gestor) o "/artista" (músic admin del grup) — rutes de tornada i
  // enllaços a "dia de bolo".
  base?: string;
}) {
  const router = useRouter();
  const [cf, setCf] = useState({
    date: concert.date, time: concert.time, exactTime: concert.exactTime || "", venue: concert.venue, city: concert.city,
    address: concert.address || "",
    festaEntitat: concert.festaEntitat || "", amount: concert.amount > 0 ? String(concert.amount) : "", status: concert.status as string,
    canAnnounce: concert.canAnnounce || "", announceAfter: concert.announceAfter || "",
    ticketType: concert.ticketType || "",
  });
  const [attendance, setAttendance] = useState<Record<string, string>>({ ...(concert.attendance || {}) });
  const [substitutes, setSubstitutes] = useState<Record<string, string>>({ ...(concert.substitutes || {}) });
  // Escriure el nom d'un suplent no el confirma sol — cal marcar-lo amb el
  // tick del costat (vegeu setSub/toggleSubConfirmed).
  const [substituteConfirmed, setSubstituteConfirmed] = useState<Record<string, boolean>>({ ...(concert.substituteConfirmed || {}) });
  const [noSubstitute, setNoSubstitute] = useState<Record<string, boolean>>({ ...(concert.noSubstitute || {}) });
  // Membres exclosos de la convocatòria d'aquest concert (name -> true):
  // no s'eliminen del grup, es desactiven només per a aquest bolo.
  const [convocatoriaExcluded, setConvocatoriaExcluded] = useState<Record<string, boolean>>({ ...(concert.convocatoriaExcluded || {}) });
  // Formació triada per a aquest bolo, i qui ocupa cada posició — vegeu
  // FormationAssignment, dins la pestanya Convocatòria.
  const [formationId, setFormationId] = useState<string | null>(concert.formationId || null);
  const [formationAssignments, setFormationAssignments] = useState<Record<string, string>>({ ...(concert.formationAssignments || {}) });
  // Contacte principal d'aquest concert (organitzador/promotor).
  const [contact, setContact] = useState<Concert["contact"]>({ ...(concert.contact || { email: "", name: "", phone: "", company: "" }) });
  // Còpia en directe del full de ruta (el manté RouteSheetEditor, aquí només
  // se'n rep un eco) perquè la barra de progrés del bànner i el "què falta"
  // s'actualitzin a l'instant en editar-lo, sense esperar el desat+refresc.
  const [liveRs, setLiveRs] = useState<RouteSheet | null>(null);
  // Avís que l'Adreça d'Informació s'ha omplert sola en triar un recinte —
  // desapareix en el moment que s'edita a mà.
  const [saving, setSaving] = useState(false);
  const [kind, setKind] = useState<string>(concert.kind || "bolo");
  // Repetició d'assajos: no és cap dada del concert (cada ocurrència creada
  // és un concert independent i propi), és només l'acció puntual de
  // generar-los fins a la data triada.
  const [repeatFreq, setRepeatFreq] = useState<"cap" | "setmanal" | "quinzenal" | "mensual">("cap");
  const [repeatUntil, setRepeatUntil] = useState("");
  const [repeating, setRepeating] = useState(false);
  const [repeatResult, setRepeatResult] = useState<string | null>(null);
  // Mateix càlcul que repeatConcertAction (servidor) però només per pintar
  // al calendari quins dies caurien a la repetició — l'acció real de crear-
  // los és sempre la del servidor, això és només la previsualització.
  const repeatOccurrences = useMemo(() => {
    if (repeatFreq === "cap") return undefined;
    const p = cf.date.split("-").map(Number);
    const set = new Set<string>();
    for (let i = 1; i <= 104; i++) {
      const d = repeatFreq === "mensual"
        ? new Date(p[0], p[1] - 1 + i, p[2])
        : new Date(p[0], p[1] - 1, p[2] + i * (repeatFreq === "quinzenal" ? 14 : 7));
      set.add(d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()));
    }
    return set;
  }, [cf.date, repeatFreq]);
  const REPEAT_KIND_PLURAL: Record<string, string> = { assaig: "assajos", reunio: "reunions", altre: "esdeveniments", premsa: "accions de premsa" };
  // Triar el dia de "Fins al dia" ja dispara la repetició tota sola (com la
  // resta del panell, que es desa sol) — no cal cap botó a part per confirmar.
  async function handleRepeat(untilDate: string) {
    if (repeatFreq === "cap" || !untilDate) return;
    setRepeating(true);
    const { created } = await repeatConcertAction(concert.id, repeatFreq, untilDate);
    setRepeating(false);
    setRepeatResult(created > 0 ? `${created} ${REPEAT_KIND_PLURAL[kind] || "esdeveniments"} creats ✓` : "Cap de nou (data massa a prop?)");
    window.setTimeout(() => setRepeatResult(null), 3000);
    if (created > 0) router.refresh();
  }
  const [rsPreviewOpen, setRsPreviewOpen] = useState(false);
  const [tab, setTab] = useState<"info" | "assistencia" | "ruta" | "viatges" | "facturacio">("info");
  // Res no es desa sol: cada canvi (informació, assistència, convocatòria,
  // suplents) només queda apuntat aquí fins que es clica "Guarda" — vegeu
  // schedulePersist/saveNow.
  const pendingSaveRef = useRef<{
    next: typeof cf; att: typeof attendance; subs: typeof substitutes; noSubs: typeof noSubstitute;
    excl: typeof convocatoriaExcluded; cont: typeof contact; subConfirmed: typeof substituteConfirmed;
    fId: typeof formationId; fAssign: typeof formationAssignments;
  } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [confirmBackOpen, setConfirmBackOpen] = useState(false);
  function handleBack() {
    if (dirty) setConfirmBackOpen(true);
    else router.back();
  }
  // Tancar la finestra emergent (Esc o tocar el fons) també pregunta si hi
  // ha canvis sense desar, igual que la fletxa de tornar.
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    const guard = () => { if (dirtyRef.current) { setConfirmBackOpen(true); return false; } return true; };
    setLeaveGuard(guard);
    return () => clearLeaveGuard(guard);
  }, []);
  // Última versió de "cf", sempre al dia — cal per als llocs que combinen
  // "cf" amb una resolució asíncrona (cerca de recinte/allotjament): si
  // s'agafés "cf" directament (capturat en el moment de cridar la funció),
  // un canvi fet mentre la cerca encara està en curs (per exemple la data)
  // es perdria en tornar i re-escriure tot "cf" amb la versió antiga.
  const cfRef = useRef(cf);
  useEffect(() => { cfRef.current = cf; }, [cf]);

  // El contacte desat, per saber a qui va de debò el formulari del promotor: el
  // que ha arribat del servidor o, acabat de desar, el d'aquí.
  const [contactSaved, setContactSaved] = useState<Concert["contact"] | null>(null);
  useEffect(() => { setContactSaved(null); }, [concert.contact]);

  // ---- Despeses ----
  // Cada despesa diu qui la paga: l'agència (surt de la seva comissió), el
  // grup (del que es reparteixen músics i crew), tots dos (redueix el caixet
  // abans de calcular res — el % de l'agència s'aplica al net) o altres (el
  // promotor, la sala... — no és cap cost del bolo).
  const agencyAssumesExpenses = concert.agencyAssumesExpenses !== false; // criteri antic per a les despeses sense "paidBy"
  const [expenseForm, setExpenseForm] = useState<{ title: string; amount: string; payer: ExpensePayer; thirdPartyName: string }>({ title: "", amount: "", payer: "ambdos", thirdPartyName: "" });
  const [expenseSaving, setExpenseSaving] = useState(false);
  // Eliminar dins la finestra emergent interceptada no sempre refà la llista
  // amb el router.refresh() (mateix tipus de problema que ja vam veure amb
  // l'eliminar concert) — s'amaga a l'acte en comptes de confiar-hi.
  const [deletedExpenseIds, setDeletedExpenseIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    setDeletedExpenseIds((prev) => {
      const stillThere = new Set(expenseList.map((t) => t.id));
      const next = new Set([...prev].filter((id) => stillThere.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [expenseList]);
  // Imports canviats a la taula: el nou es veu (i es compta) a l'acte, sense
  // esperar que torni del servidor.
  const [expenseAmounts, setExpenseAmounts] = useState<Record<string, number>>({});
  useEffect(() => {
    setExpenseAmounts((prev) => {
      const left = Object.entries(prev).filter(([id, v]) => expenseList.some((t) => t.id === id && t.amount !== v));
      return left.length === Object.keys(prev).length ? prev : Object.fromEntries(left);
    });
  }, [expenseList]);
  const visibleExpenseList = expenseList.filter((t) => !deletedExpenseIds.has(t.id))
    .map((t) => (expenseAmounts[t.id] === undefined ? t : { ...t, amount: expenseAmounts[t.id] }));
  const expenseSplit = splitExpenses(visibleExpenseList, agencyAssumesExpenses);
  // Cost real del bolo: tot menys el que paga algú altre.
  const totalExpenses = expenseSplit.agencia + expenseSplit.grup + expenseSplit.ambdos;
  async function addExpense() {
    const amount = parseInt(expenseForm.amount, 10) || 0;
    if (!amount || !expenseForm.title.trim()) return;
    setExpenseSaving(true);
    await saveTransactionAction({
      id: null, kind: "despesa", category: expenseForm.title.trim(), amount, date: concert.date,
      concertId: concert.id, member: "", fund: "", notes: "", paidBy: expenseForm.payer,
      payerThirdParty: expenseForm.payer === "altre" ? expenseForm.thirdPartyName.trim() : "",
    });
    setExpenseForm({ title: "", amount: "", payer: expenseForm.payer, thirdPartyName: "" });
    router.refresh();
    setExpenseSaving(false);
  }
  async function removeExpense(id: string) {
    setDeletedExpenseIds((prev) => new Set(prev).add(id));
    try {
      await deleteTransactionAction(id);
    } catch (e) {
      setDeletedExpenseIds((prev) => { const n = new Set(prev); n.delete(id); return n; });
      alert(e instanceof Error ? e.message : "No s'ha pogut eliminar la despesa");
      return;
    }
    router.refresh();
  }
  // En sortir de la casella (o amb Retorn). Buida o a zero, torna a l'import que hi havia.
  async function commitExpenseAmount(t: Transaction, amount: number) {
    if (amount <= 0 || amount === t.amount) return;
    setExpenseAmounts((prev) => ({ ...prev, [t.id]: amount }));
    setExpenseSaving(true);
    try {
      await setTransactionAmountAction(t.id, amount);
      router.refresh();
    } catch {
      setExpenseAmounts((prev) => { const n = { ...prev }; delete n[t.id]; return n; });
      alert("No s'ha pogut desar l'import. Torna-ho a provar.");
    } finally {
      setExpenseSaving(false);
    }
  }
  async function changeExpensePayer(id: string, payer: ExpensePayer) {
    await setTransactionPayerAction(id, payer);
    router.refresh();
  }

  // El % de l'agència es guarda fix (no derivat de l'import): si canvien
  // les despeses o el caixet, només varia l'import en €, mai el %.
  const [agencyPct, setAgencyPct] = useState(concert.agencyPct ?? AGENCY_DEFAULT_PCT);

  // ---- Pagaments ----
  // Si el concert encara no té cap repartiment desat, s'omple amb el de
  // fàbrica sobre el caixet NET d'aquest concert (menys les seves despeses):
  // agència 20%, la resta a parts iguals. Res d'això es desa fins que
  // l'usuari toqui res.
  const [payouts, setPayouts] = useState<Record<string, number>>(() => {
    if (Object.keys(concert.payouts || {}).length) return { ...concert.payouts };
    // Mateixa aritmètica que més avall: les despeses compartides surten del
    // caixet abans de res; les del grup, del que es reparteixen músics i crew.
    const exp0 = splitExpenses(expenseList, concert.agencyAssumesExpenses !== false);
    const sharedNet0 = Math.max(0, (concert.amount || 0) - exp0.ambdos);
    const agency0 = round2(((concert.agencyPct ?? AGENCY_DEFAULT_PCT) / 100) * sharedNet0);
    const slots0 = concert.formationId ? formations.find((f) => f.id === concert.formationId)?.slots : null;
    const names0 = calledPeople(band, concert, slots0, concert.formationAssignments).map((p) => p.name);
    return { ...shareOut(names0, Math.max(0, sharedNet0 - agency0 - exp0.grup), {}), [AGENCY_PAYOUT_NAME]: agency0 };
  });
  const splitSavedRef = useRef(Object.keys(concert.payouts || {}).some((n) => n !== AGENCY_PAYOUT_NAME));
  const splitFollowsRef = useRef(false); // ha canviat perquè ha canviat la convocatòria
  const [payoutsSaving, setPayoutsSaving] = useState(false);
  // Qui ha editat el seu import/% a mà en aquesta sessió — els que encara no
  // hi són es reparteixen automàticament el que queda entre ells (per parts
  // iguals si encara no tenien res, o mantenint les proporcions que ja
  // tenien entre ells si ja n'hi havia).
  const [editedPayoutNames, setEditedPayoutNames] = useState<Set<string>>(new Set());

  // ---- Eliminar l'esdeveniment sencer (zona de perill, al peu) ----
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // ---- Riders del bolo (se'n pot triar més d'un) ----
  const [riderIds, setRiderIds] = useState<string[]>(() => (concert.riderIds ?? (concert.riderId ? [concert.riderId] : [])).filter((id) => riders.some((r) => r.id === id)));
  const [riderError, setRiderError] = useState("");
  const chosenRiders = riderIds.map((id) => riders.find((r) => r.id === id)).filter((r): r is Rider => !!r);

  // ---- Aprovació del rider ----
  const [apName, setApName] = useState("");
  const [apEmail, setApEmail] = useState("");
  const [apFormOpen, setApFormOpen] = useState(false);
  const [apBusy, setApBusy] = useState(false);
  const [apEmailStatus, setApEmailStatus] = useState<Record<string, string>>({});
  const currentApprovals = riderApprovals.filter((a) => riderIds.includes(a.riderId));
  // Els que encara no ha aprovat ningú són els que es poden enviar per aprovar.
  const pendingRiders = chosenRiders.filter((r) => !currentApprovals.some((a) => a.riderId === r.id && a.status === "aprovat"));
  const [apRider, setApRider] = useState("");
  const apRiderId = (pendingRiders.find((r) => r.id === apRider) || pendingRiders[0])?.id || "";

  async function chooseRiders(ids: string[]) {
    const before = riderIds;
    setRiderIds(ids); setRiderError("");
    try {
      await setConcertRidersAction(concert.id, ids);
      router.refresh();
    } catch {
      setRiderIds(before);
      setRiderError("No s'ha pogut desar. Torna-ho a provar.");
    }
  }

  async function handleSendApproval() {
    if (!apRiderId) return;
    setApBusy(true);
    await sendRiderApprovalAction({ concertId: concert.id, riderId: apRiderId, recipientName: apName, recipientEmail: apEmail });
    setApFormOpen(false);
    setApName(""); setApEmail("");
    router.refresh();
    setApBusy(false);
  }

  function approvalUrl(id: string): string {
    return `${window.location.origin}/a/${id}`;
  }

  function waApproval(a: RiderApproval) {
    const text = `Hola${a.recipientName ? " " + a.recipientName : ""}! Us passem el rider tècnic de ${concert.bandName} pel ${capitalize(formatDateFull(concert.date))}${concert.city ? " a " + concert.city : ""}. Podeu aprovar-lo o proposar canvis aquí: ${approvalUrl(a.id)}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
  }

  const accent = band?.color1 || bandColor(concert.bandId).color;
  const cityColor = bandColor("city:" + (cf.city || "?"));
  const venueColor = bandColor("venue:" + (cf.venue || "?"));
  const sc = statusColors(cf.status);

  const liveConcert: Concert = { ...concert, ...cf, amount: parseInt(cf.amount, 10) || 0, status: cf.status as Concert["status"], attendance: attendance as Concert["attendance"], substitutes, noSubstitute, convocatoriaExcluded, formationId, formationAssignments, contact, canAnnounce: cf.canAnnounce as Concert["canAnnounce"], ticketType: cf.ticketType as Concert["ticketType"], routeSheet: liveRs ?? concert.routeSheet };
  // Amb el tipus triat ara mateix (pot ser que encara no hagi tornat del servidor).
  const info = infoCompletion({ ...liveConcert, kind: kind as Concert["kind"] }, { amountFilled: cf.amount.trim() !== "" });
  // Tot el bolo junt (Informació i Full de ruta), per a la barra de dalt. Es
  // compta camp per camp, i un full de ruta encara sense desar hi compta igual.
  const wholeConcert: Concert = { ...liveConcert, routeSheet: normalizeRouteSheet(liveConcert.routeSheet as RouteSheet | null, { venue: liveConcert.venue, time: liveConcert.time }, band?.defaultRouteSheet as RouteSheetDefaults | null | undefined) as Concert["routeSheet"] };
  const rsPercent = liveConcert.routeSheet ? rsCompletionPercent(wholeConcert) : 0;
  const shortField = (l: string) => (l === "Contacte" ? "Dades del contacte" : l.replace(/^(Horari|Contacte): /, ""));
  const fill = (() => {
    const parts = [{ title: "Informació general", ...info }, ...ALL_RS_SECTIONS.map((s) => ({ title: SHARE_SECTION_LABELS[s], ...rsSectionTracking(wholeConcert, s) }))];
    const done = parts.reduce((n, g) => n + g.filled.length, 0), total = done + parts.reduce((n, g) => n + g.missing.length, 0);
    return { percent: total ? Math.round((done / total) * 100) : 100, missing: parts.map((g) => ({ title: g.title, items: g.missing.map(shortField) })) };
  })();
  // Seguiment d'un enllaç del formulari del promotor: què hi ha i què hi falta a
  // cada secció que aquest enllaç dona, i només dels camps que el formulari té.
  function trackingForSections(sections: string[]): SectionTrack[] {
    const asked = (l: string) => l !== "Import" && !l.endsWith(" del contacte");
    return ALL_SHARE_SECTIONS.filter((s) => sections.includes(s)).map((s) => {
      const t = s === "info" ? { filled: info.filled.filter(asked), missing: info.missing.filter(asked) } : rsSectionTracking(wholeConcert, s);
      return { key: s, filled: t.filled.map(shortField), missing: t.missing.map(shortField) };
    });
  }

  const linkedByName: Record<string, LinkedMember> = {};
  linkedMembers.forEach((m) => { linkedByName[m.memberName] = m; });
  const requestByMember: Record<string, BackupRequest> = {};
  backupRequests.forEach((r) => { if (r.status === "oberta") requestByMember[r.memberName] = r; });

  const members = band?.members || [];
  // Qui surti també a músics no es torna a comptar a crew (assistència,
  // "Integrants"...) — un tècnic que també toca només compta un cop.
  const crew = (band?.crew || []).filter((c) => !members.some((m) => normalize(m.name) === normalize(c.name)));
  // Qui queda fora d'aquest bolo: els que s'han tret a mà i, amb una formació
  // triada, els músics que no hi tenen plaça ni en poden ocupar cap (lib/callup).
  const activeSlots = formationId ? formations.find((f) => f.id === formationId)?.slots || null : null;
  const outNames = excludedNames(band, convocatoriaExcluded, activeSlots, formationAssignments);
  const isOut = (name: string) => !!outNames[name];
  const [newFormation, setNewFormation] = useState(false); // l'editor, quan el grup encara no en té cap
  const [personOpen, setPersonOpen] = useState<string | null>(null); // el panell d'una persona de la convocatòria
  const [subOpen, setSubOpen] = useState<string | null>(null); // a qui se li està escrivint el suplent
  // Els de fora van a baix i apagats. Mentre hi ha places buides, qui en pot
  // omplir una no es mou de lloc, perquè la llista no salti en anar triant.
  const openInstruments = new Set((activeSlots || []).filter((s) => !formationAssignments[s.id]).map((s) => s.instrument.toLowerCase()));
  const canFill = (m: (typeof members)[number]) => instrumentsFor(m).some((i) => openInstruments.has(i.toLowerCase()));
  const sortedMembers = [...members].sort((a, b) => Number(isOut(a.name) && !canFill(a)) - Number(isOut(b.name) && !canFill(b)));
  const sortedCrew = [...crew].sort((a, b) => Number(isOut(a.name)) - Number(isOut(b.name)));
  const callup = callupCount(band, attendance, convocatoriaExcluded, activeSlots, formationAssignments);
  // Al costat del títol de Músics i de Crew; també es veu amb la secció plegada.
  const callupBadge = ({ yes, total }: { yes: number; total: number }) => (
    <span className="cd-fsec-count" title={`Hi poden anar ${yes}; en calen ${total}`}><span aria-hidden="true">{yes}/{total}</span><span className="sr-only">Hi poden anar {yes}; en calen {total}</span></span>
  );
  const backups = band?.backups || [];

  // Ja no es desa sol: només apunta l'últim estat (informació + assistència
  // + convocatòria + suplents, tot plegat en una sola trucada quan es desi
  // de veres) i marca la pestanya com a bruta — vegeu saveNow, lligat al
  // botó "Guarda" de la capçalera.
  function schedulePersist(
    next: typeof cf, att = attendance, subs = substitutes, noSubs = noSubstitute, excl = convocatoriaExcluded, cont = contact, subConfirmed = substituteConfirmed,
    fId = formationId, fAssign = formationAssignments,
  ) {
    pendingSaveRef.current = { next, att, subs, noSubs, excl, cont, subConfirmed, fId, fAssign };
    setDirty(true);
  }

  // El tick de la capçalera desa (si hi ha res pendent) i torna directament
  // a la pestanya d'on venies (calendari o esdeveniments) — desar i sortir
  // en un sol clic, en comptes de desar i quedar-se a l'edició.
  async function savePending() {
    const p = pendingSaveRef.current;
    if (p) {
      setSaving(true);
      await saveConcertAction({
        id: concert.id,
        bandId: concert.bandId,
        bandName: concert.bandName,
        date: p.next.date, time: p.next.time, exactTime: p.next.exactTime, venue: p.next.venue, city: p.next.city, address: p.next.address,
        festaEntitat: p.next.festaEntitat, amount: parseInt(p.next.amount, 10) || 0, status: p.next.status,
        attendance: p.att, substitutes: p.subs, substituteConfirmed: p.subConfirmed, noSubstitute: p.noSubs, convocatoriaExcluded: { ...p.excl, ...excludedNames(band, p.excl, p.fId ? formations.find((f) => f.id === p.fId)?.slots : null, p.fAssign) }, contact: p.cont,
        formationId: p.fId, formationAssignments: p.fAssign,
        canAnnounce: p.next.canAnnounce as Concert["canAnnounce"], announceAfter: p.next.announceAfter,
        ticketType: p.next.ticketType as Concert["ticketType"],
        skipDefaults: true,
      });
      // Si no hi havia cap repartiment desat, no cal: el predeterminat ja surt
      // de qui està convocat.
      if (splitFollowsRef.current && splitSavedRef.current) await savePayoutsAction(concert.id, payouts);
      splitFollowsRef.current = false;
      pendingSaveRef.current = null;
      setContactSaved(p.cont);
      setDirty(false);
      setSaving(false);
    }
  }
  async function saveNow() {
    await savePending();
    router.back();
  }

  function setField<K extends keyof typeof cf>(k: K, v: string) {
    const next = { ...cf, [k]: v };
    setCf(next);
    schedulePersist(next);
  }

  // Triar un recinte (des d'Informació o des del Full de ruta — el mateix
  // camp, en un sol canvi perquè no es trepitgin entre ells) actualitza
  // sempre la població si el recinte en sap una, i empleix l'adreça
  // (carrer, número i població) si en sap el detall — vegeu
  // resolvePlaceToVenueFields a VenueSearchField.tsx (compartit amb el modal
  // ràpid de "Nou esdeveniment").
  // Cerca de la casella de Recinte: primer Google (els recintes amb el seu
  // carrer i número), i si no en troba res, Photon. Es guarden els resultats
  // sencers per saber, en triar-ne un, d'on venen.
  type VenueHit = Awaited<ReturnType<typeof searchVenuesAction>>[number] & { google?: boolean };
  const venueHits = useRef(new Map<string, VenueHit>());
  const searchVenueCandidates = useCallback(async (q: string) => {
    const g = await searchVenuesGoogleAction(q).catch(() => []);
    const r: VenueHit[] = g.length
      ? g.map((x) => ({ description: x.description, placeId: x.placeId, name: "", city: "", street: "", housenumber: "", lat: null, lon: null, google: true }))
      : await searchVenuesAction(q);
    venueHits.current = new Map(r.map((x) => [x.description, x]));
    return r;
  }, []);
  async function pickVenue(p: LinkPlace) {
    // Només un enllaç porta l'adreça per parts.
    if (p.city !== undefined) { applyVenue(linkToVenue(p)); return; }
    const r = venueHits.current.get(p.address);
    if (r?.google) {
      const d = await getPlaceDetailsAction(r.placeId);
      if (d) { await commitVenue({ ...d, name: d.name || p.address.split(",")[0] }); return; }
    }
    await commitVenue(r && !r.google
      ? { name: r.name || [r.street, r.housenumber].filter(Boolean).join(" ") || p.address.split(",")[0], city: r.city, street: r.street, housenumber: r.housenumber, lat: r.lat, lon: r.lon }
      : { name: (p.name || "").trim() || p.address.split(",")[0], lat: p.lat, lon: p.lon });
  }

  async function commitVenue(v: { name: string; city?: string; street?: string; housenumber?: string; lat?: number | null; lon?: number | null }) {
    applyVenue(await resolvePlaceToVenueFields(v));
  }
  // El recinte triat i, a part, el seu punt: és el que obren els mapes.
  const [venuePoint, setVenuePoint] = useState<VenuePoint | null>(null);
  function applyVenue({ lat, lon, placeId, ...fields }: VenuePick) {
    const next = { ...cfRef.current, ...fields };
    setCf(next);
    schedulePersist(next);
    if (lat == null || lon == null || !fields.address) return;
    const point = { address: fields.address, lat, lon, placeId };
    setVenuePoint(point);
    setVenuePointAction(concert.id, point).catch(() => {});
  }

  // Torna algú a la convocatòria, encara que a la formació no hi hagi lloc.
  const removedRef = useRef(new Set<string>()); // trets a mà: alliberar una plaça no els fa tornar
  function calledBack(name: string) {
    const excl = { ...convocatoriaExcluded }, m = members.find((x) => x.name === name);
    if (m && leftOut(m, activeSlots, formationAssignments)) excl[name] = false; else delete excl[name];
    removedRef.current.delete(name);
    return excl;
  }
  function excludedWith(slots: typeof activeSlots, assign: Record<string, string>) {
    const excl = excludedAfterFormation(band, convocatoriaExcluded, { slots: activeSlots, assignments: formationAssignments }, { slots, assignments: assign });
    if (!slots?.length) removedRef.current.clear();
    removedRef.current.forEach((n) => { if (Object.values(assign).some((x) => normalize(x) === normalize(n))) removedRef.current.delete(n); else excl[n] = true; });
    return excl;
  }

  function setAttendanceFor(name: string, val: "yes" | "no" | null) {
    const att = { ...attendance };
    if (val === null) delete att[name]; else att[name] = val;
    setAttendance(att);
    // Respondre (sí o no) és estar convocat: qui diu que no continua a la
    // llista, amb la casella del suplent, hi hagi o no una formació triada.
    if (isOut(name)) {
      const excl = calledBack(name);
      setConvocatoriaExcluded(excl);
      schedulePersist(cf, att, substitutes, noSubstitute, excl);
      return;
    }
    schedulePersist(cf, att);
  }

  function setSubstituteFor(name: string, sub: string) {
    const subs = { ...substitutes };
    if (sub) subs[name] = sub; else delete subs[name];
    setSubstitutes(subs);
    const noSubs = { ...noSubstitute };
    if (sub) delete noSubs[name];
    setNoSubstitute(noSubs);
    // Canviar el nom del suplent (o esborrar-lo) treu qualsevol confirmació
    // anterior — cal tornar a marcar el tick per a la persona nova.
    const subConfirmed = { ...substituteConfirmed };
    if (subConfirmed[name]) { delete subConfirmed[name]; setSubstituteConfirmed(subConfirmed); }
    schedulePersist(cf, attendance, subs, noSubs, convocatoriaExcluded, contact, subConfirmed);
  }

  function toggleSubConfirmed(name: string) {
    const subConfirmed = { ...substituteConfirmed };
    if (subConfirmed[name]) delete subConfirmed[name]; else subConfirmed[name] = true;
    setSubstituteConfirmed(subConfirmed);
    schedulePersist(cf, attendance, substitutes, noSubstitute, convocatoriaExcluded, contact, subConfirmed);
  }

  // Treu (o torna a afegir) un membre de la convocatòria d'aquest concert
  // en concret — mai del grup: només es desactiva visualment i queda fora
  // del recompte de la capçalera per a aquest bolo.
  // Qui tenia plaça a la formació la deixa lliure.
  function setExcludedFor(name: string, excluded: boolean) {
    if (!excluded) {
      const excl = calledBack(name);
      setConvocatoriaExcluded(excl);
      schedulePersist(cf, attendance, substitutes, noSubstitute, excl);
      return;
    }
    const assign = Object.fromEntries(Object.entries(formationAssignments).filter(([, n]) => normalize(n) !== normalize(name)));
    const changed = Object.keys(assign).length !== Object.keys(formationAssignments).length;
    const excl = { ...(changed ? excludedWith(activeSlots, assign) : convocatoriaExcluded), [name]: true };
    removedRef.current.add(name);
    setFormationAssignments(assign);
    setConvocatoriaExcluded(excl);
    schedulePersist(cf, attendance, substitutes, noSubstitute, excl, contact, substituteConfirmed, formationId, assign);
  }

  // Qui ocupa cada plaça de la formació. Els músics que ja no hi caben queden
  // fora de la convocatòria a l'acte, i tot el que en depèn (recomptes,
  // desplaçaments, repartiment) els segueix.
  function commitFormation(id: string | null, assign: Record<string, string>) {
    const excl = excludedWith((id && formations.find((f) => f.id === id)?.slots) || null, assign);
    setFormationId(id);
    setFormationAssignments(assign);
    setConvocatoriaExcluded(excl);
    schedulePersist(cf, attendance, substitutes, noSubstitute, excl, contact, substituteConfirmed, id, assign);
  }

  // Triar una formació nova sempre comença sense ningú assignat — qui toca
  // cada plaça es tria a mà, clicant l'instrument il·luminat a la llista de
  // músics de sota (vegeu assignSlot), o d'un sol cop amb "Assignació
  // automàtica" (vegeu fillEmptySlots).
  function setFormation(id: string | null) {
    commitFormation(id, {});
  }
  // Botó "Assignació automàtica": només omple les places que encara estan
  // buides (mai toca ni treu les que ja s'havien assignat a mà) amb qui ja
  // ha confirmat ("Sí") i toca aquell instrument — si dues persones
  // confirmades el toquen, la primera (per ordre de la llista) se'n queda
  // la plaça. Un cop fet, tant els músics assignats automàticament com els
  // que ja hi havia es poden tornar a treure o canviar a mà igualment.
  function fillEmptySlots() {
    const f = formationId ? formations.find((x) => x.id === formationId) : null;
    if (!f) return;
    const next = { ...formationAssignments };
    const used = new Set(Object.values(next).map((n) => normalize(n)));
    f.slots.forEach((s) => {
      if (next[s.id]) return;
      const person = members.find((m) =>
        attendance[m.name] === "yes" && !used.has(normalize(m.name)) && instrumentsFor(m).some((i) => i.toLowerCase() === s.instrument.toLowerCase())
      );
      if (person) { next[s.id] = person.name; used.add(normalize(person.name)); }
    });
    commitFormation(formationId, next);
  }
  // Clicar l'instrument il·luminat d'un músic l'assigna a la primera plaça
  // lliure d'aquell instrument (traient-lo abans de qualsevol altra plaça
  // que ja tingués) — tornar a clicar-lo el treu de la formació.
  function assignSlot(instrument: string, personName: string) {
    const f = formationId ? formations.find((x) => x.id === formationId) : null;
    if (!f) return;
    const next = { ...formationAssignments };
    Object.keys(next).forEach((slotId) => { if (normalize(next[slotId]) === normalize(personName)) delete next[slotId]; });
    const already = f.slots.some((s) => normalize(formationAssignments[s.id] || "") === normalize(personName) && s.instrument.toLowerCase() === instrument.toLowerCase());
    if (!already) {
      const openSlot = f.slots.find((s) => s.instrument.toLowerCase() === instrument.toLowerCase() && !next[s.id]);
      if (openSlot) next[openSlot.id] = personName;
    }
    commitFormation(formationId, next);
  }
  // Una plaça que es queda buida (ningú confirmat que toqui aquell
  // instrument) es pot omplir directament amb un suplent escrit a la pròpia
  // casella — independent dels membres del grup.
  function setSlotSubstitute(slotId: string, name: string) {
    const next = { ...formationAssignments };
    if (name) next[slotId] = name; else delete next[slotId];
    commitFormation(formationId, next);
  }
  function setContactField(field: keyof Concert["contact"], v: string) {
    const next = { ...contact, [field]: v };
    setContact(next);
    schedulePersist(cf, attendance, substitutes, noSubstitute, convocatoriaExcluded, next);
  }
  // En triar un suggeriment de l'autocompletat, s'omplen tots els camps
  // d'una sola vegada (no camp a camp) perquè no quedin desincronitzats.
  function pickContact(c: Contact) {
    const next = { name: c.name, phone: c.phone, email: c.email, company: c.company };
    setContact(next);
    schedulePersist(cf, attendance, substitutes, noSubstitute, convocatoriaExcluded, next);
  }

  // ---- Repartiment ----
  // Només hi entren els convocats a aquest bolo (ni els exclosos de la
  // convocatòria ni els qui han dit que no sense tenir suplent). Si algú fa
  // doble paper (músic i crew alhora), hi surt un sol cop amb tots els seus
  // rols junts en comptes de repetit; si el substitueix un suplent, el
  // suplent hi entra amb l'instrument/càrrec de qui substitueix.
  // Amb una formació, primer hi surt qui té plaça (vegeu calledPeople).
  const bandPersonInfo = useMemo(() => {
    const list = calledPeople(band, { attendance, substitutes, convocatoriaExcluded }, activeSlots, formationAssignments);
    return { order: list.map((p) => p.name), roleLabelsByName: Object.fromEntries(list.map((p) => [p.name, p.roles])) as Record<string, string[]> };
  }, [band, attendance, substitutes, convocatoriaExcluded, activeSlots, formationAssignments]);

  const amountNum = parseInt(cf.amount, 10) || 0;
  // Base de la comissió de l'agència: el caixet menys les despeses
  // compartides ("agència i grup"). Les que paga l'agència surten de la
  // seva comissió; les que paga el grup, del que es reparteixen músics i
  // crew; les d'altres no compten enlloc.
  const sharedNet = Math.max(0, amountNum - expenseSplit.ambdos);
  // L'import de l'agència sempre es deriva del seu % (fix) i la base
  // vigent — mai a l'inrevés. Si canvien les despeses o el caixet, el %
  // no es toca; només varia aquest import.
  const agencyAmt = round2((agencyPct / 100) * sharedNet);
  // El que de veres li queda a l'agència un cop pagades les seves despeses.
  const agencyNet = round2(agencyAmt - expenseSplit.agencia);
  async function persistAgencyPct(pct: number) {
    setAgencyPct(pct);
    await setAgencyPctAction(concert.id, pct);
    router.refresh();
  }
  // Manté payouts["Agència"] sincronitzat amb l'import derivat (per a les
  // altres pantalles — artista, estadístiques — que llegeixen aquesta
  // clau directament del repartiment desat).
  useEffect(() => {
    if (round2(payouts[AGENCY_PAYOUT_NAME] || 0) === agencyAmt) return;
    const next = { ...payouts, [AGENCY_PAYOUT_NAME]: agencyAmt };
    setPayouts(next);
    persistPayouts(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agencyAmt]);

  // La comissió de l'agència sempre va a part, mai barrejada amb el
  // repartiment de músics i crew: primer es treu el seu tall, i el que
  // quedi (bandPool) és el 100% que es reparteixen entre ells — els seus %
  // sempre sumen 100% entre ells mateixos, no es dilueixen amb el de
  // l'agència.
  const bandNames = bandPersonInfo.order;
  const bandPool = Math.max(0, sharedNet - agencyAmt - expenseSplit.grup);
  const namesKey = bandNames.join("\n");
  const prevNamesRef = useRef(namesKey);
  // El pes de cadascú, també el dels que ara són fora: si tornen a la
  // convocatòria, recuperen la seva proporció.
  const splitWeightsRef = useRef(payouts);
  function rememberSplit(next: Record<string, number>) {
    const old = splitWeightsRef.current;
    const sum = (o: Record<string, number>) => bandNames.reduce((t, n) => t + (o[n] || 0), 0);
    const scale = sum(old) > 0 && sum(next) > 0 ? sum(next) / sum(old) : 1;
    splitWeightsRef.current = { ...Object.fromEntries(Object.entries(old).map(([n, v]) => [n, v * scale])), ...next };
  }
  const bandTotal = bandNames.reduce((s, n) => s + (payouts[n] || 0), 0);

  // Editar l'import a mà de l'agència en realitat fixa un nou % (el que
  // representi aquell import sobre la base vigent) — mai queda com un
  // import solt independent del %.
  function editAgencyAmount(value: number) {
    value = Math.max(0, round2(value));
    // Sense arrodonir el % a l'enter més proper: si no, per exemple 5€
    // sobre un caixet de 1000€ (0,5%) es convertia en 0% o 1% (0€ o 10€) i
    // no es podia escriure l'import de veres — el % es guarda amb tota la
    // precisió que calgui perquè l'import reconstruït sigui exacte.
    const pct = sharedNet ? (value / sharedNet) * 100 : agencyPct;
    persistAgencyPct(pct);
  }
  function editAgencyPct(pct: number) {
    persistAgencyPct(Math.max(0, pct));
  }

  function equalSplit() {
    if (!bandNames.length || !bandPool) return;
    const totalCents = toCents(bandPool);
    const per = Math.floor(totalCents / bandNames.length);
    const next: Record<string, number> = { ...payouts };
    bandNames.forEach((n, i) => { next[n] = (per + (i === 0 ? totalCents - per * bandNames.length : 0)) / 100; });
    setPayouts(next);
    setEditedPayoutNames(new Set());
    rememberSplit(next);
    persistPayouts(next);
  }

  async function persistPayouts(next: Record<string, number>) {
    splitSavedRef.current = true;
    setPayoutsSaving(true);
    await savePayoutsAction(concert.id, next);
    router.refresh();
    setPayoutsSaving(false);
  }

  // Si canvia el que queda per repartir entre músics i crew (bandPool —
  // perquè canvien les despeses, el caixet, o la pròpia comissió de
  // l'agència), es reescala tot el seu repartiment ja fet
  // proporcionalment, mantenint els % que hi havia entre ells — mai
  // deixant els imports antics tal qual (que ja no sumarien el total
  // correcte).
  // Només es reescalen els que encara NO s'han editat a mà (la mateixa
  // bossa que fa servir editPayout) — qui ja s'ha fixat un
  // import o % es queda tal qual, encara que canviï el bandPool (despeses,
  // caixet o comissió de l'agència).
  const prevBandPoolRef = useRef(bandPool);
  useEffect(() => {
    const prevPool = prevBandPoolRef.current;
    prevBandPoolRef.current = bandPool;
    if (prevPool === bandPool || !bandNames.length) return;
    const next = redistributeAmongFree(editedPayoutNames);
    setPayouts(next);
    rememberSplit(next);
    persistPayouts(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bandPool]);

  // Xarxa de seguretat: si per qualsevol motiu (imports fixats a mà que
  // sumin més del compte, un bandPool que ha encongit per sota del que ja
  // hi havia fixat...) el total repartit se surt del bandPool, es
  // reescala TOT (fins i tot els imports fixats) proporcionalment perquè
  // hi torni a cabre exactament — mantenint els % relatius de cadascú
  // entre ells, mai deixant-ho "per sobre" del pressupost.
  useEffect(() => {
    if (prevNamesRef.current !== namesKey) return; // ja ho torna a repartir l'efecte de sota
    if (!bandNames.length || bandTotal <= bandPool + 0.01 || bandTotal <= 0) return;
    const scale = bandPool / bandTotal;
    const next: Record<string, number> = { ...payouts };
    // En cèntims i amb l'última persona quedant-se el que falti o sobri per
    // l'arrodoniment: així la suma és exacta.
    let left = toCents(bandPool);
    bandNames.forEach((n, i) => {
      const cents = i === bandNames.length - 1 ? left : Math.min(left, Math.round(toCents(payouts[n] || 0) * scale));
      next[n] = cents / 100;
      left -= cents;
    });
    setPayouts(next);
    persistPayouts(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bandTotal, bandPool]);

  // Quan canvia qui està convocat (per la formació, a mà o perquè algú diu que
  // no), el repartiment el segueix: qui queda fora ja no hi té import i el
  // total es torna a repartir entre els que hi van, amb les proporcions que
  // tenien. Es desa amb la convocatòria, no abans (vegeu saveNow).
  useEffect(() => {
    if (prevNamesRef.current === namesKey) return;
    prevNamesRef.current = namesKey;
    const fixedNames = bandNames.filter((n) => editedPayoutNames.has(n));
    const fixed = fixedNames.length < bandNames.length ? Object.fromEntries(fixedNames.map((n) => [n, payouts[n] || 0])) : {};
    setPayouts({ [AGENCY_PAYOUT_NAME]: agencyAmt, ...shareOut(bandNames, bandPool, splitWeightsRef.current, fixed) });
    splitFollowsRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [namesKey]);

  // En editar l'import (o el %, que passa per aquí igual un cop convertit a
  // €) d'un músic o d'algú de la crew, la resta del bandPool es reparteix
  // automàticament entre els que encara no s'han tocat en aquesta sessió:
  // a parts iguals si encara no tenien res assignat, o mantenint les
  // proporcions que ja tenien entre ells si ja n'hi havia (encara que el
  // nou total se surti del bandPool — llavors la resta simplement es
  // reparteix la part que quedi, amb el mateix criteri). Mai es deixa cap
  // import en negatiu: com a molt, 0. Tot es mou en cèntims per no
  // arrossegar errors d'arrodoniment. L'agència no hi entra mai — sempre
  // va a part (editAgencyAmount / editAgencyPct).
  function redistributeAmongFree(editedNames: Set<string>, overrides: Record<string, number> = {}): Record<string, number> {
    const next: Record<string, number> = { ...payouts, ...overrides };
    const free = bandNames.filter((n) => !editedNames.has(n));
    const editedSumCents = bandNames.filter((n) => editedNames.has(n)).reduce((s, n) => s + toCents(next[n] || 0), 0);
    const remainingCents = Math.max(0, toCents(bandPool) - editedSumCents);
    if (free.length) {
      const freeCurrentSumCents = free.reduce((s, n) => s + toCents(payouts[n] || 0), 0);
      let assignedCents = 0;
      free.forEach((n, i) => {
        const isLast = i === free.length - 1;
        const share = freeCurrentSumCents > 0 ? toCents(payouts[n] || 0) / freeCurrentSumCents : 1 / free.length;
        const vCents = Math.max(0, isLast ? remainingCents - assignedCents : Math.round(share * remainingCents));
        next[n] = vCents / 100;
        assignedCents += vCents;
      });
    }
    return next;
  }
  function editPayout(name: string, value: number) {
    value = Math.max(0, round2(value));
    const newEdited = new Set(editedPayoutNames);
    newEdited.add(name);
    const next = redistributeAmongFree(newEdited, { [name]: value });
    setPayouts(next);
    rememberSplit(next);
    setEditedPayoutNames(newEdited);
  }
  // ---- Facturació ----
  const clientKey = concert.venue;
  const cd = clientDetails[clientKey] || { clientName: clientKey, cif: "", nom: "", address: "" };
  const [clientForm, setClientForm] = useState({ nom: cd.nom, cif: cd.cif, address: cd.address });

  // Capçalera i pestanyes
  const venueMapsQuery = [cf.venue, cf.address, cf.address.includes((cf.city || "").split(",")[0].trim()) ? "" : cf.city].filter((x) => (x || "").trim()).join(", ");
  // Casella del Recinte: la mateixa a Informació i a l'Actuació del full de ruta.
  const venueField = (
    <CheckedAddressField
      value={cf.venue} verified={!!cf.venue.trim() && !!cf.address.trim()}
      placeholder="Nom del recinte, adreça o enllaç de Google Maps"
      okText={cf.address ? `Adreça comprovada: ${cf.address}` : "Adreça comprovada"}
      searchAction={searchVenueCandidates} linkAction={addressFromMapsLinkAction}
      onText={(v) => { const next = { ...cfRef.current, venue: v, address: "" }; setCf(next); schedulePersist(next); }}
      onPick={pickVenue}
      // El mapa obre el punt triat; si no n'hi ha cap de desat, busca el
      // recinte pel nom i l'adreça.
      after={<MapsCheckButton query={venueMapsQuery} at={venuePoint?.address === cf.address.trim() ? venuePoint : venuePointOf({ address: cf.address, routeSheet: concert.routeSheet })} />}
    />
  );
  // En gran, la població; al costat, el grup; a sota, el títol.
  // Tipus d'esdeveniment, com l'estat: només es veu el triat i es canvia des
  // del desplegable. Tipus i estat junts: a l'escriptori, a la dreta del
  // títol; al mòbil, en una fila a sota.
  const kindColor = KIND_META[kind]?.color;
  const kindSelect = (where: string) => (
    <div className={"cd-kind-wrap " + where} data-help="bolo-estat">
      <Dropdown className="field-input cd-status-select cd-kind-select" title="Tipus d'esdeveniment" value={kind} style={{ color: kindColor, borderColor: kindColor }}
        onChange={async (e) => { const k = e.target.value; if (k === kind) return; setKind(k as typeof kind); await setConcertKindAction(concert.id, k as (typeof EVENT_KINDS)[number]); router.refresh(); }}>
        {EVENT_KINDS.map((k) => <option key={k} value={k} style={{ color: KIND_META[k]?.color }}>{KIND_META[k]?.label || k}</option>)}
      </Dropdown>
      {/* L'estat, just al costat del tipus. Marc i lletra del color de
          l'estat; a la llista, cada opció amb el seu. */}
      <Dropdown className="field-input cd-status-select" title="Estat" value={cf.status} style={{ color: sc.color, borderColor: sc.color }} onChange={(e) => setField("status", e.target.value)}>
        {STATUS_CYCLE.map((st) => <option key={st} value={st} style={{ color: statusColors(st).color }}>{capitalize(st)}</option>)}
      </Dropdown>
      {kind === "bolo" && <FillProgress percent={fill.percent} missing={fill.missing} />}
    </div>
  );
  const tabBadge: Partial<Record<string, string>> = {
    info: `${info.percent}%`,
    ruta: `${rsPercent}%`,
    assistencia: callup.total ? `${callup.yes}/${callup.total}` : "",
    facturacio: totalExpenses ? formatCurrency(totalExpenses) : "",
  };
  // Les pestanyes amb un 95 % o més es ressalten en lila.
  const tabDone: Partial<Record<string, boolean>> = { info: info.percent >= 95, ruta: rsPercent >= 95 };


  // ---- Repartiment ----
  const splitTotal = round2(agencyAmt + bandPool);
  const splitPct = (v: number) => (sharedNet ? (v / sharedNet) * 100 : 0);
  // El gràfic: tot el caixet, amb el que se'n va abans d'arribar a músics i crew.
  const parts = feeParts({ fee: amountNum, expenses: expenseSplit, commission: agencyAmt, people: bandNames.map((n) => payouts[n] || 0) });
  const neutral = [
    { color: EXPENSES_COLOR, amount: parts.expenses, label: "Despeses" },
    { color: AGENCY_COLOR, amount: parts.commission, label: "Comissió de l'agència" },
    { color: LEFT_COLOR, amount: parts.left, label: "Per repartir" },
  ].filter((x) => x.amount > 0);
  // Qui és crew (o hi va en lloc seu); qui també és músic compta com a músic.
  const crewNames = new Set(crew.filter((m) => !members.some((x) => x.name === m.name)).map((m) => (attendance[m.name] === "no" ? substitutes[m.name] || "" : m.name)));
  const compactName = compactNames(bandNames); // al mòbil, «Maria P.»
  // Una fila de la llista. Sense «onAmount», només de lectura: els imports hi
  // cauen a la mateixa columna que els de les caselles.
  function splitRow(name: string, o: {
    color: string; detail?: React.ReactNode; amount: number | undefined; pct?: number; tick?: boolean; picture: React.ReactNode;
    onAmount?: (v: number) => void; onPct?: (v: number) => void; onDone?: () => void;
  }) {
    const read = (text: string, unit: string) => <span className="cd-split-num read"><b>{text}</b><span>{unit}</span></span>;
    return (
      <div key={name} className="cd-split-row">
        <i className="cd-split-color" style={{ background: o.color }} aria-hidden="true" />
        {o.picture}
        <span className="cd-split-name">
          <span><span className="cd-wide-only">{name}</span><span className="cd-narrow-only" title={name}>{bandNames.includes(name) ? compactName(name) : name}</span>{o.tick && <VerifiedTick size={12} />}</span>
          {o.detail && <small>{o.detail}</small>}
        </span>
        {o.onAmount ? (
          <label className="cd-split-num"><NumberField decimals={2} className="field-input cd-payout-input" aria-label={`Import de ${name}`} placeholder="0"
            value={o.amount} onChange={o.onAmount} onBlur={o.onDone} /><span>€</span></label>
        ) : read(numberText(o.amount, 2, true).replace("-", "−"), "€")}
        {o.onPct ? (
          <label className="cd-split-num pct"><NumberField decimals={1} className="field-input cd-payout-pct-input" aria-label={`Percentatge de ${name}`} placeholder="0"
            value={o.pct} onChange={o.onPct} onBlur={o.onDone} /><span>%</span></label>
        ) : o.pct !== undefined && read(numberText(o.pct, 1, true), "%")}
      </div>
    );
  }
  const splitIcon = (name: IconName) => <span className="cd-payout-agency-icon" aria-hidden="true"><Icon name={name} /></span>;

  // ---- Convocatòria: una fila per persona (músics i crew, igual) ----
  const activeFormation = formationId ? formations.find((f) => f.id === formationId) || null : null;
  // Amb una formació triada, només els instruments que hi encaixen.
  function shownInstruments(m: (typeof members)[number]): string[] {
    if (!activeFormation) return instrumentsFor(m);
    const wanted = new Set(activeFormation.slots.map((s) => s.instrument.toLowerCase()));
    return instrumentsFor(m).filter((i) => wanted.has(i.toLowerCase()));
  }
  // Els instruments d'una persona i si hi té plaça, per a la fila i el panell.
  function personInstruments(m: (typeof members)[number]): PersonInstrument[] {
    return shownInstruments(m).map((ins) => {
      const slots = (activeFormation?.slots || []).filter((s) => s.instrument.toLowerCase() === ins.toLowerCase());
      const mine = slots.some((s) => normalize(formationAssignments[s.id] || "") === normalize(m.name));
      const by = slots.map((s) => formationAssignments[s.id]).filter(Boolean).map(callupName).join(", ");
      return { name: ins, slot: mine ? "mine" : slots.some((s) => !formationAssignments[s.id]) ? "open" : "", by };
    });
  }
  const callupName = compactNames([...members, ...crew].map((p) => p.name));
  const sheetMember = personOpen ? members.find((m) => m.name === personOpen) : undefined;
  const sheetCrew = personOpen && !sheetMember ? crew.find((m) => m.name === personOpen) : undefined;
  function attRow(name: string, { search, line, about }: { search: { instruments?: string[]; role?: string }; line: React.ReactNode; about: string }) {
    const linked = linkedByName[name];
    const att = attendance[name];
    const req = requestByMember[name];
    const excluded = isOut(name);
    const photo = photosByName[normalize(name)];
    return (
      <div key={name} className={"cd-att-row cv-row" + (excluded ? " att-excluded" : "")}>
        <img className="member-photo backup-photo" src={photo ? `/api/file/${photo}` : personPhotoDataUri(name)} alt="" />
        <span className="cv-name">
          <span className="cd-wide-only">{name}</span><span className="cd-narrow-only">{callupName(name)}</span>
          {linked && <VerifiedTick size={13} title={`Usuari d'Escenari: ${linked.email} — pot confirmar des de la seva app`} />}
          <span className="cv-go" aria-hidden="true">›</span>
        </span>
        {line}
        {!excluded && unavailByMember[name] && (
          <div className="cd-att-unavail-warning">Marcat com a no disponible: &quot;{unavailByMember[name]}&quot;</div>
        )}
        <button type="button" className="cv-open" aria-haspopup="dialog" aria-label={[name, about, "més opcions"].filter(Boolean).join(", ")} onClick={() => setPersonOpen(name)} />
        {excluded ? (
          <button type="button" className="cd-att-exclude-btn" title="Torna a la convocatòria" aria-label={`Torna ${name} a la convocatòria`} onClick={() => setExcludedFor(name, false)}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>
          </button>
        ) : (
          <div className="cd-att-tc" role="group" aria-label={`Resposta de ${name}`} data-help="bolo-assistencia-resposta">
            <TickCrossButtons value={att === "yes" ? true : att === "no" ? false : undefined} onChange={(v) => { setSubOpen(null); setAttendanceFor(name, v === true ? "yes" : v === false ? "no" : null); }} />
          </div>
        )}
        {!excluded && att === "no" && !substitutes[name] && !req && subOpen !== name && (
          <div className="cd-att-sub cv-sub-closed">
            <button type="button" className="cv-sub-add" aria-label={`Assignar suplent a ${name}`} onClick={() => setSubOpen(name)} data-help="bolo-suplent-assignar">+ Assignar suplent</button>
          </div>
        )}
        {!excluded && att === "no" && (!!substitutes[name] || !!req || subOpen === name) && (
          <div className="cd-att-sub">
            <input
              className="field-input" type="text" list="cd-backups-list" placeholder="Suplent" aria-label={`Suplent de ${name}`}
              value={substitutes[name] || ""} autoFocus={subOpen === name}
              onFocus={() => setSubOpen(name)}
              onKeyDown={(e) => { if (e.key === "Escape" && !substitutes[name]) setSubOpen(null); }}
              onChange={(e) => setSubstituteFor(name, e.target.value)}
            />
            {substitutes[name] && (
              <button
                type="button" className={"cd-att-btn cd-att-icon-btn yes" + (substituteConfirmed[name] ? " active" : "")}
                title={substituteConfirmed[name] ? "Suplent confirmat — toca per treure la confirmació" : "Marca el suplent com a confirmat"}
                onClick={() => toggleSubConfirmed(name)}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
              </button>
            )}
            {!substitutes[name] && !req && (
              <button
                type="button" className="btn-outline cd-publish-btn" data-help="bolo-suplent-publica"
                onClick={async () => {
                  await publishBackupRequestAction({ bandId: concert.bandId, concertId: concert.id, memberName: name, ...search, note: "" });
                  router.refresh();
                }}
              ><span className="cd-wide-only">Publica cerca de suplent</span><span className="cd-narrow-only">Publica cerca</span></button>
            )}
            {req && (
              <SubRequestBox
                req={req}
                onDecided={(app, status) => { if (status === "acceptada") setSubstitutes((prev) => ({ ...prev, [name]: app.name })); router.refresh(); }}
                onWithdraw={async () => { await setBackupRequestStatusAction(req.id, "cancel·lada"); router.refresh(); }}
              />
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="glow concert-detail" style={{ ["--band-accent" as string]: accent }}>

      {/* Capçalera */}
      <div className="cd-topbar">
        <BackLink onClick={handleBack} help="bolo-tornar" />
        {/* Sense botó de desar: en tirar enrere amb canvis, es pregunta si es desen. */}
        {dirty && !saving && <span className="cd-unsaved">Canvis sense desar</span>}
      </div>

      {confirmBackOpen && (
        <SaveChangesDialog
          busy={saving}
          onStay={() => setConfirmBackOpen(false)}
          onDiscard={() => { setConfirmBackOpen(false); router.back(); }}
          onSave={() => { void saveNow(); }}
        />
      )}

      {clashes.length > 0 && (
        <div className="clash-banner">
          <strong><Icon name="alert" /> Possible conflicte de dates</strong>
          {clashes.map((c, i) => <div key={i}>{c}</div>)}
        </div>
      )}

      {/* Capçalera: què és, quan i on, l'estat i les accions. Els
          percentatges d'abans (mesuradors) ara van a les pestanyes. */}
      <EventHead city={cf.city} venue={cf.venue} kind={kind} bandName={concert.bandName} date={cf.date} sub={cf.festaEntitat} beside={kindSelect("cd-kind-desk")}>
        {/* El tipus decideix què s'hi demana: els bolos ho porten tot. */}
        {kindSelect("cd-kind-mob")}
      </EventHead>

      {/* Pestanyes, amb el que porta fet cadascuna (i la seva marca de l'ajuda guiada, data-help) */}
      <div className="cd-tabs" role="tablist">
        {CONCERT_TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={"cd-tab" + (tab === k ? " active" : "")} onClick={() => setTab(k)} data-help={helpOf[k]}>
            {label}{tabBadge[k] && <span className={"cd-tab-badge" + (tabDone[k] ? " done" : "")}>{tabBadge[k]}</span>}
          </button>
        ))}
      </div>

      {/* Informació */}
      {tab === "info" && (<>
      <section className="cd-fsec" id="cd-info">
        <FoldTitle>Informació general</FoldTitle>
        <div className="cd-fbox cd-fgrid">
          <div className="cd-f span-2" data-help="bolo-titol">
            <label className="cd-flabel" htmlFor="cd-f-title">Títol</label>
            <input id="cd-f-title" className="field-input" value={cf.festaEntitat} onChange={(e) => setField("festaEntitat", e.target.value)} placeholder="Festa major, ajuntament…" />
          </div>
          <div className="cd-f" data-help="bolo-data">
            <span className="cd-flabel">Data</span>
            <InlineDatePicker value={cf.date} onChange={(v) => setField("date", v)} today={today} />
          </div>
          {/* L'import al costat de la data, perquè les dues hores vagin juntes. */}
          {kind === "bolo" && (
            <div className="cd-f" data-help="bolo-import">
              <label className="cd-flabel" htmlFor="cd-f-amount">Import (sense IVA)</label>
              <div className="cd-money">
                <NumberField id="cd-f-amount" showZero className="field-input" value={cf.amount} onChange={(_, text) => setField("amount", text)} />
                <span aria-hidden="true">€</span>
              </div>
            </div>
          )}
          <div className="cd-f half" data-help="bolo-hora">
            <span className="cd-flabel">Hora aproximada</span>
            <TimePeriodBubble time={cf.time} onChange={(v) => setField("time", v)} />
          </div>
          <div className="cd-f half">
            <label className="cd-flabel" htmlFor="cd-f-exact">Hora exacta</label>
            <TimeField id="cd-f-exact" title="Hora exacta" suggest={cf.time} value={cf.exactTime} onChange={(v) => setField("exactTime", v)} />
          </div>
          <div className="cd-f span-2" data-help="bolo-recinte">
            <span className="cd-flabel">Recinte</span>
            {/* Nom del recinte, adreça o enllaç de Google Maps. Comprovat quan
                s'ha triat de la llista (o d'un enllaç): llavors en tenim la
                població i l'adreça. Escrit a mà, ja no és comprovat. */}
            {venueField}
          </div>
          {kind === "bolo" && (
            <>
              <div className="cd-f half">
                <span className="cd-flabel">Es pot anunciar?</span>
                <div className="cd-seg compact" role="group" aria-label="Es pot anunciar?">
                  <button type="button" aria-pressed={cf.canAnnounce === "yes"} className={"cd-seg-btn yes" + (cf.canAnnounce === "yes" ? " on" : "")} onClick={() => setField("canAnnounce", cf.canAnnounce === "yes" ? "" : "yes")}>Sí</button>
                  <button type="button" aria-pressed={cf.canAnnounce === "no"} className={"cd-seg-btn no" + (cf.canAnnounce === "no" ? " on" : "")} onClick={() => setField("canAnnounce", cf.canAnnounce === "no" ? "" : "no")}>No</button>
                </div>
              </div>
              {/* Sempre muntat (només s'amaga) perquè en sortir no mogui res. */}
              <div className={"cd-f half" + (cf.canAnnounce === "no" ? "" : " ghost")} aria-hidden={cf.canAnnounce !== "no"}>
                <span className="cd-flabel"><span className="cd-wide-only">No es pot anunciar fins al dia</span><span className="cd-narrow-only">Fins al dia</span></span>
                <InlineDatePicker value={cf.announceAfter} onChange={(v) => setField("announceAfter", v)} today={today} title="No es pot anunciar fins al dia" optional base={cf.date} />
              </div>
              <div className="cd-f span-2">
                <span className="cd-flabel">Tipus d&apos;entrada</span>
                <div className="cd-seg compact" role="group" aria-label="Tipus d'entrada">
                  <button type="button" aria-pressed={cf.ticketType === "gratuit"} className={"cd-seg-btn" + (cf.ticketType === "gratuit" ? " on" : "")} onClick={() => setField("ticketType", cf.ticketType === "gratuit" ? "" : "gratuit")}>Gratuïta</button>
                  <button type="button" aria-pressed={cf.ticketType === "pagament"} className={"cd-seg-btn" + (cf.ticketType === "pagament" ? " on" : "")} onClick={() => setField("ticketType", cf.ticketType === "pagament" ? "" : "pagament")}>De pagament</button>
                </div>
              </div>
            </>
          )}
          {kind !== "bolo" && (
            <>
              <div className="cd-f">
                <span className="cd-flabel">Es repeteix</span>
                <Dropdown className="field-input" value={repeatFreq} onChange={(e) => setRepeatFreq(e.target.value as typeof repeatFreq)}>
                  <option value="cap">No es repeteix</option>
                  <option value="setmanal">Cada setmana</option>
                  <option value="quinzenal">Cada 2 setmanes</option>
                  <option value="mensual">Cada mes</option>
                </Dropdown>
              </div>
              <div className={"cd-f" + (repeatFreq !== "cap" ? "" : " ghost")} aria-hidden={repeatFreq === "cap"}>
                <span className="cd-flabel">Fins al dia</span>
                <InlineDatePicker
                  value={repeatUntil} onChange={(v) => { setRepeatUntil(v); handleRepeat(v); }} today={today}
                  title="Es repeteix fins al dia" minDate={cf.date} initialMonth={cf.date} highlightDates={repeatOccurrences}
                />
                {(repeating || repeatResult) && (
                  <div className="t-dim" style={{ fontSize: 11.5 }}>{repeating ? "Creant…" : repeatResult}</div>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      <section className="cd-fsec" id="cd-contact" data-help="bolo-contacte">
        <FoldTitle>Contacte</FoldTitle>
        <div className="cd-fbox cd-fgrid">
          <div className="cd-f">
            <span className="cd-flabel">Nom</span>
            <ContactAutocomplete className="field-input" placeholder="Nom" value={contact.name} onNameChange={(v) => setContactField("name", v)} onPick={pickContact} contacts={contacts} />
          </div>
          <div className="cd-f">
            <label className="cd-flabel" htmlFor="cd-f-cphone">Telèfon</label>
            <input id="cd-f-cphone" className="field-input" type="tel" value={contact.phone} onChange={(e) => setContactField("phone", e.target.value)} />
          </div>
          <div className="cd-f">
            <label className="cd-flabel" htmlFor="cd-f-cemail">Correu</label>
            <input id="cd-f-cemail" className="field-input" type="email" value={contact.email} onChange={(e) => setContactField("email", e.target.value)} />
          </div>
          <div className="cd-f">
            <label className="cd-flabel" htmlFor="cd-f-ccompany">Empresa</label>
            <input id="cd-f-ccompany" className="field-input" type="text" value={contact.company} onChange={(e) => setContactField("company", e.target.value)} />
          </div>
        </div>
      </section>
      </>)}

      {/* Assistència */}
      {tab === "assistencia" && (
      <div className="cd-tabbody" id="cd-assistencia">
        {/* Compartida per tots els camps de substitut d'aquesta pestanya —
            suggereix els suplents de confiança del grup, però deixa
            escriure qualsevol altre nom que encara no hi sigui guardat. */}
        <datalist id="cd-backups-list">
          {backups.map((b) => <option key={b.name} value={b.name} />)}
        </datalist>
        {/* El format, a dalt de tot: es tria primer i després qui ocupa cada plaça. */}
        {formations.length === 0 && kind === "bolo" && (
          <section className="cd-fsec">
            <FoldTitle>Formació</FoldTitle>
            <div className="cd-fbox cd-formation-empty">
              <div className="cv-share-row">
                <div className="cd-subtitle">Encara no n&apos;hi ha cap</div>
                <InfoButton title="Formació" rows={FORMATION_HELP} />
              </div>
              {band && <button type="button" className="btn-outline cd-head-btn" onClick={() => setNewFormation(true)} data-help="bolo-formacio-crea">Crear formació</button>}
            </div>
            {band && newFormation && <FormationEditor band={band} formation={null} onClose={() => { setNewFormation(false); router.refresh(); }} />}
          </section>
        )}
        {formations.length > 0 && (
          <section className="cd-fsec">
          <div className="cd-fsec-head">
            <FoldTitle>Formació</FoldTitle>
            {/* Plegada, quina hi ha triada. */}
            {activeFormation && <span className="cd-fsec-count cd-when-folded">{activeFormation.name}</span>}
          </div>
          <div className="cd-fbox cd-formation-picker" data-help="bolo-formacio">
            <div className="cd-formation-pick">
              <FormationSelect value={formationId || ""} formations={formations} onChange={(id) => setFormation(id || null)} />
              {formationId && <button type="button" className="btn-outline cd-head-btn" onClick={fillEmptySlots}>Assignació automàtica</button>}
            </div>
            {formationId && (() => {
              const f = formations.find((x) => x.id === formationId);
              if (!f) return null;
              return (
                <div className="cd-formation-slots-row">
                  {f.slots.map((s) => {
                    const assignedName = formationAssignments[s.id];
                    return (
                      <div key={s.id} className="cd-formation-slot-card">
                        <span className="cd-formation-slot-instrument">
                          <InstrumentIcon name={s.instrument} icon={instrumentIconKey(s.instrument)} size={30} />
                          {s.instrument}
                        </span>
                        <div className={"cd-formation-slot-namebox" + (assignedName ? "" : " empty")}>
                          {assignedName ? (
                            <>
                              <img className="member-photo" src={photosByName[normalize(assignedName)] ? `/api/file/${photosByName[normalize(assignedName)]}` : personPhotoDataUri(assignedName)} alt="" />
                              <span className="cd-wide-only">{assignedName}</span><span className="cd-narrow-only" title={assignedName}>{callupName(assignedName)}</span>
                              <button type="button" className="cd-formation-slot-clear" title="Buida la plaça" onClick={(e) => { e.stopPropagation(); setSlotSubstitute(s.id, ""); }}>✕</button>
                            </>
                          ) : (
                            <BackupSuggestInput
                              value="" backups={backups} placeholder="Assigna un suplent…"
                              onCommit={(v) => { if (v) setSlotSubstitute(s.id, v); }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
          </section>
        )}

        <section className="cd-fsec">
        <div className="cd-fsec-head">
          <FoldTitle>Músics</FoldTitle>
          {callupBadge(callup.music)}
        </div>
        {members.length === 0 ? (
          <div className="cd-fbox t-dim" style={{ fontSize: 13 }}>Aquest concert no té grup amb membres assignat.</div>
        ) : (
          <div className="cd-fbox cd-attendance-list cd-att-table" data-help="bolo-musics">
            {sortedMembers.map((m) => attRow(m.name, (() => {
              const items = personInstruments(m), inss = items.map((x) => x.name), mine = items.find((x) => x.slot === "mine");
              // De qui és fora només cal veure què toca si pot omplir una plaça.
              const show = items.length > 0 && (!isOut(m.name) || canFill(m));
              return { search: { instruments: inss }, line: show && <InstrumentLine items={items} onPick={(ins) => assignSlot(ins, m.name)} />, about: mine ? mine.name : inss.join(", ") };
            })()))}
          </div>
        )}
        </section>


        {/* Crew: mateix seguiment d'assistència i mateixa cerca de suplent
            que els músics (tria entre els backups del grup o publica una
            cerca oberta a la borsa) — sense repartiment, que és cosa dels
            músics. La cerca oberta hi busca un "càrrec" (m.role) en comptes
            d'instruments. */}
        {crew.length > 0 && (
          <section className="cd-fsec">
            <div className="cd-fsec-head">
              <FoldTitle>Crew</FoldTitle>
              {callupBadge(callup.crew)}
            </div>
            <div className="cd-fbox cd-attendance-list cd-att-table">
              {sortedCrew.map((m) => attRow(m.name, { search: { role: m.role }, line: m.role && !isOut(m.name) && <span className="cv-line cv-role" title={m.role}>{m.role}</span>, about: m.role || "" }))}
            </div>
          </section>
        )}

        {(sheetMember || sheetCrew) && (
          <PersonSheet
            name={(sheetMember || sheetCrew)!.name} role={sheetCrew?.role} out={isOut((sheetMember || sheetCrew)!.name)}
            instruments={sheetMember ? personInstruments(sheetMember) : []} formation={sheetMember && activeFormation ? activeFormation.name : undefined}
            onInstrument={(ins) => assignSlot(ins, sheetMember!.name)} onToggleOut={() => setExcludedFor(personOpen!, !isOut(personOpen!))} onClose={() => setPersonOpen(null)}
          />
        )}

        {members.length > 0 && <ConvocatoriaShare concert={concert} />}
      </div>
      )}

      {/* Full de ruta */}
      {tab === "ruta" && (
      <div className="cd-tabbody" id="cd-ruta">
        <div className="cd-tab-tools">
          <button type="button" className="btn-outline cd-head-btn" onClick={() => setRsPreviewOpen(true)} data-help="bolo-ruta-previsualitza">Previsualitza el full de ruta</button>
        </div>
        <RouteSheetEditor layout="form" actuacioField={venueField} concert={concert} venue={cf.venue} city={cf.city} onVenueCityChange={commitVenue} address={cf.address} onAddressChange={(v) => setField("address", v)} exactTime={cf.exactTime} onExactTimeChange={(v) => setField("exactTime", v)} vehicles={band?.vehicles || []} bandDefaultRouteSheet={band?.defaultRouteSheet || null} contacts={contacts} onRouteSheetChange={setLiveRs} />
      </div>
      )}

      {/* Viatges */}
      {tab === "viatges" && <TripsPanel concertId={concert.id} base={base} people={kind === "bolo" ? bandPersonInfo.order : undefined} />}

      {/* Riders */}
      {tab === "info" && (
      <section className="cd-fsec" id="cd-material">
        <FoldTitle>Riders</FoldTitle>
        <div className="cd-fbox cd-material-col">
            <RiderPicker
              riders={riders} value={riderIds} onChange={chooseRiders} mailTo={contact.email}
              subject={`${chosenRiders.length > 1 ? "Riders" : "Rider"} de ${concert.bandName}${concert.city ? " · " + concert.city : ""} · ${formatDateFull(concert.date)}`}
              message={`Hola! Us passem ${chosenRiders.length > 1 ? "els riders" : "el rider"} de ${concert.bandName} pel ${formatDateFull(concert.date)}${concert.city ? " a " + concert.city : ""}.`}
            />
            {riderError && <div className="fin-neg" style={{ fontSize: 13 }}>{riderError}</div>}

            {chosenRiders.length > 0 && (
                <div className="approval-block">
                  {currentApprovals.map((a) => (
                    <div key={a.id} className="approval-row">
                      <div className="approval-row-main">
                        <span className={"cd-link-status " + (a.status === "aprovat" ? "activa" : a.status === "contrarider" ? "counter" : "pending")}>
                          {a.status === "aprovat" ? "aprovat ✓" : a.status === "contrarider" ? "contrarider rebut" : "pendent d'aprovar"}
                        </span>
                        <span className="t-dim" style={{ fontSize: 12 }}>
                          {chosenRiders.length > 1 && `${chosenRiders.find((r) => r.id === a.riderId)?.name} · `}
                          {a.recipientName || a.recipientEmail || "Sense destinatari"}
                          {a.emailSentAt ? " · correu enviat" : ""}
                        </span>
                        {a.status === "contrarider" && a.counterNote && (
                          <span className="t-dim" style={{ fontSize: 12, fontStyle: "italic" }}>&ldquo;{a.counterNote}&rdquo;</span>
                        )}
                      </div>
                      <div className="approval-row-actions">
                        {a.status !== "aprovat" && (
                          <>
                            <button type="button" className="btn-outline" onClick={async () => { await navigator.clipboard.writeText(approvalUrl(a.id)); setApEmailStatus((p) => ({ ...p, [a.id]: "enllaç copiat ✓" })); }}>Copia</button>
                            <button type="button" className="btn-outline cd-wa-btn" onClick={() => waApproval(a)}>WhatsApp</button>
                            {a.recipientEmail && (
                              <button
                                type="button" className="btn-outline" disabled={!emailReady}
                                title={emailReady ? `Envia a ${a.recipientEmail}` : "Configura RESEND_API_KEY per enviar correus"}
                                onClick={async () => {
                                  setApEmailStatus((p) => ({ ...p, [a.id]: "enviant…" }));
                                  const res = await sendApprovalEmailAction(a.id);
                                  setApEmailStatus((p) => ({ ...p, [a.id]: res.ok ? "enviat ✓" : res.error || "error" }));
                                  router.refresh();
                                }}
                              >{apEmailStatus[a.id] || "Correu"}</button>
                            )}
                          </>
                        )}
                        {a.status === "contrarider" && a.hasCounter && (
                          <>
                            <button type="button" className="btn-outline" onClick={() => window.open(`/a/${a.id}`, "_blank")}>Veu els canvis</button>
                            <button type="button" className="btn-save" onClick={async () => { await acceptCounterRiderAction(a.id); router.refresh(); }}>Accepta el contrarider</button>
                          </>
                        )}
                        <button type="button" className="row-delete-btn" title="Retira aquesta sol·licitud" onClick={async () => { await deleteRiderApprovalAction(a.id); router.refresh(); }}>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                        </button>
                      </div>
                    </div>
                  ))}

                  {apFormOpen ? (
                    <div className="approval-form">
                      {pendingRiders.length > 1 && (
                        <Dropdown className="field-input compact-field" title="Quin rider" value={apRiderId} onChange={(e) => setApRider(e.target.value)}>
                          {pendingRiders.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                        </Dropdown>
                      )}
                      <input className="field-input compact-field" placeholder="Nom (tècnic de la sala…)" value={apName} onChange={(e) => setApName(e.target.value)} />
                      <input className="field-input compact-field" type="email" placeholder="Correu (opcional)" value={apEmail} onChange={(e) => setApEmail(e.target.value)} />
                      <button type="button" className="btn-outline" onClick={() => setApFormOpen(false)}>Cancel·la</button>
                      <button type="button" className="btn-save" disabled={apBusy} onClick={handleSendApproval}>{apBusy ? "Creant…" : "Crea l'enllaç"}</button>
                    </div>
                  ) : pendingRiders.length > 0 && (
                    <SpecularButton size="md" radius={12} tint="#8b7bff" tintOpacity={0.3} baseColor="#8b7bff" lineColor="#ffffff" onClick={() => setApFormOpen(true)}>
                      Envia per aprovar
                    </SpecularButton>
                  )}
                </div>
            )}
        </div>
      </section>
      )}

      {/* Facturació: cada bloc és un desplegable amb el resum a la capçalera */}
      {tab === "facturacio" && (
      <div className="cd-tabbody" id="cd-facturacio">
        <div className="cd-fbox cd-money-strip">
          <div><span>Caixet</span><strong>{formatCurrency(amountNum)}</strong></div>
          <div><span>Despeses</span><strong>{formatCurrency(totalExpenses)}</strong></div>
          <div><span>A repartir</span><strong className="fin-pos">{formatCurrency(splitTotal)}</strong></div>
        </div>

        {/* De costat a l'escriptori: les despeses a l'esquerra i el repartiment a la dreta. */}
        <div className="cd-money-cols">
        {/* Despeses: es resten del caixet abans de calcular el repartiment */}
        <section className="cd-fsec">
          <div className="cd-fsec-head">
            <FoldTitle>Despeses</FoldTitle>
            <span className="cd-fsec-count">{expenseSaving ? "Desant…" : visibleExpenseList.length ? `${visibleExpenseList.length} · ${formatCurrency(totalExpenses)}` : "Cap despesa"}</span>
          </div>
          {visibleExpenseList.length > 0 && (
            <div className="cd-fbox cd-exp-list">
              {visibleExpenseList.map((t) => {
                const payer = expensePayer(t, agencyAssumesExpenses);
                return (
                  <div key={t.id} className="cd-exp-row">
                    <div className="cd-exp-main">
                      <span className="cd-exp-name">{t.category}{t.notes ? " — " + t.notes : ""}</span>
                      <span className="cd-exp-payer">
                        <span className="t-dim">Paga:</span>
                        <Dropdown className="field-input" value={payer} title="Qui es fa càrrec d'aquesta despesa" onChange={(e) => changeExpensePayer(t.id, e.target.value as ExpensePayer)}>
                          {EXPENSE_PAYER_KEYS.map((k) => <option key={k} value={k}>{EXPENSE_PAYER_LABELS[k]}</option>)}
                        </Dropdown>
                        {payer === "altre" && t.payerThirdParty && <span className="t-dim">{t.payerThirdParty}</span>}
                      </span>
                    </div>
                    <label className={"cd-split-num" + (payer === "altre" ? " t-dim" : "")}>
                      <NumberField className="field-input cd-payout-input" title="Canvia l'import" aria-label={`Import de ${t.category}`}
                        value={t.amount} onFocus={(e) => e.target.select()} onCommit={(v) => commitExpenseAmount(t, v)} />
                      <span>€</span>
                    </label>
                    <button type="button" className="rs-param-btn danger" title="Elimina la despesa" aria-label={`Elimina la despesa ${t.category}`} onClick={() => removeExpense(t.id)}>✕</button>
                  </div>
                );
              })}
              {expenseSplit.altre > 0 && (
                <div className="cd-exp-row t-dim">+ {formatCurrency(expenseSplit.altre)} a càrrec de tercers, que no compten al repartiment</div>
              )}
            </div>
          )}
          <div className="cd-fbox cd-exp-form">
            <label className="cd-f" data-help="despesa-concepte"><span className="cd-flabel">Concepte</span>
              <input type="text" className="field-input" list="cd-expense-kinds" placeholder="Gasolina, dietes…" value={expenseForm.title} onChange={(e) => setExpenseForm({ ...expenseForm, title: e.target.value })} />
              <datalist id="cd-expense-kinds">{["Peatges", "Gasolina", "Dietes", "Lloguer", "Hotel"].map((k) => <option key={k} value={k} />)}</datalist>
            </label>
            <label className="cd-f" data-help="despesa-import"><span className="cd-flabel">Import (€)</span>
              <NumberField className="field-input cd-payout-input" placeholder="0" value={expenseForm.amount} onChange={(_, amount) => setExpenseForm({ ...expenseForm, amount })} />
            </label>
            <div className="cd-f cd-exp-who" data-help="despesa-qui"><span className="cd-flabel">Qui ho paga</span>
              <div className="cd-seg" role="group" aria-label="Qui ho paga">
                {([["agencia", "Agència"], ["grup", "Grup"], ["ambdos", "Tots dos"], ["altre", "Tercers"]] as [ExpensePayer, string][]).map(([k, label]) => (
                  <button key={k} type="button" className={"cd-seg-btn" + (expenseForm.payer === k ? " on" : "")} aria-pressed={expenseForm.payer === k} onClick={() => setExpenseForm({ ...expenseForm, payer: k })}>{label}</button>
                ))}
              </div>
            </div>
            <button type="button" className="btn-save cd-exp-add" disabled={expenseSaving || !expenseForm.title.trim() || !(parseInt(expenseForm.amount, 10) || 0)} onClick={addExpense} data-help="despesa-afegeix">Afegeix la despesa</button>
            {expenseForm.payer === "altre" && (
              <label className="cd-f cd-exp-third"><span className="cd-flabel">Qui és (opcional)</span>
                <input type="text" className="field-input" placeholder="Promotor, sala…" value={expenseForm.thirdPartyName} onChange={(e) => setExpenseForm({ ...expenseForm, thirdPartyName: e.target.value })} />
              </label>
            )}
            <div className="cd-exp-hint">{{
              agencia: "Es descompta de la comissió de l'agència.",
              grup: "Es descompta del que es reparteixen músics i crew.",
              ambdos: "Es descompta del caixet abans de repartir res.",
              altre: "La paga algú altre i no compta al repartiment.",
            }[expenseForm.payer]}</div>
          </div>
        </section>

        {/* Repartiment: el gràfic és de tot el caixet; la llista, del que en queda,
            amb l'agència com una part més. Els % de la llista són tots sobre la
            mateixa base (el caixet menys les despeses compartides). */}
        <section className="cd-fsec" id="cd-repartiment" data-help="bolo-repartiment">
          <div className="cd-fsec-head">
            <FoldTitle>Repartiment</FoldTitle>
            <span className={"cd-fsec-count" + (bandTotal > bandPool + 0.01 ? " cd-payout-over" : "")}>
              {payoutsSaving ? "Desant…" : `${formatCurrency(round2(agencyAmt + bandTotal))} de ${formatCurrency(splitTotal)}`}
            </span>
          </div>
          <div className="cd-fbox cd-split">
            <div className="cd-split-chart">
              <PayoutDonut total={parts.whole} fee={amountNum}
                segments={[
                  ...neutral.filter((x) => x.color !== LEFT_COLOR),
                  ...bandNames.map((n, i) => ({ color: payoutColor(i), amount: payouts[n] || 0, label: n })),
                  ...neutral.filter((x) => x.color === LEFT_COLOR),
                ]}
              />
              <div className="cd-split-center"><span>Caixet</span><strong>{formatCurrency(amountNum)}</strong></div>
            </div>
            {parts.over > 0 && <p className="cd-split-over" role="alert">La suma passa del caixet: hi ha {formatCurrency(parts.over)} de més.</p>}
            <div className="cd-split-list">
              {/* Sense percentatge: el seu seria sobre tot el caixet, i els altres no. */}
              {parts.expenses > 0 && splitRow("Despeses", {
                color: EXPENSES_COLOR, amount: -parts.expenses, picture: splitIcon("receipt"),
                detail: expenseSplit.grup <= 0 ? "Compartides" : expenseSplit.ambdos <= 0 ? "Del grup" : "Compartides i del grup",
              })}
              {splitRow(AGENCY_PAYOUT_NAME, {
                color: AGENCY_COLOR, amount: agencyAmt, pct: agencyPct, picture: splitIcon("building"),
                detail: expenseSplit.agencia > 0 ? <>Comissió · <span className="cd-split-net">nets {formatCurrency(agencyNet)}</span></> : "Comissió",
                onAmount: editAgencyAmount, onPct: editAgencyPct,
              })}
              {([["Músics", bandNames.filter((n) => !crewNames.has(n))], ["Crew", bandNames.filter((n) => crewNames.has(n))]] as [string, string[]][]).map(([title, names]) => names.length > 0 && (
                <div key={title} className="cd-split-group">
                  <div className="cd-split-group-head"><span>{title}</span><span>{formatCurrency(round2(names.reduce((t, n) => t + (payouts[n] || 0), 0)))}</span></div>
                  {names.map((n) => splitRow(n, {
                    color: payoutColor(bandNames.indexOf(n)), detail: (bandPersonInfo.roleLabelsByName[n] || []).join(" · "),
                    amount: payouts[n], pct: splitPct(payouts[n] || 0), tick: !!linkedByName[n],
                    picture: <img className="member-photo" src={photosByName[normalize(n)] ? `/api/file/${photosByName[normalize(n)]}` : personPhotoDataUri(n)} alt="" />,
                    onAmount: (v) => editPayout(n, v), onPct: (v) => editPayout(n, (v / 100) * sharedNet), onDone: () => persistPayouts(payouts),
                  }))}
                </div>
              ))}
              {parts.left > 0 && (
                <div className="cd-split-group">
                  {splitRow("Per repartir", { color: LEFT_COLOR, amount: parts.left, pct: splitPct(parts.left), picture: splitIcon("users") })}
                </div>
              )}
              {bandNames.length === 0 && <div className="t-dim">Encara no hi ha ningú per repartir: marca qui hi va a Convocatòria.</div>}
            </div>
            <div className="cd-split-tools">
              <button type="button" className="btn-outline cd-split-btn" disabled={!bandNames.length || !bandPool} onClick={equalSplit} data-help="repartiment-iguals">A parts iguals</button>
            </div>
          </div>
        </section>
        </div>

        {clientHistory.length > 0 && (
          <section className="cd-fsec">
            <FoldTitle>Historial del client</FoldTitle>
            <div className="cd-fbox">
              {clientHistory.map((h, i) => {
                const label = h.status === "cancel·lat" ? "cancel·lat" : h.paid ? "pagat" : "pendent de pagar";
                const colorStatus = h.status === "cancel·lat" ? "vençuda" : h.paid ? "pagada" : "pendent";
                return (
                  <div key={i} className="cd-history-row">
                    <span className="t-dim">{formatDate(h.date)}</span>
                    <span>{h.city}</span>
                    <span className="badge" style={{ background: statusColors(colorStatus).bg, color: statusColors(colorStatus).color }}>{label}</span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Contracte d'actuació: amb les dades del concert, per enviar al client */}
        <FoldPanel variant="section" help="bolo-contracte" title="Contracte" summary={<><span className="beta-badge">Beta</span>{!billing.caps.contracts ? "Pla Grup" : concert.contract ? (concert.contractToken ? "Generat · amb enllaç" : "Redactat") : "Properament"}</>} defaultOpen={false}>
          <div className="beta-note">
            <span aria-hidden="true"><Icon name="barrier" /></span>
            <div>
              <strong>En fase beta — properament.</strong> El contracte d&apos;actuació encara l&apos;estem acabant: ja es pot redactar, previsualitzar i
              compartir, però revisa&apos;l bé abans d&apos;enviar-lo a un client.
            </div>
          </div>
          {billing.caps.contracts ? (
            <>
              <div className="cd-fact-grid" style={{ marginBottom: 14 }}>
                <div className="cd-field">
                  <label className="form-label">Raó social del client</label>
                  <input className="field-input form-field" value={clientForm.nom}
                    onChange={(e) => setClientForm((p) => ({ ...p, nom: e.target.value }))}
                    onBlur={async () => { await upsertClientDetailsAction(clientKey, "nom", clientForm.nom, concert.id); router.refresh(); }} />
                </div>
                <div className="cd-field">
                  <label className="form-label">CIF</label>
                  <input className="field-input form-field" value={clientForm.cif}
                    onChange={(e) => setClientForm((p) => ({ ...p, cif: e.target.value }))}
                    onBlur={async () => { await upsertClientDetailsAction(clientKey, "cif", clientForm.cif, concert.id); router.refresh(); }} />
                </div>
                <div className="cd-field">
                  <label className="form-label">Adreça</label>
                  <input className="field-input form-field" value={clientForm.address}
                    onChange={(e) => setClientForm((p) => ({ ...p, address: e.target.value }))}
                    onBlur={async () => { await upsertClientDetailsAction(clientKey, "address", clientForm.address, concert.id); router.refresh(); }} />
                </div>
              </div>
              <ContractPanel concert={liveConcert} companyInfo={companyInfo} client={{ name: clientKey, nom: clientForm.nom, cif: clientForm.cif, address: clientForm.address }} emailReady={emailReady} />
            </>
          ) : (
            <PlanLock billing={billing} feature="contracts" canUpgrade={canUpgrade} title="Contracte d'actuació amb les dades del bolo" description="Clàusules ja redactades, PDF i enllaç per enviar al client. Inclòs al pla Grup." />
          )}
        </FoldPanel>
      </div>
      )}

      {/* El formulari del promotor: a Informació i també al final del Full de
          ruta — només per als bolos (els altres tipus no es comparteixen amb
          ningú extern). */}
      {kind === "bolo" && (tab === "info" || tab === "ruta") && (
        <PromoterForm
          concert={concert} links={shareLinks.filter((l) => shareLinkStatus(l) === "activa")} contact={contact} savedContact={contactSaved || concert.contact || contact}
          onSaveGig={async () => { await savePending(); router.refresh(); }} emailReady={emailReady} tracking={trackingForSections}
          limit={activeLinks.reached && (
            <div className="sh-none">
              <span className="t-dim">Has arribat als {activeLinks.cap} enllaços actius del pla gratuït.</span>
              <PlanLock billing={billing} required="grup" compact canUpgrade={canUpgrade} title={`Has arribat als ${activeLinks.cap} enllaços actius del pla gratuït`} />
            </div>
          )}
        />
      )}

      {/* Eliminar l'esdeveniment sencer: només a Informació i sempre amb el nom
          escrit. A les altres pestanyes quedava just a sota dels viatges i es
          podia confondre amb eliminar-ne un. */}
      {tab === "info" && (
        <DeleteButton className="cd-delete-event" onClick={() => setDeleteOpen(true)} help="bolo-eliminar">Eliminar {bareEvent(kind)}</DeleteButton>
      )}
      {deleteOpen && (
        <ConfirmDialog
          title={`Eliminar ${theEvent(kind)}`}
          message={deleteEventText(kind)}
          confirmLabel={`Eliminar ${theEvent(kind)}`} busy={deleting}
          onCancel={() => setDeleteOpen(false)}
          onConfirm={async () => {
            setDeleting(true);
            await deleteConcertAction(concert.id);
            // "replace" (no "push" + "refresh"): un cop eliminat, el
            // concert ja no existeix — refrescar la ruta vella (p. ex. dins
            // la finestra emergent) hi donava un 404 abans de completar-se
            // la navegació cap a la llista.
            router.replace(`${base}/concerts`);
          }}
        />
      )}
      {rsPreviewOpen && (
        <RouteSheetPreview concert={concert} onClose={() => setRsPreviewOpen(false)} onEdit={() => setRsPreviewOpen(false)} />
      )}
    </div>
  );
}
