"use client";

import EventHead from "@/components/EventHead";
import FoldTitle, { OnlyOpen } from "@/components/FoldTitle";
import Icon, { type IconName } from "@/components/Icon";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import SaveChangesDialog from "@/components/SaveChangesDialog";
import { riderWords } from "@/lib/rider-send";
import { useLeaveQuestion } from "@/lib/leave-question";
import { useRouter } from "next/navigation";
import Dropdown from "@/components/Dropdown";
import { formPlace, formTabs, isFormPart, type FormPart, type FormTab } from "@/lib/event-preview";
import { forgetLeft, leftFrom, noteEdit, noteFormTab } from "@/lib/event-return";
import { showPart } from "@/lib/show-part";
import { ALL_PERMS } from "@/lib/perms";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { commitDraft, isDraft } from "@/lib/draft-field";
import { saveTouched } from "@/lib/save-touched";
import type { Band, Concert, CompanyInfo, ClientDetails, Contact, Formation, MemberPerms } from "@/lib/types";
import { formatCurrency, formatDate, formatDateFull, capitalize, statusColors, pad2, unavailText } from "@/lib/format";
import { bandColor, personPhotoDataUri, instrumentsFor, splitInstruments } from "@/lib/tags";
import { instrumentIconKey } from "@/lib/instruments";
import { InstrumentIcon } from "@/components/InstrumentPicker";
import FormationEditor from "@/components/FormationEditor";
import { formationsFor } from "@/lib/formations";
import { saveFormationAction } from "@/app/(app)/grup/formation-actions";
import FormationCallup from "@/components/FormationCallup";
import FormationSelect from "@/components/FormationSelect";
import { InfoButton, type InfoRow } from "@/components/ShareBits";
import { dayPending, normalizeRouteSheet, rsCompletionPercent, rsSectionChecks, venuePointOf, type RouteSheet, type RouteSheetDefaults, type VenuePoint } from "@/lib/route-sheet";
import { normalize } from "@/lib/text";
import type { LinkedMember, BackupRequest } from "@/lib/group-data";
import type { Rider, RiderApproval } from "@/lib/material-types";
import type { ShareLink } from "@/lib/share-data";
import { setConcertRidersAction, acceptCounterRiderAction, deleteRiderApprovalAction } from "@/app/(app)/grup/material-actions";
import { sendApprovalEmailAction } from "@/app/a/actions";
import RiderPicker from "@/components/RiderPicker";
import { shareLinkStatus } from "@/lib/share-data";
import { saveConcertAction, saveRouteSheetAction, setPersonRolesAction, setVenuePointAction, savePayoutsAction, setConcertKindAction, setAgencyPctAction, repeatConcertAction, deleteConcertAction, searchVenuesAction, addressFromMapsLinkAction, searchVenuesGoogleAction, getPlaceDetailsAction } from "@/app/(app)/concerts/actions";
import { upsertClientDetailsAction } from "@/app/(app)/base-de-dades/actions";
import { SHARE_SECTION_LABELS } from "@/lib/share-sections";
import { CheckedAddressField, MapsCheckButton, TickCrossButtons, type RsSection } from "@/components/RouteSheetFields";
import ConvocatoriaShare from "@/components/ConvocatoriaShare";
import { publishBackupRequestAction, setBackupRequestStatusAction } from "@/app/(app)/grup/actions";
import { calledPeople, callupCount, excludedAfterFormation, excludedNames, leftOut, markedOf, playsAt } from "@/lib/callup";
import { shareOut } from "@/lib/payouts";
import { AGENCY_COLOR, EXPENSES_COLOR, LEFT_COLOR, payoutColor, feeParts, feePercent } from "@/lib/fee-chart";
import { numberOf, numberText } from "@/lib/number-text";
import { EXPENSE_PAYER_HINTS, EXPENSE_PAYER_LABELS, type Transaction, type ExpensePayer } from "@/lib/finance";
import { saveTransactionAction, setTransactionAmountAction, deleteTransactionAction, setTransactionPayerAction } from "@/app/(app)/estadistiques/finance-actions";
import RouteSheetEditor from "@/components/RouteSheetEditor";
import FoldPanel from "@/components/FoldPanel";
import { SoonRow } from "@/components/Soon";
import { SOON } from "@/lib/soon";
import FillProgress from "@/components/FillProgress";
import PromoterForm from "@/components/PromoterForm";
import ContractPanel from "@/components/ContractPanel";
import PlanLock from "@/components/PlanLock";
import type { BillingInfo } from "@/lib/plans";
import InlineDatePicker from "@/components/InlineDatePicker";
import { linkToVenue, resolvePlaceToVenueFields, type VenuePick } from "@/components/VenueSearchField";
import type { LinkPlace } from "@/lib/maps-link";
import { KIND_META } from "@/components/CalendariView";
import { bareEvent, deleteEventText, theEvent } from "@/lib/event-kind";
import TimePeriodBubble from "@/components/TimePeriodBubble";
import { CardFolds } from "@/components/FoldCard";
import ContactField, { useContactForm } from "@/components/ContactField";
import VerifiedTick from "@/components/VerifiedTick";
import ConfirmDialog from "@/components/ConfirmDialog";
import BackLink from "@/components/BackLink";
import DeleteButton from "@/components/DeleteButton";
import NumberField from "@/components/NumberField";
import FeeField from "@/components/FeeField";
import { compactNames } from "@/lib/names";
import { InstrumentLine, PersonSheet, type PersonInstrument } from "@/components/CallupRow";
import SubstituteBox from "@/components/SubstituteBox";

const STATUS_CYCLE = ["pendent", "reservat", "confirmat", "cancel·lat"];
const EVENT_KINDS = ["bolo", "assaig", "reunio", "premsa", "altre"] as const;

// Percentatge de la pestanya Informació: només compten els camps
// d'Informació general i de Contacte (els Documents van a part).
// "amountFilled" ve a part perquè "0 € (de veres)" i "encara buit" tots dos
// es guarden com el mateix 0 numèric — només l'estat local de l'input (un
// text, no un número) sap distingir-los mentre s'edita. "noMoney": qui no veu
// l'import no l'ha de tenir com a pendent.
export function infoCompletion(c: Concert, opts?: { amountFilled?: boolean; noMoney?: boolean }): { percent: number; missing: string[]; filled: string[] } {
  const bolo = !c.kind || c.kind === "bolo";
  const ct = c.contact || { name: "", phone: "", email: "", company: "" };
  const checks: [string, boolean][] = [
    // Informació general
    ["Títol", !!(c.festaEntitat || "").trim()],
    ["Data", !!c.date],
    ["Hora aproximada", !!c.time],
    ["Recinte", !!c.venue.trim() && c.venue !== "Sala per determinar"],
    // Només els bolos tenen aquests camps.
    ...(bolo ? [
      ...(opts?.noMoney ? [] : [["Import", opts?.amountFilled ?? c.amount > 0]]),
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



// Què hi és i què falta d'UNA secció del full de ruta (la barra de dalt).
function rsSectionTracking(c: Concert, section: RsSection): { filled: string[]; missing: string[] } {
  // El mateix criteri que el comptador de cada secció de l'editor.
  const checks = rsSectionChecks(c.routeSheet as RouteSheet | null, section, c);
  return { filled: checks.filter((x) => x.done).map((x) => x.label), missing: checks.filter((x) => !x.done).map((x) => x.label) };
}

const ALL_RS_SECTIONS: RsSection[] = ["lloc", "contacts", "schedule", "hospitalitat", "tecnic"];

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
const helpOf: Record<string, string> = { info: "bolo-tab-info", ruta: "bolo-tab-ruta", assistencia: "bolo-tab-convocatoria", facturacio: "bolo-tab-balanc" };
// Repartiment de fàbrica (quan el bolo no en té cap de desat): l'agència s'emporta sempre un 20% fix i la resta
// es reparteix a parts iguals entre tothom més.
const AGENCY_DEFAULT_PCT = 20;
// Gràfic del repartiment: l'anell sencer és el caixet. Hi ha un tros per persona
// i, en tons neutres, les despeses, la comissió de l'agència i el que quedi per
// repartir. En passar-hi per sobre en diu el nom, l'import i el percentatge.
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

const FORMATION_HELP: InfoRow[] = [
  { icon: "users", title: "Què és", text: "Les places que necessita un bolo: per exemple, veu, guitarra, baix i bateria." },
  { icon: "check", title: "Per a què serveix", text: "La tries aquí i assignes qui ocupa cada plaça. Qui ja no hi cap queda fora de la convocatòria." },
  { icon: "refresh", title: "Es fa un sol cop", text: "Es guarda al grup i la pots fer servir a tots els bolos." },
];

const NO_FORMATIONS: Formation[] = [];
// El que es desa a part de la resta de la fitxa.
type Extra = "tipus" | "ruta" | "punt" | "riders" | "despeses" | "comissio" | "repartiment";
const CALLUP_KEYS = ["att", "subs", "noSubs", "excl", "subConfirmed", "fId", "fAssign"] as const;

export default function ConcertDetailView({
  concert, band, bands, companyInfo, clientDetails, contacts = [], linkedMembers, unavailByMember = {}, shareLinks, backupRequests, riders, formations: savedFormations = NO_FORMATIONS, riderApprovals, clashes, clientHistory, concertExpenses: expenseList, emailReady, photosByName = {}, today, managerName,
  billing, activeLinks, canUpgrade = true, base = "", perms = ALL_PERMS,
}: {
  concert: Concert;
  band: Band | null;
  bands: Band[];
  companyInfo?: CompanyInfo;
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
  billing?: BillingInfo;
  activeLinks?: { count: number; cap: number | null; reached: boolean };
  canUpgrade?: boolean;
  // "" (gestor) o "/artista" (músic admin del grup) — rutes de tornada i
  // enllaços a "dia de bolo".
  base?: string;
  // El que hi pot fer. Qui edita esdeveniments sense ser admin del grup no hi té
  // els diners, el contracte, l'enllaç del promotor ni el de la convocatòria: ni
  // hi surten ni n'arriben les dades (vegeu ArtistConcertDetailContent).
  perms?: MemberPerms;
}) {
  const router = useRouter(), { admin } = perms, tabs = formTabs(admin);
  const [cf, setCf] = useState({
    date: concert.date, time: concert.time, exactTime: concert.exactTime || "", venue: concert.venue, city: concert.city,
    address: concert.address || "",
    festaEntitat: concert.festaEntitat || "", amount: concert.amount > 0 ? String(concert.amount) : "", status: concert.status as string,
    canAnnounce: concert.canAnnounce || "", announceAfter: concert.announceAfter || "",
    ticketType: concert.ticketType || "",
  });
  const [noDay, setNoDay] = useState(dayPending(concert)); // creat sense triar el dia: el que porta no compta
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
  // La formació que s'acaba de crear o d'editar des d'aquí, fins que arriba del servidor.
  const [justSaved, setJustSaved] = useState<Formation | null>(null);
  useEffect(() => { setJustSaved((f) => (f && !savedFormations.some((x) => x.id === f.id) ? f : null)); }, [savedFormations]);
  const formations = formationsFor(!justSaved ? savedFormations : savedFormations.some((f) => f.id === justSaved.id) ? savedFormations.map((f) => (f.id === justSaved.id ? justSaved : f)) : [...savedFormations, justSaved], concert.id);
  const [formationId, setFormationId] = useState<string | null>(concert.formationId || null);
  const [formationAssignments, setFormationAssignments] = useState<Record<string, string>>({ ...(concert.formationAssignments || {}) });
  // Què hi fa cadascú: funcions de la crew i, sense formació, instruments.
  const [personRoles, setPersonRoles] = useState<Record<string, string[]>>({ ...(concert.personRoles || {}) });
  const rolesSaved = useRef(personRoles), canMark = concert.personRoles !== undefined;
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
  const [tab, setTab] = useState<FormTab>("info"), openedAt = useRef<FormTab>("info");
  // «…/editar#ruta» l'obre per aquella pestanya; «…/editar#ruta/horaris», a més, amb
  // només aquell apartat desplegat (el llapis de cada bloc, a la pantalla de l'esdeveniment).
  const [only, setOnly] = useState<Set<string> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useIsomorphicLayoutEffect(() => {
    // Els trajectes ja no són al formulari: s'editen a Ubicacions, a la pantalla de l'esdeveniment.
    if (window.location.hash === "#viatges") { router.replace(`${base}/concerts/${concert.id}#ubicacions`); return; }
    const at = formPlace(window.location.hash), asked = tabs.find(([k]) => k === at.tab);
    if (asked) { setTab(asked[0]); openedAt.current = asked[0]; }
    if (at.part && asked) setOnly(new Set([at.part]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // I s'hi va: queda al mig de la pantalla, ressaltat un moment.
  useEffect(() => {
    const root = rootRef.current;
    if (!only || !root) return;
    const at = CSS.escape(window.location.hash.slice(1));
    return showPart(() => {
      const own = root.querySelectorAll(`[data-part~="${at}"]`);
      return own.length ? [...own] : [root.querySelector('.cd-fold-btn[aria-expanded="true"]')?.closest(".cd-fsec")];
    });
  }, [only]);
  // On és la persona i què hi ha tocat l'última vegada: en sortir, la pantalla de l'esdeveniment
  // s'hi obre (lib/event-return.ts). El que es canvia sol (una hora que arrossega l'altra, el
  // repartiment en canviar la convocatòria) compta com el que la persona estava tocant.
  const area = useRef<{ part: FormPart; place: string } | null>(null);
  const lookAt = (e: { target: EventTarget }) => {
    const el = e.target instanceof Element && rootRef.current?.contains(e.target) ? e.target.closest<HTMLElement>("[data-part]") : null, part = el?.dataset.part?.split(" ")[0];
    if (el && isFormPart(part)) area.current = { part, place: (e.target as Element).closest<HTMLElement>("[data-place]")?.dataset.place || "" };
  };
  const edited = useCallback(() => { if (area.current) noteEdit(concert.id, area.current.part, area.current.place); }, [concert.id]);
  // Si des d'aquí se'n va a una altra banda, no s'ha de recordar per sempre on es tornava.
  useEffect(() => { const was = leftFrom(concert.id); return () => { window.setTimeout(() => forgetLeft(was), 6000); }; }, [concert.id]);
  const goTab = (k: FormTab) => { setTab(k); noteFormTab(concert.id, k === openedAt.current ? undefined : k); };
  // Res no es desa sol: cada canvi només queda apuntat, aquí (informació,
  // convocatòria, suplents) o a «touched» (la resta), fins que en sortir es diu que
  // sí a «Vols desar els canvis?» — vegeu schedulePersist, touch i savePending.
  const pendingSaveRef = useRef<{
    next: typeof cf; att: typeof attendance; subs: typeof substitutes; noSubs: typeof noSubstitute;
    excl: typeof convocatoriaExcluded; cont: typeof contact; subConfirmed: typeof substituteConfirmed;
    fId: typeof formationId; fAssign: typeof formationAssignments; does: typeof personRoles;
  } | null>(null);
  // La convocatòria que hi ha desada, per saber si se n'ha tocat res.
  const callupSaved = useRef<Pick<NonNullable<typeof pendingSaveRef.current>, (typeof CALLUP_KEYS)[number]>>({
    att: attendance, subs: substitutes, noSubs: noSubstitute, excl: convocatoriaExcluded, subConfirmed: substituteConfirmed, fId: formationId, fAssign: formationAssignments,
  });
  const [changed, setDirty] = useState(false);
  const touched = useRef(new Set<Extra>());
  const ownSheet = useRef(false); // el full de ruta s'ha tocat aquí: mana el d'aquí, encara que ja s'hagi desat
  const touch = useCallback((what: Extra) => { touched.current.add(what); if (what === "ruta") ownSheet.current = true; edited(); setDirty(true); setSaved(false); }, [edited]);
  // Hi ha una casella oberta amb un número que encara no compta (vegeu lib/draft-field).
  const [drafting, setDrafting] = useState(false);
  const [saved, setSaved] = useState(false); // «Desat», un moment
  useEffect(() => { if (!saved) return; const t = window.setTimeout(() => setSaved(false), 2200); return () => window.clearTimeout(t); }, [saved]);
  const [expenseForm, setExpenseForm] = useState<{ title: string; amount: string; payer: ExpensePayer; thirdPartyName: string }>({ title: "", amount: "", payer: "ambdos", thirdPartyName: "" });
  // Una despesa escrita del tot i sense afegir també és un canvi.
  const expenseReady = !!expenseForm.title.trim() && numberOf(expenseForm.amount) > 0;
  const dirty = changed || expenseReady || drafting, dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const [confirmBackOpen, setConfirmBackOpen] = useState(false);
  const [saveError, setSaveError] = useState("");
  const askToSave = () => { setSaveError(""); setConfirmBackOpen(true); };
  const leave = useLeaveQuestion(dirty, askToSave, `${base}/concerts/${concert.id}`);
  const handleBack = () => (dirty ? askToSave() : leave());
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
  // Els canvis a les despeses, fins que es desen: les noves, les eliminades, i els
  // imports i qui paga de les que ja hi eren. Un cop desats, s'esborren sols quan
  // la llista del servidor ja els porta.
  const [expenseAdds, setExpenseAdds] = useState<Transaction[]>([]);
  const addsNow = useRef(expenseAdds);
  addsNow.current = expenseAdds;
  const storedAdds = useRef(new Map<string, Transaction>()); // les noves ja desades, tal com es van desar
  const [deletedExpenseIds, setDeletedExpenseIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    setDeletedExpenseIds((prev) => {
      const stillThere = new Set(expenseList.map((t) => t.id));
      const next = new Set([...prev].filter((id) => stillThere.has(id) || storedAdds.current.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [expenseList]);
  const [expenseEdits, setExpenseEdits] = useState<Record<string, { amount?: number; paidBy?: ExpensePayer }>>({});
  useEffect(() => {
    setExpenseEdits((prev) => {
      const left = Object.entries(prev).filter(([id, e]) => expenseList.some((t) => t.id === id && ((e.amount !== undefined && e.amount !== t.amount) || (e.paidBy && e.paidBy !== t.paidBy))));
      return left.length === Object.keys(prev).length ? prev : Object.fromEntries(left);
    });
  }, [expenseList]);
  // Una de nova que ja ve del servidor és com les altres; si aquí s'ha tornat a canviar, el canvi es conserva.
  useEffect(() => {
    const here = expenseAdds.filter((a) => storedAdds.current.has(a.id) && expenseList.some((t) => t.id === a.id));
    if (!here.length) return;
    const changed = here.filter((a) => a !== storedAdds.current.get(a.id));
    if (changed.length) setExpenseEdits((prev) => ({ ...prev, ...Object.fromEntries(changed.map((a) => [a.id, { amount: a.amount, paidBy: a.paidBy as ExpensePayer }])) }));
    here.forEach((a) => storedAdds.current.delete(a.id));
    setExpenseAdds((prev) => prev.filter((a) => !here.some((h) => h.id === a.id)));
  }, [expenseList, expenseAdds]);
  const visibleExpenseList = [...expenseList, ...expenseAdds.filter((a) => !expenseList.some((t) => t.id === a.id))]
    .filter((t) => !deletedExpenseIds.has(t.id)).map((t) => (expenseEdits[t.id] ? { ...t, ...expenseEdits[t.id] } : t));
  const expenseSplit = splitExpenses(visibleExpenseList, agencyAssumesExpenses);
  // Cost real del bolo: tot menys el que paga algú altre.
  const totalExpenses = round2(expenseSplit.agencia + expenseSplit.grup + expenseSplit.ambdos);
  const newExpense = (): Transaction => ({
    id: `tx${Date.now()}-${Math.random().toString(36).slice(2, 10).padEnd(8, "0")}`, kind: "despesa", category: expenseForm.title.trim(), amount: numberOf(expenseForm.amount), date: concert.date,
    concertId: concert.id, member: "", fund: "", notes: "", receiptFileId: null, paidBy: expenseForm.payer,
    payerThirdParty: expenseForm.payer === "altre" ? expenseForm.thirdPartyName.trim() : "",
  });
  function addExpense() {
    if (!expenseReady) return;
    setExpenseAdds((prev) => [...prev, newExpense()]);
    setExpenseForm({ title: "", amount: "", payer: expenseForm.payer, thirdPartyName: "" });
    touch("despeses");
  }
  function removeExpense(id: string) {
    setExpenseAdds((prev) => prev.filter((a) => a.id !== id));
    if (storedAdds.current.has(id) || !expenseAdds.some((a) => a.id === id)) setDeletedExpenseIds((prev) => new Set(prev).add(id));
    touch("despeses");
  }
  function editExpense(id: string, patch: { amount?: number; paidBy?: ExpensePayer }) {
    if (expenseAdds.some((a) => a.id === id)) setExpenseAdds((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    else setExpenseEdits((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
    touch("despeses");
  }
  // En sortir de la casella (o amb Retorn). Buida o a zero, torna a l'import que hi havia.
  const commitExpenseAmount = (t: Transaction, amount: number) => { if (amount > 0 && amount !== t.amount) editExpense(t.id, { amount }); };
  async function saveExpenses(adds: Transaction[]) {
    for (const t of expenseList) {
      const e = expenseEdits[t.id];
      if (deletedExpenseIds.has(t.id)) { await deleteTransactionAction(t.id); continue; }
      if (e?.amount !== undefined && e.amount !== t.amount) await setTransactionAmountAction(t.id, e.amount);
      if (e?.paidBy && e.paidBy !== t.paidBy) await setTransactionPayerAction(t.id, e.paidBy);
    }
    // Una de nova que ja s'havia desat i encara no ha tornat del servidor.
    for (const id of storedAdds.current.keys()) if (deletedExpenseIds.has(id) && !expenseList.some((t) => t.id === id)) { await deleteTransactionAction(id); storedAdds.current.delete(id); }
    for (const a of adds) {
      const old = storedAdds.current.get(a.id), { id, receiptFileId: _, ...t } = a;
      if (!old) await saveTransactionAction({ ...t, id: null, newId: id });
      else {
        if (old.amount !== a.amount) await setTransactionAmountAction(id, a.amount);
        if (a.paidBy && old.paidBy !== a.paidBy) await setTransactionPayerAction(id, a.paidBy);
      }
      storedAdds.current.set(id, a);
      // L'han treta mentre es desava: toca esborrar-la.
      if (!addsNow.current.some((x) => x.id === id)) { setDeletedExpenseIds((prev) => new Set(prev).add(id)); touch("despeses"); }
    }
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
  const chosenRiders = riderIds.map((id) => riders.find((r) => r.id === id)).filter((r): r is Rider => !!r);

  // ---- Aprovació del rider ----
  const [apEmailStatus, setApEmailStatus] = useState<Record<string, string>>({});
  const currentApprovals = riderApprovals.filter((a) => riderIds.includes(a.riderId));

  function chooseRiders(ids: string[]) {
    setRiderIds(ids);
    touch("riders");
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

  const liveConcert: Concert = { ...concert, ...cf, amount: parseInt(cf.amount, 10) || 0, status: cf.status as Concert["status"], attendance: attendance as Concert["attendance"], substitutes, noSubstitute, convocatoriaExcluded, formationId, formationAssignments, personRoles, contact, canAnnounce: cf.canAnnounce as Concert["canAnnounce"], ticketType: cf.ticketType as Concert["ticketType"], routeSheet: liveRs ?? concert.routeSheet };
  // Amb el tipus triat ara mateix (pot ser que encara no hagi tornat del servidor).
  const info = infoCompletion({ ...liveConcert, kind: kind as Concert["kind"] }, { amountFilled: cf.amount.trim() !== "", noMoney: !admin });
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
  const [formationEdit, setFormationEdit] = useState<{ f: Formation | null } | null>(null); // l'editor: la triada o, si el grup encara no en té cap, una de nova
  const [personOpen, setPersonOpen] = useState<string | null>(null); // el panell d'una persona de la convocatòria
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

  // No desa res: només apunta l'últim estat (informació + assistència
  // + convocatòria + suplents, tot plegat en una sola trucada quan es desi
  // de veres) i marca que hi ha canvis — vegeu savePending.
  function schedulePersist(
    next: typeof cf, att = attendance, subs = substitutes, noSubs = noSubstitute, excl = convocatoriaExcluded, cont = contact, subConfirmed = substituteConfirmed,
    fId = formationId, fAssign = formationAssignments, does = personRoles,
  ) {
    pendingSaveRef.current = { next, att, subs, noSubs, excl, cont, subConfirmed, fId, fAssign, does };
    edited();
    setDirty(true); setSaved(false);
  }

  // Desa tot el que s'ha tocat, i res més. Si alguna cosa falla, el que ja s'ha
  // desat no es torna a enviar quan es torna a provar. Mentrestant es pot continuar
  // escrivint: el que es canviï entremig queda pendent per a la propera vegada.
  async function saveOnce() {
    const p = pendingSaveRef.current, follows = splitFollowsRef.current;
    if (!p && !touched.current.size && !expenseReady) return;
    // Una despesa escrita del tot i sense afegir s'afegeix ara.
    const extra = expenseReady ? newExpense() : null, adds = extra ? [...expenseAdds, extra] : expenseAdds;
    if (extra) { addsNow.current = adds; setExpenseAdds(adds); setExpenseForm({ ...expenseForm, title: "", amount: "", thirdPartyName: "" }); touch("despeses"); }
    splitFollowsRef.current = false;
    setSaving(true); setSaved(false);
    try {
      await saveTouched(touched.current, async (saveIf, todo) => {
      await saveIf("tipus", () => setConcertKindAction(concert.id, kind as (typeof EVENT_KINDS)[number]));
      if (p) {
        await saveConcertAction({
          id: concert.id,
          bandId: concert.bandId,
          bandName: concert.bandName,
          date: p.next.date, dayChosen: !noDay, time: p.next.time, exactTime: p.next.exactTime, venue: p.next.venue, city: p.next.city, address: p.next.address,
          festaEntitat: p.next.festaEntitat, amount: admin ? parseInt(p.next.amount, 10) || 0 : undefined, status: p.next.status, contact: p.cont,
          // La convocatòria només s'envia si s'ha tocat aquí: si no, no trepitja el que la gent hagi respost mentrestant.
          ...(CALLUP_KEYS.some((k) => p[k] !== callupSaved.current[k]) && {
            attendance: p.att, substitutes: p.subs, substituteConfirmed: p.subConfirmed, noSubstitute: p.noSubs, convocatoriaExcluded: { ...p.excl, ...excludedNames(band, p.excl, p.fId ? formations.find((f) => f.id === p.fId)?.slots : null, p.fAssign) },
            formationId: p.fId, formationAssignments: p.fAssign,
          }),
          canAnnounce: p.next.canAnnounce as Concert["canAnnounce"], announceAfter: p.next.announceAfter,
          ticketType: p.next.ticketType as Concert["ticketType"],
          skipDefaults: true,
        });
        callupSaved.current = p;
        if (p.does !== rolesSaved.current) { await setPersonRolesAction(concert.id, p.does); rolesSaved.current = p.does; }
        if (pendingSaveRef.current === p) pendingSaveRef.current = null;
        setContactSaved(p.cont);
      }
      await saveIf("ruta", () => saveRouteSheetAction(concert.id, liveRs));
      await saveIf("punt", async () => { if (venuePoint) await setVenuePointAction(concert.id, venuePoint); });
      await saveIf("riders", () => setConcertRidersAction(concert.id, riderIds));
      if (admin) {
        await saveIf("despeses", () => saveExpenses(adds));
        await saveIf("comissio", () => setAgencyPctAction(concert.id, agencyPct));
        // Si ha canviat qui hi va i no hi havia cap repartiment desat, no cal: el
        // predeterminat ja surt de qui està convocat.
        if (follows && splitSavedRef.current) todo.add("repartiment");
        await saveIf("repartiment", async () => { await savePayoutsAction(concert.id, payouts); splitSavedRef.current = true; });
      }
      });
    } catch (err) {
      if (follows) splitFollowsRef.current = true;
      throw err;
    } finally {
      setDirty(touched.current.size > 0 || !!pendingSaveRef.current);
      setSaving(false);
    }
  }
  // Un desat darrere l'altre, mai dos alhora, i sempre amb el que hi ha ara escrit.
  const saveOnceNow = useRef(saveOnce), running = useRef<Promise<void> | null>(null);
  saveOnceNow.current = saveOnce;
  // El número d'una casella encara oberta també compta.
  const settle = () => { commitDraft(); flushSync(() => setDrafting(false)); };
  async function savePending() {
    settle();
    while (running.current) { await running.current.catch(() => {}); await new Promise((r) => window.setTimeout(r, 0)); }
    const run = saveOnceNow.current();
    running.current = run;
    try { await run; } finally { running.current = null; }
  }
  const SAVE_FAILED = "No s'ha pogut desar. Torna-ho a provar.";
  async function saveNow() {
    setSaveError("");
    try { await savePending(); } catch { setSaveError(SAVE_FAILED); return; }
    leave();
  }
  // El botó de dalt: desa i es continua editant allà mateix.
  async function saveHere() {
    if (saving) return;
    setSaveError("");
    settle();
    if (!dirtyRef.current) return;
    try { await savePending(); } catch { setSaveError(SAVE_FAILED); return; }
    setSaved(true);
  }

  function setField<K extends keyof typeof cf>(k: K, v: string) {
    const next = { ...cf, [k]: v };
    setCf(next);
    schedulePersist(next);
  }

  // El caixet, des d'Informació o del Balanç: compta en sortir de la casella, no a
  // cada tecla. Si passés per zero mentre s'escriu, es perdria com estava repartit.
  const setAmount = (text: string) => setField("amount", text);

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
    touch("punt");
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

  // S'ha desat una formació des d'aquí. Si és nova, queda triada, sense ningú
  // assignat. Si és la que ja hi havia, o una còpia només per a aquest bolo, qui tenia una plaça que ja no hi és la
  // deixa i es torna a mirar qui hi cap; i si res d'això canvia (només s'han mogut
  // de lloc), el bolo no queda pendent de desar.
  function formationSaved(f: Formation) {
    setJustSaved(f);
    const isNew = f.id !== formationId;
    const assign = Object.fromEntries(Object.entries(formationAssignments).filter(([id]) => f.slots.some((s) => s.id === id)));
    const excl = excludedWith(f.slots, assign), out = excludedNames(band, excl, f.slots, assign);
    const same = !isNew && Object.keys(assign).length === Object.keys(formationAssignments).length && Object.keys(out).sort().join("|") === Object.keys(outNames).sort().join("|");
    if (same) return;
    setFormationId(f.id);
    setFormationAssignments(assign);
    setConvocatoriaExcluded(excl);
    schedulePersist(cf, attendance, substitutes, noSubstitute, excl, contact, substituteConfirmed, f.id, assign);
  }

  // Triar una formació nova sempre comença sense ningú assignat — qui toca
  // cada plaça es tria a mà, clicant l'instrument il·luminat a la llista de
  // músics de sota (vegeu assignSlot), a l'escenari pintat (FormationCallup) o
  // d'un sol cop amb "Omple" (vegeu fillEmptySlots).
  function setFormation(id: string | null) {
    commitFormation(id, {});
  }
  // Botó "Omple": només omple les places que encara estan
  // buides (mai toca ni treu les que ja s'havien assignat a mà) amb qui ja
  // ha confirmat ("Sí") i toca aquell instrument — si dues persones
  // confirmades el toquen, la primera (per ordre de la llista) se'n queda
  // la plaça. Un cop fet, tant els músics assignats automàticament com els
  // que ja hi havia es poden tornar a treure o canviar a mà igualment.
  function fillEmptySlots(): number {
    const f = formationId ? formations.find((x) => x.id === formationId) : null;
    if (!f) return 0;
    const next = { ...formationAssignments };
    const used = new Set(Object.values(next).map((n) => normalize(n)));
    let filled = 0;
    f.slots.forEach((s) => {
      if (next[s.id]) return;
      const person = members.find((m) =>
        attendance[m.name] === "yes" && !used.has(normalize(m.name)) && instrumentsFor(m).some((i) => i.toLowerCase() === s.instrument.toLowerCase())
      );
      if (person) { next[s.id] = person.name; used.add(normalize(person.name)); filled++; }
    });
    if (filled) commitFormation(formationId, next);
    return filled;
  }
  // Clicar l'instrument il·luminat d'un músic l'assigna a la primera plaça
  // lliure d'aquell instrument, sense deixar les que ja tingui d'altres
  // instruments — tornar a clicar-lo el treu d'aquella plaça.
  function assignSlot(instrument: string, personName: string) {
    const f = formationId ? formations.find((x) => x.id === formationId) : null;
    if (!f) return;
    const next = { ...formationAssignments }, places = f.slots.filter((s) => s.instrument.toLowerCase() === instrument.toLowerCase());
    const mine = places.filter((s) => normalize(next[s.id] || "") === normalize(personName)), open = places.find((s) => !next[s.id]);
    if (mine.length) mine.forEach((s) => delete next[s.id]);
    else if (open) next[open.id] = personName;
    commitFormation(formationId, next);
  }
  // Marca (o desmarca) una cosa que algú farà en aquest bolo; en pot fer més d'una.
  function toggleDoes(name: string, what: string) {
    const on = personRoles[name] || [], list = on.some((x) => normalize(x) === normalize(what)) ? on.filter((x) => normalize(x) !== normalize(what)) : [...on, what];
    const next = { ...personRoles, [name]: list };
    if (!list.length) delete next[name];
    setPersonRoles(next);
    schedulePersist(cf, attendance, substitutes, noSubstitute, convocatoriaExcluded, contact, substituteConfirmed, formationId, formationAssignments, next);
  }
  function patchContact(patch: Partial<Concert["contact"]>) {
    const next = { ...contact, ...patch };
    setContact(next);
    schedulePersist(cf, attendance, substitutes, noSubstitute, convocatoriaExcluded, next);
  }
  const [cardFolds] = useState(() => new Map<string, boolean>()); // quins blocs d'Hospitalitat s'han plegat
  // S'hi pot buscar un contacte desat des de qualsevol camp (vegeu ContactField).
  const contactForm = useContactForm({ fields: { name: contact.name || "", phone: contact.phone || "", email: contact.email || "", company: contact.company || "" }, contacts, onChange: patchContact });

  // ---- Repartiment ----
  // Només hi entren els convocats a aquest bolo (ni els exclosos de la
  // convocatòria ni els qui han dit que no sense tenir suplent). Si algú fa
  // doble paper (músic i crew alhora), hi surt un sol cop amb tots els seus
  // rols junts en comptes de repetit; si el substitueix un suplent, el
  // suplent hi entra amb l'instrument/càrrec de qui substitueix.
  // Amb una formació, primer hi surt qui té plaça (vegeu calledPeople).
  const bandPersonInfo = useMemo(() => {
    const list = calledPeople(band, { attendance, substitutes, convocatoriaExcluded, personRoles }, activeSlots, formationAssignments);
    return { order: list.map((p) => p.name), roleLabelsByName: Object.fromEntries(list.map((p) => [p.name, p.roles])) as Record<string, string[]> };
  }, [band, attendance, substitutes, convocatoriaExcluded, personRoles, activeSlots, formationAssignments]);

  const amountNum = parseInt(cf.amount, 10) || 0;
  // Base de la comissió de l'agència: el caixet menys les despeses
  // compartides ("agència i grup"). Les que paga l'agència surten de la
  // seva comissió; les que paga el grup, del que es reparteixen músics i
  // crew; les d'altres no compten enlloc.
  const sharedNet = Math.max(0, round2(amountNum - expenseSplit.ambdos));
  // L'import de l'agència sempre es deriva del seu % (fix) i la base
  // vigent — mai a l'inrevés. Si canvien les despeses o el caixet, el %
  // no es toca; només varia aquest import.
  const agencyAmt = round2((agencyPct / 100) * sharedNet);
  // El que de veres li queda a l'agència un cop pagades les seves despeses.
  const agencyNet = round2(agencyAmt - expenseSplit.agencia);
  function changeAgencyPct(pct: number) {
    setAgencyPct(pct);
    touch("comissio");
  }
  // Manté payouts["Agència"] sincronitzat amb l'import derivat (per a les
  // altres pantalles — artista, estadístiques — que llegeixen aquesta
  // clau directament del repartiment desat).
  useIsomorphicLayoutEffect(() => {
    if (round2(payouts[AGENCY_PAYOUT_NAME] || 0) === agencyAmt) return;
    const next = { ...payouts, [AGENCY_PAYOUT_NAME]: agencyAmt };
    setPayouts(next);
    followPayouts(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agencyAmt]);

  // La comissió de l'agència sempre va a part, mai barrejada amb el
  // repartiment de músics i crew: primer es treu el seu tall, i el que
  // quedi (bandPool) és el 100% que es reparteixen entre ells — els seus %
  // sempre sumen 100% entre ells mateixos, no es dilueixen amb el de
  // l'agència.
  const bandNames = bandPersonInfo.order;
  const bandPool = Math.max(0, round2(sharedNet - agencyAmt - expenseSplit.grup));
  const namesKey = bandNames.join("\n");
  const prevNamesRef = useRef(namesKey);
  // El pes de cadascú, també el dels que ara són fora: si tornen a la
  // convocatòria, recuperen la seva proporció.
  const splitWeightsRef = useRef(payouts);
  function rememberSplit(next: Record<string, number>) {
    const old = splitWeightsRef.current;
    const sum = (o: Record<string, number>) => bandNames.reduce((t, n) => t + (o[n] || 0), 0);
    if (sum(old) > 0 && sum(next) <= 0) return; // sense res per repartir, es recorda com estava
    const scale = sum(old) > 0 ? sum(next) / sum(old) : 1;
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
    changeAgencyPct(pct);
  }
  function editAgencyPct(pct: number) {
    changeAgencyPct(Math.max(0, pct));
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
    touch("repartiment");
  }

  // El repartiment s'ha recalculat sol (ha canviat el caixet, una despesa o la
  // comissió): es desa amb el que s'estigui canviant. Si aquí no s'ha tocat res, és
  // que el desat havia quedat enrere (una despesa apuntada des d'un altre lloc) i
  // es posa al dia sense preguntar.
  function followPayouts(next: Record<string, number>) {
    if (!admin) return;
    splitSavedRef.current = true;
    if (dirtyRef.current) touch("repartiment");
    else void savePayoutsAction(concert.id, next).then(() => router.refresh(), () => {});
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
  useIsomorphicLayoutEffect(() => {
    const prevPool = prevBandPoolRef.current;
    prevBandPoolRef.current = bandPool;
    if (prevPool === bandPool || !bandNames.length) return;
    // Si el caixet era zero, qui tenia un import fixat a mà també el recupera.
    const back = bandTotal > 0 ? {} : Object.fromEntries([...editedPayoutNames].map((n) => [n, round2(splitWeightsRef.current[n] || 0)]));
    const next = redistributeAmongFree(editedPayoutNames, back);
    setPayouts(next);
    rememberSplit(next);
    followPayouts(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bandPool]);

  // Xarxa de seguretat: si per qualsevol motiu (imports fixats a mà que
  // sumin més del compte, un bandPool que ha encongit per sota del que ja
  // hi havia fixat...) el total repartit se surt del bandPool, es
  // reescala TOT (fins i tot els imports fixats) proporcionalment perquè
  // hi torni a cabre exactament — mantenint els % relatius de cadascú
  // entre ells, mai deixant-ho "per sobre" del pressupost.
  useIsomorphicLayoutEffect(() => {
    if (prevNamesRef.current !== namesKey) return; // ja ho torna a repartir l'efecte de sota
    if (!bandNames.length || bandTotal <= bandPool + 0.01 || bandTotal <= 0) return;
    const scale = bandPool / bandTotal;
    const next: Record<string, number> = { ...payouts, [AGENCY_PAYOUT_NAME]: agencyAmt };
    // En cèntims i amb l'última persona quedant-se el que falti o sobri per
    // l'arrodoniment: així la suma és exacta.
    let left = toCents(bandPool);
    bandNames.forEach((n, i) => {
      const cents = i === bandNames.length - 1 ? left : Math.min(left, Math.round(toCents(payouts[n] || 0) * scale));
      next[n] = cents / 100;
      left -= cents;
    });
    setPayouts(next);
    followPayouts(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bandTotal, bandPool]);

  // Quan canvia qui està convocat (per la formació, a mà o perquè algú diu que
  // no), el repartiment el segueix: qui queda fora ja no hi té import i el
  // total es torna a repartir entre els que hi van, amb les proporcions que
  // tenien. Es desa amb la convocatòria, no abans (vegeu saveNow).
  useIsomorphicLayoutEffect(() => {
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
    const next: Record<string, number> = { ...payouts, [AGENCY_PAYOUT_NAME]: agencyAmt, ...overrides };
    const free = bandNames.filter((n) => !editedNames.has(n));
    const editedSumCents = bandNames.filter((n) => editedNames.has(n)).reduce((s, n) => s + toCents(next[n] || 0), 0);
    const remainingCents = Math.max(0, toCents(bandPool) - editedSumCents);
    if (free.length) {
      // Si ara no hi ha res repartit (el caixet era zero), com estava abans.
      const had = free.some((n) => toCents(payouts[n] || 0) > 0) ? payouts : splitWeightsRef.current;
      const freeCurrentSumCents = free.reduce((s, n) => s + toCents(had[n] || 0), 0);
      let assignedCents = 0;
      free.forEach((n, i) => {
        const isLast = i === free.length - 1;
        const share = freeCurrentSumCents > 0 ? toCents(had[n] || 0) / freeCurrentSumCents : 1 / free.length;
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
    touch("repartiment");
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
      label="Nom del recinte, adreça o enllaç de Google Maps"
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
    <div className={"cd-kind-wrap " + where} data-help="bolo-estat" data-part="info/dades">
      <Dropdown className="field-input cd-status-select cd-kind-select" title="Tipus d'esdeveniment" value={kind} style={{ color: kindColor, borderColor: kindColor }}
        onChange={(e) => { const k = e.target.value; if (k === kind) return; setKind(k); touch("tipus"); }}>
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
    onAmount?: (v: number) => void; onPct?: (v: number) => void;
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
            value={o.amount} onChange={o.onAmount} /><span>€</span></label>
        ) : read(numberText(o.amount, 2, true).replace("-", "−"), "€")}
        {o.onPct ? (
          <label className="cd-split-num pct"><NumberField decimals={1} className="field-input cd-payout-pct-input" aria-label={`Percentatge de ${name}`} placeholder="0"
            value={o.pct} onChange={o.onPct} /><span>%</span></label>
        ) : o.pct !== undefined && read(numberText(o.pct, 1, true), "%")}
      </div>
    );
  }
  const splitIcon = (name: IconName) => <span className="cd-payout-agency-icon" aria-hidden="true"><Icon name={name} /></span>;

  // ---- Convocatòria: una fila per persona (músics i crew, igual) ----
  const activeFormation = formationId ? formations.find((f) => f.id === formationId) || null : null;
  const formationSelect = <FormationSelect value={formationId || ""} formations={formations} onChange={(id) => setFormation(id || null)} onNew={band && perms.members ? () => setFormationEdit({ f: null }) : undefined} />;
  // Amb una formació triada, només els instruments que hi encaixen.
  function shownInstruments(m: (typeof members)[number]): string[] {
    if (!activeFormation) return instrumentsFor(m);
    const wanted = new Set(activeFormation.slots.map((s) => s.instrument.toLowerCase()));
    return instrumentsFor(m).filter((i) => wanted.has(i.toLowerCase()));
  }
  // Quan no hi ha places: d'entre el que fa algú, què s'ha marcat que hi farà. Si
  // només fa una cosa, no cal marcar res.
  function markItems(name: string, all: string[], role?: boolean): PersonInstrument[] {
    const on = markedOf(name, all, personRoles), mark = canMark && all.length > 1 && !isOut(name);
    return all.map((x) => ({ name: x, role, mark, slot: !mark ? "" : on.includes(x) ? "mine" : "open" }));
  }
  const crewItems = (m: (typeof crew)[number]) => markItems(m.name, splitInstruments(m.role), true);
  const crewDoes = (m: (typeof crew)[number]) => markedOf(m.name, splitInstruments(m.role), personRoles).join(", ") || m.role || "";
  // Els instruments d'una persona i si hi té plaça, per a la fila i el panell.
  function personInstruments(m: (typeof members)[number]): PersonInstrument[] {
    if (!activeFormation) return markItems(m.name, instrumentsFor(m));
    return shownInstruments(m).map((ins) => {
      const slots = (activeFormation?.slots || []).filter((s) => s.instrument.toLowerCase() === ins.toLowerCase());
      const mine = slots.some((s) => normalize(formationAssignments[s.id] || "") === normalize(m.name));
      const by = slots.map((s) => formationAssignments[s.id]).filter(Boolean).join(", ").replace(/, ([^,]*)$/, " i $1");
      return { name: ins, slot: mine ? "mine" : slots.some((s) => !formationAssignments[s.id]) ? "open" : "", by };
    });
  }
  const callupName = compactNames([...members, ...crew].map((p) => p.name));
  const sheetMember = personOpen ? members.find((m) => m.name === personOpen) : undefined;
  const sheetCrew = personOpen && !sheetMember ? crew.find((m) => m.name === personOpen) : undefined;
  // Qui cobreix algú que ha dit que no: s'assigna des de la plaça de la formació i,
  // si no en té (la crew, o sense cap formació triada), des del panell de la persona.
  function coverBox(name: string, assign: boolean) {
    const m = members.find((x) => x.name === name), c = m ? undefined : crew.find((x) => x.name === name);
    const does = m ? playsAt(m, activeSlots, formationAssignments, personRoles) : splitInstruments(c ? crewDoes(c) : "");
    const fits = (b: (typeof backups)[number]) => [...(b.instruments || []), ...splitInstruments(b.role || "")].some((x) => does.some((y) => normalize(x) === normalize(y)));
    const first = backups.filter(fits);
    return (
      <SubstituteBox
        key={name} name={name} assign={assign} sub={substitutes[name] || ""} confirmed={!!substituteConfirmed[name]} req={requestByMember[name]}
        backups={[...first, ...backups.filter((b) => !fits(b))]} instruments={first.length}
        onSub={(sub) => setSubstituteFor(name, sub)} onConfirm={() => toggleSubConfirmed(name)}
        onPublish={!admin ? undefined : async () => { await publishBackupRequestAction({ bandId: concert.bandId, concertId: concert.id, memberName: name, ...(m ? { instruments: does } : { role: does.join(", ") }), note: "" }); router.refresh(); }}
        onAccepted={(sub) => { setSubstitutes((prev) => ({ ...prev, [name]: sub })); router.refresh(); }}
        onWithdraw={async () => { await setBackupRequestStatusAction(requestByMember[name].id, "cancel·lada"); router.refresh(); }}
      />
    );
  }
  // A la fila només es veu, sense tocar-hi res.
  function coverChip(name: string) {
    if (attendance[name] !== "no") return null;
    const sub = substitutes[name], req = requestByMember[name], n = req?.applications.length || 0;
    if (!sub && !req) return null;
    const text = sub ? callupName(sub) : n ? `${n} ${n === 1 ? "candidatura" : "candidatures"}` : "Cerca publicada";
    return <span className="cv-chip named cover" title={sub ? `El cobreix ${sub}${substituteConfirmed[name] ? "" : " (per confirmar)"}` : text}><Icon name={sub ? "swap" : "search"} /><span>{text}</span></span>;
  }
  function attRow(name: string, { line, about }: { line: React.ReactNode; about: string }) {
    const linked = linkedByName[name];
    const att = attendance[name];
    const excluded = isOut(name);
    const photo = photosByName[normalize(name)];
    return (
      <div key={name} className={"cd-att-row cv-row" + (excluded ? " att-excluded" : "")}>
        <img className="member-photo backup-photo" src={photo ? `/api/file/${photo}` : personPhotoDataUri(name)} alt="" />
        {!excluded && att !== "yes" && att !== "no" && <span className="sr-only">Pendent de respondre</span>}
        <span className="cv-name">
          <span className="cd-wide-only">{name}</span><span className="cd-narrow-only">{callupName(name)}</span>
          {linked && <VerifiedTick size={13} title={`Usuari d'Escenari${linked.email && `: ${linked.email}`} — pot confirmar des de la seva app`} />}
          <span className="cv-go" aria-hidden="true">›</span>
        </span>
        {line}
        {!excluded && unavailByMember[name] && (
          <div className="cd-att-unavail-warning">{unavailText(unavailByMember[name])}</div>
        )}
        <button type="button" className="cv-open" aria-haspopup="dialog" aria-label={[name, about, "més opcions"].filter(Boolean).join(", ")} onClick={() => setPersonOpen(name)} />
        {excluded ? (
          <button type="button" className="cd-att-exclude-btn" title="Torna a la convocatòria" aria-label={`Torna ${name} a la convocatòria`} onClick={() => setExcludedFor(name, false)}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>
          </button>
        ) : (
          <div className="cd-att-tc" role="group" aria-label={`Resposta de ${name}`} data-help="bolo-assistencia-resposta">
            <TickCrossButtons yes="Disponible" no="No disponible" value={att === "yes" ? true : att === "no" ? false : undefined} onChange={(v) => setAttendanceFor(name, v === true ? "yes" : v === false ? "no" : null)} />
          </div>
        )}
      </div>
    );
  }

  return (
    <OnlyOpen.Provider value={only}>
    <div ref={rootRef} className="glow concert-detail" style={{ ["--band-accent" as string]: accent }} onInput={(e) => { edited(); if (isDraft(e.target)) setDrafting(true); }} onBlur={(e) => { if (isDraft(e.target)) setDrafting(false); }}
      onPointerDownCapture={lookAt} onKeyDownCapture={lookAt} onFocusCapture={lookAt} onBlurCapture={lookAt} onInputCapture={lookAt} onClickCapture={lookAt}>

      {/* Capçalera */}
      <div className="cd-topbar">
        <BackLink onClick={handleBack} help="bolo-tornar" />
        {saveError && !confirmBackOpen && <span className="cd-save-error" role="alert">{saveError}</span>}
        {/* No agafa mai el cursor: qui estava escrivint continua on era. */}
        <button type="button" className={"btn-save cd-save" + (saving || dirty ? "" : saved ? " done" : " off")} aria-disabled={saving || !dirty} data-help="bolo-desa" title={dirty ? "Desa i continua editant" : undefined}
          onMouseDown={(e) => e.preventDefault()} onClick={() => { void saveHere(); }}>
          {!saving && !dirty && saved && <Icon name="check" size={15} />}<span aria-live="polite">{saving ? "Desant…" : dirty || !saved ? "Desa" : "Desat"}</span>
        </button>
      </div>

      {confirmBackOpen && (
        <SaveChangesDialog
          busy={saving} error={saveError}
          onStay={() => setConfirmBackOpen(false)}
          onDiscard={() => { setConfirmBackOpen(false); leave(); }}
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
      <EventHead city={cf.city} venue={cf.venue} kind={kind} bandName={concert.bandName} date={noDay ? undefined : cf.date} longDate sub={cf.festaEntitat} beside={kindSelect("cd-kind-desk")}>
        {/* El tipus decideix què s'hi demana: els bolos ho porten tot. */}
        {kindSelect("cd-kind-mob")}
      </EventHead>

      {/* Pestanyes, amb el que porta fet cadascuna (i la seva marca de l'ajuda guiada, data-help) */}
      <div className="cd-tabs" role="tablist">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={"cd-tab" + (tab === k ? " active" : "")} onClick={() => goTab(k)} data-help={helpOf[k]}>
            {label}{tabBadge[k] && <span className={"cd-tab-badge" + (tabDone[k] ? " done" : "")}>{tabBadge[k]}</span>}
          </button>
        ))}
      </div>

      {/* Informació */}
      {tab === "info" && (<>
      <section className="cd-fsec" id="cd-info" data-part="info/dades">
        <FoldTitle>Informació general</FoldTitle>
        <div className="cd-fbox cd-fgrid">
          <div className="cd-f span-2" data-help="bolo-titol">
            <label className="cd-flabel" htmlFor="cd-f-title">Títol</label>
            <input id="cd-f-title" className="field-input" value={cf.festaEntitat} onChange={(e) => setField("festaEntitat", e.target.value)} placeholder="Festa major, ajuntament…" />
          </div>
          <div className={"cd-f" + (kind === "bolo" && !admin ? " span-2" : "")} data-help="bolo-data">
            <span className="cd-flabel">Data</span>
            <InlineDatePicker value={noDay ? "" : cf.date} onChange={(v) => { if (noDay && !v) return; setNoDay(false); setField("date", v); }} today={today} />
          </div>
          {/* L'import al costat de la data, (sense import, la data ocupa els dos llocs). */}
          {kind === "bolo" && admin && (
            <div className="cd-f half" data-help="bolo-import" data-part="facturacio/caixet">
              <label className="cd-flabel" htmlFor="cd-f-amount">Import (sense IVA)</label>
              <div className="cd-money">
                <NumberField id="cd-f-amount" showZero className="field-input" value={cf.amount} onCommit={(_, text) => setAmount(text)} />
                <span aria-hidden="true">€</span>
              </div>
            </div>
          )}
          <div className={"cd-f span-2" + (kind === "bolo" && admin ? " half" : "")} data-help="bolo-hora">
            <span className="cd-flabel">Hora aproximada</span>
            <TimePeriodBubble time={cf.time} onChange={(v) => setField("time", v)} />
          </div>
          <div className="cd-f span-2" data-help="bolo-recinte" data-part="info/lloc" data-place="actuacio">
            <span className="cd-flabel">Recinte</span>
            {/* Nom del recinte, adreça o enllaç de Google Maps. Comprovat quan
                s'ha triat de la llista (o d'un enllaç): llavors en tenim la
                població i l'adreça. Escrit a mà, ja no és comprovat. */}
            {venueField}
          </div>
          {kind === "bolo" && (
            <>
              <div className="cd-f half" data-part="info/anunci">
                <span className="cd-flabel">Es pot anunciar?</span>
                <div className="cd-seg compact" role="group" aria-label="Es pot anunciar?">
                  <button type="button" aria-pressed={cf.canAnnounce === "yes"} className={"cd-seg-btn yes" + (cf.canAnnounce === "yes" ? " on" : "")} onClick={() => setField("canAnnounce", cf.canAnnounce === "yes" ? "" : "yes")}>Sí</button>
                  <button type="button" aria-pressed={cf.canAnnounce === "no"} className={"cd-seg-btn no" + (cf.canAnnounce === "no" ? " on" : "")} onClick={() => setField("canAnnounce", cf.canAnnounce === "no" ? "" : "no")}>No</button>
                </div>
              </div>
              {/* Sempre muntat (només s'amaga) perquè en sortir no mogui res. */}
              <div className={"cd-f half" + (cf.canAnnounce === "no" ? "" : " ghost")} data-part={cf.canAnnounce === "no" ? "info/anunci" : undefined} aria-hidden={cf.canAnnounce !== "no"}>
                <span className="cd-flabel"><span className="cd-wide-only">No es pot anunciar fins al dia</span><span className="cd-narrow-only">Fins al dia</span></span>
                <InlineDatePicker value={cf.announceAfter} onChange={(v) => setField("announceAfter", v)} today={today} title="No es pot anunciar fins al dia" optional base={cf.date} />
              </div>
              <div className="cd-f span-2" data-part="info/anunci">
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

      <section className="cd-fsec" id="cd-contact" data-help="bolo-contacte" data-part="info/contacte">
        <FoldTitle>Contacte</FoldTitle>
        <div className="cd-fbox cd-fgrid">
          <div className="cd-f">
            <label className="cd-flabel" htmlFor="cd-f-cname">Nom</label>
            <ContactField form={contactForm} field="name" id="cd-f-cname" placeholder="Nom" />
          </div>
          <div className="cd-f">
            <label className="cd-flabel" htmlFor="cd-f-cphone">Telèfon</label>
            <ContactField form={contactForm} field="phone" id="cd-f-cphone" />
          </div>
          <div className="cd-f">
            <label className="cd-flabel" htmlFor="cd-f-cemail">Correu</label>
            <ContactField form={contactForm} field="email" id="cd-f-cemail" />
          </div>
          <div className="cd-f">
            <label className="cd-flabel" htmlFor="cd-f-ccompany">Empresa</label>
            <ContactField form={contactForm} field="company" id="cd-f-ccompany" />
          </div>
        </div>
      </section>
      </>)}

      {/* Assistència */}
      {tab === "assistencia" && (
      <div className="cd-tabbody" id="cd-assistencia">
        {/* El format, a dalt de tot: es tria primer i després qui ocupa cada plaça. */}
        {formations.length === 0 && kind === "bolo" && band && perms.members && (
          <section className="cd-fsec" data-part="assistencia/formacio">
            <FoldTitle>Formació</FoldTitle>
            <div className="cd-fbox cd-formation-empty">
              <div className="cv-share-row">
                <div className="cd-subtitle">Encara no n&apos;hi ha cap</div>
                <InfoButton title="Formació" rows={FORMATION_HELP} />
              </div>
              <button type="button" className="btn-outline cd-head-btn" onClick={() => setFormationEdit({ f: null })} data-help="bolo-formacio-crea">Crear formació</button>
            </div>
          </section>
        )}
        {formations.length > 0 && (
          <section className="cd-fsec" data-part="assistencia/formacio">
          <div className="cd-fsec-head">
            <FoldTitle>Formació</FoldTitle>
            {/* Plegada, quina hi ha triada. */}
            {activeFormation && <span className="cd-fsec-count cd-when-folded">{activeFormation.name}</span>}
          </div>
          <div className="cd-fbox cd-formation-picker" data-help="bolo-formacio">
            {activeFormation ? (
              <FormationCallup
                head={formationSelect}
                formation={activeFormation} assignments={formationAssignments} members={members} crew={crew.map((c) => ({ ...c, role: crewDoes(c) }))} backups={backups}
                attendance={attendance} substitutes={substitutes} substituteConfirmed={substituteConfirmed} isOut={isOut} shortName={callupName} counts={callup}
                onAssign={(next) => commitFormation(formationId, next)} onFill={fillEmptySlots} onCrew={setPersonOpen} onBack={(name) => setExcludedFor(name, false)}
                onEdit={band && perms.members ? () => setFormationEdit({ f: activeFormation }) : undefined}
                onCover={setSubstituteFor}
                cover={(person) => { const m = members.find((x) => normalize(x.name) === normalize(person)); return m && attendance[m.name] === "no" ? coverBox(m.name, false) : null; }}
              />
            ) : <div className="fc-head">{formationSelect}</div>}
          </div>
          </section>
        )}

        {band && formationEdit && <FormationEditor band={band} formation={formationEdit.f} onSave={async (f, only) => { const { id } = await saveFormationAction({ ...f, bandId: band.id, gig: only ? concert.id : undefined }); formationSaved({ ...f, id, bandId: band.id, preferred: f.preferred && !only }); }} onClose={() => { setFormationEdit(null); router.refresh(); }} />}

        <section className="cd-fsec" data-part="assistencia/musics">
        <div className="cd-fsec-head">
          <FoldTitle>Músics</FoldTitle>
          {callupBadge(callup.music)}
        </div>
        {members.length === 0 ? (
          <div className="cd-fbox t-dim" style={{ fontSize: 13 }}>Aquest concert no té grup amb membres assignat.</div>
        ) : (
          <div className="cd-fbox cd-attendance-list cd-att-table" data-help="bolo-musics">
            {sortedMembers.map((m) => attRow(m.name, (() => {
              const items = personInstruments(m), all = items.map((x) => x.name), mine = items.filter((x) => x.slot === "mine").map((x) => x.name);
              const pick = activeFormation ? assignSlot : (what: string, name: string) => toggleDoes(name, what);
              // De qui és fora només cal veure què toca si pot omplir una plaça.
              const show = items.length > 0 && (!isOut(m.name) || canFill(m));
              return { line: show && <InstrumentLine items={items} onPick={(ins) => pick(ins, m.name)} tail={coverChip(m.name)} />, about: (mine.length ? mine : all).join(", ") };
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
          <section className="cd-fsec" data-part="assistencia/crew">
            <div className="cd-fsec-head">
              <FoldTitle>Crew</FoldTitle>
              {callupBadge(callup.crew)}
            </div>
            <div className="cd-fbox cd-attendance-list cd-att-table">
              {sortedCrew.map((m) => attRow(m.name, { line: m.role && !isOut(m.name) && <InstrumentLine items={crewItems(m)} onPick={(what) => toggleDoes(m.name, what)} tail={coverChip(m.name)} />, about: crewDoes(m) }))}
            </div>
          </section>
        )}

        {(sheetMember || sheetCrew) && (
          <PersonSheet
            name={(sheetMember || sheetCrew)!.name} role={sheetCrew?.role} out={isOut((sheetMember || sheetCrew)!.name)}
            instruments={sheetMember ? personInstruments(sheetMember) : crewItems(sheetCrew!).filter((x) => x.mark)} formation={sheetMember && activeFormation ? activeFormation.name : undefined}
            onInstrument={(ins) => (sheetMember && activeFormation ? assignSlot(ins, sheetMember.name) : toggleDoes(personOpen!, ins))} onToggleOut={() => setExcludedFor(personOpen!, !isOut(personOpen!))} onClose={() => setPersonOpen(null)}
          >
            {!isOut(personOpen!) && attendance[personOpen!] === "no" && (!activeFormation || !!sheetCrew || !!substitutes[personOpen!] || !!requestByMember[personOpen!]) && coverBox(personOpen!, true)}
          </PersonSheet>
        )}

        {admin && members.length > 0 && <ConvocatoriaShare concert={concert} />}
      </div>
      )}

      {/* Full de ruta */}
      {tab === "ruta" && (
      <div className="cd-tabbody" id="cd-ruta">
        <CardFolds.Provider value={cardFolds}><RouteSheetEditor layout="form" canSetDefault={admin} canAddContact={perms.contacts} actuacioField={venueField} concert={liveRs && ownSheet.current ? { ...concert, routeSheet: liveRs } : concert} venue={cf.venue} city={cf.city} onVenueCityChange={commitVenue} address={cf.address} onAddressChange={(v) => setField("address", v)} kind={kind} time={cf.time} exactTime={cf.exactTime} onExactTimeChange={(v) => setField("exactTime", v)} vehicles={band?.vehicles || []} bandDefaultRouteSheet={band?.defaultRouteSheet || null} contacts={contacts} onRouteSheetChange={setLiveRs} onTouched={() => touch("ruta")} /></CardFolds.Provider>
      </div>
      )}

      {/* Riders */}
      {tab === "info" && perms.riders && (
      <section className="cd-fsec" id="cd-material" data-part="info/riders">
        <FoldTitle>Riders</FoldTitle>
        <div className="cd-fbox cd-material-col">
            <RiderPicker
              riders={riders} value={riderIds} onChange={chooseRiders} mailTo={contact.email}
              {...riderWords(chosenRiders.length > 1, concert)}
            />

            {/* Les aprovacions que ja s'havien demanat: no se'n demanen de noves. */}
            {currentApprovals.length > 0 && (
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

                </div>
            )}
        </div>
      </section>
      )}

      {/* Facturació: cada bloc és un desplegable amb el resum a la capçalera */}
      {tab === "facturacio" && admin && (
      <div className="cd-tabbody" id="cd-facturacio">
        <div className="cd-fbox cd-money-strip" data-part="facturacio/caixet">
          <div><span>Caixet</span><strong><FeeField value={cf.amount} onCommit={setAmount} /></strong></div>
          <div><span>Despeses</span><strong>{formatCurrency(totalExpenses)}</strong></div>
          <div><span>A repartir</span><strong className="fin-pos">{formatCurrency(splitTotal)}</strong></div>
        </div>

        {/* De costat a l'escriptori: les despeses a l'esquerra i el repartiment a la dreta. */}
        <div className="cd-money-cols">
        {/* Despeses: es resten del caixet abans de calcular el repartiment */}
        <section className="cd-fsec" data-part="facturacio/despeses">
          <div className="cd-fsec-head">
            <FoldTitle>Despeses</FoldTitle>
            <span className="cd-fsec-count">{visibleExpenseList.length ? `${visibleExpenseList.length} · ${formatCurrency(totalExpenses)}` : "Cap despesa"}</span>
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
                        <Dropdown className="field-input" value={payer} title="Qui es fa càrrec d'aquesta despesa" onChange={(e) => editExpense(t.id, { paidBy: e.target.value as ExpensePayer })}>
                          {EXPENSE_PAYER_KEYS.map((k) => <option key={k} value={k}>{EXPENSE_PAYER_LABELS[k]}</option>)}
                        </Dropdown>
                        {payer === "altre" && t.payerThirdParty && <span className="t-dim">{t.payerThirdParty}</span>}
                      </span>
                    </div>
                    <label className={"cd-split-num" + (payer === "altre" ? " t-dim" : "")}>
                      <NumberField decimals={2} className="field-input cd-payout-input" title="Canvia l'import" aria-label={`Import de ${t.category}`}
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
              <NumberField decimals={2} className="field-input cd-payout-input" placeholder="0" value={expenseForm.amount} onChange={(_, amount) => setExpenseForm({ ...expenseForm, amount })} />
            </label>
            <div className="cd-f cd-exp-who" data-help="despesa-qui"><span className="cd-flabel">Qui ho paga</span>
              <div className="cd-seg" role="group" aria-label="Qui ho paga">
                {([["agencia", "Agència"], ["grup", "Grup"], ["ambdos", "Tots dos"], ["altre", "Tercers"]] as [ExpensePayer, string][]).map(([k, label]) => (
                  <button key={k} type="button" className={"cd-seg-btn" + (expenseForm.payer === k ? " on" : "")} aria-pressed={expenseForm.payer === k} onClick={() => setExpenseForm({ ...expenseForm, payer: k })}>{label}</button>
                ))}
              </div>
            </div>
            <button type="button" className="btn-save cd-exp-add" disabled={!expenseReady} onClick={addExpense} data-help="despesa-afegeix">Afegeix la despesa</button>
            {expenseForm.payer === "altre" && (
              <label className="cd-f cd-exp-third"><span className="cd-flabel">Qui és (opcional)</span>
                <input type="text" className="field-input" placeholder="Promotor, sala…" value={expenseForm.thirdPartyName} onChange={(e) => setExpenseForm({ ...expenseForm, thirdPartyName: e.target.value })} />
              </label>
            )}
            <div className="cd-exp-hint">{EXPENSE_PAYER_HINTS[expenseForm.payer]}</div>
          </div>
        </section>

        {/* Repartiment: el gràfic és de tot el caixet; la llista, del que en queda,
            amb l'agència com una part més. Els % de la llista són tots sobre la
            mateixa base (el caixet menys les despeses compartides). */}
        <section className="cd-fsec" id="cd-repartiment" data-help="bolo-repartiment" data-part="facturacio/repartiment">
          <div className="cd-fsec-head">
            <FoldTitle>Repartiment</FoldTitle>
            <span className={"cd-fsec-count" + (bandTotal > bandPool + 0.01 ? " cd-payout-over" : "")}>
              {`${formatCurrency(round2(agencyAmt + bandTotal))} de ${formatCurrency(splitTotal)}`}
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
              <div className="cd-split-center" data-part="facturacio/caixet"><span>Caixet</span><strong><FeeField value={cf.amount} onCommit={setAmount} /></strong></div>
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
                    onAmount: (v) => editPayout(n, v), onPct: (v) => editPayout(n, (v / 100) * sharedNet),
                  }))}
                </div>
              ))}
              {parts.left > 0 && (
                <div className="cd-split-group">
                  {splitRow("Per repartir", { color: LEFT_COLOR, amount: parts.left, pct: splitPct(parts.left), picture: splitIcon("users") })}
                </div>
              )}
              {bandNames.length === 0 && <div className="t-dim">Encara no hi ha ningú per repartir: marca qui està disponible a Convocatòria.</div>}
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
        {SOON.contracts ? (
          <FoldPanel variant="section" help="bolo-contracte" title="Contracte">
            <SoonRow icon="file" what="Contractes">Contracte d&apos;actuació</SoonRow>
          </FoldPanel>
        ) : billing && companyInfo && (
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
        )}
      </div>
      )}

      {/* El formulari del promotor: a Informació i també al final del Full de
          ruta — només per als bolos (els altres tipus no es comparteixen amb
          ningú extern). */}
      {admin && billing && kind === "bolo" && (tab === "info" || tab === "ruta") && (
        <PromoterForm
          concert={concert} links={shareLinks.filter((l) => shareLinkStatus(l) === "activa")} contact={contact} savedContact={contactSaved || concert.contact || contact}
          onSaveGig={async () => { await savePending(); router.refresh(); }} emailReady={emailReady}
          limit={activeLinks?.reached && (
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
    </div>
    </OnlyOpen.Provider>
  );
}
