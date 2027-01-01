"use client";

import ParamList from "@/components/ParamList";
import { FoldBar } from "@/components/FoldTitle";
import FullPageText from "@/components/FullPageText";
import type { FormPart } from "@/lib/event-preview";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import type { Concert, Vehicle, Contact } from "@/lib/types";
import {
  type RouteSheet, type HospitalitatItem, type RouteSheetDefaults,
  normalizeRouteSheet, rsIsComplete, rsCompletionPercent, rsSectionStats, stripSectionForDefault, rsItemHasContent, rsRemoveLabel, isActuacioItem, isVehicleCount, llocColor, llocIcon, renameLloc,
} from "@/lib/route-sheet";
import { DietesRow, type MealContext } from "@/components/MealBlocks";
import { dietesIndex, withMealPhases, withMealTime } from "@/lib/meals";
import { nextPhaseTimes } from "@/lib/phase-times";
import { normalize } from "@/lib/text";
import { isTime } from "@/lib/wheel";
import Icon from "@/components/Icon";
import ConfirmDialog from "@/components/ConfirmDialog";
import { saveRouteSheetAction, searchVenuesAction, addressFromMapsLinkAction, searchVenuesGoogleAction, getPlaceDetailsAction } from "@/app/(app)/concerts/actions";
import { saveDefaultRouteSheetSectionAction } from "@/app/(app)/grup/actions";
import { createRouteSheetContactAction } from "@/app/(app)/contactes/actions";
import {
  type RsSection, useRouteSheetOps, SectionIcon, FieldRow, AddRowBtn, ContactRow, PhaseList, type PhaseDrag, PhaseRow, ShownHour, HospRow, HotelBlock, LlocNotesField, llocPack,
} from "@/components/RouteSheetFields";
import { editSchedule, mainPhaseIndex, mainStart, patchPhase } from "@/lib/event-hour";

type Section = RsSection;
// La marca de l'ajuda guiada (data-help) de cada apartat del full de ruta.
// Cada secció, com a la taula d'apartats (lib/event-preview.ts).
const partOf: Record<Section, FormPart> = { lloc: "ruta/lloc", contacts: "ruta/contactes", schedule: "ruta/horaris", hospitalitat: "ruta/hospitalitat", tecnic: "ruta/tecnic" };
const helpOf: Record<Section, string> = { lloc: "ruta-lloc", contacts: "ruta-contactes", schedule: "ruta-horaris", hospitalitat: "ruta-hospitalitat", tecnic: "ruta-tecnic" };

export default function RouteSheetEditor({ layout = "folds", actuacioField, concert, venue, city, onVenueCityChange, address, onAddressChange, kind = "bolo", time = "", exactTime, onExactTimeChange, vehicles = [], bandDefaultRouteSheet = null, contacts = [], onCompleteChange, onPercentChange, onRouteSheetChange, onSaved, onTouched, canSetDefault = true, canAddContact = true }: {
  // "folds": cada secció és un desplegable (finestra ràpida, artista).
  // "form": totes obertes com a apartats d'un formulari (fitxa del bolo).
  layout?: "folds" | "form";
  concert: Concert;
  vehicles?: Vehicle[];
  // Contactes ja desats a l'agència (de qualsevol esdeveniment), per
  // suggerir-los en escriure el "Nom" d'un contacte del full de ruta.
  contacts?: Contact[];
  // Plantilla d'"opcions" del full de ruta del grup (etiquetes/fases/càrrecs
  // i interruptors) — s'aplica quan el concert encara no té cap secció
  // desada, en comptes de la plantilla genèrica de l'app.
  bandDefaultRouteSheet?: RouteSheetDefaults | null;
  // El "Recinte" d'aquí i la "Ubicació/sala" d'Informació són el mateix
  // camp — es passen des del pare (que és qui en té l'estat de veres) en
  // comptes de dependre del "concert" (que només s'actualitza en fer
  // refresh de la pàgina) perquè editar-lo aquí es reflecteixi també a
  // l'altra pestanya a l'instant, sense recarregar res.
  venue: string;
  actuacioField?: React.ReactNode;
  city: string;
  onVenueCityChange: (v: { name: string; city?: string; street?: string; housenumber?: string }) => void;
  // L'"Adreça" d'aquí i la d'Informació general són, de la mateixa manera,
  // un únic camp compartit — mai un text lliure propi del full de ruta.
  address: string;
  onAddressChange: (v: string) => void;
  // L'hora de l'esdeveniment, la de la fase «Concert»: no es desa dins del full
  // de ruta (vegeu event-hour.ts). "kind" i "time": el tipus i el tram del dia.
  kind?: string;
  time?: string;
  exactTime: string;
  onExactTimeChange: (v: string) => void;
  onCompleteChange?: (complete: boolean) => void;
  onPercentChange?: (percent: number) => void;
  onRouteSheetChange?: (rs: RouteSheet) => void;
  onSaved?: () => void;
  // Si hi és, aquí no es desa res: s'avisa que s'ha tocat, i ho desa qui té el
  // full de ruta (onRouteSheetChange) quan es desa la resta del formulari.
  onTouched?: () => void;
  // Desar els apartats com a predeterminats del grup, només els admins; crear un
  // contacte a l'agència, qui té el permís «Contactes».
  canSetDefault?: boolean;
  canAddContact?: boolean;
}) {
  const router = useRouter();
  const form = layout === "form";
  // Seccions amb el llapis obert: es canvien els camps, no el que hi ha escrit.
  const [editing, setEditing] = useState<Partial<Record<Section, boolean>>>({});
  const [rsf, setRsf] = useState<RouteSheet>(() => {
    const rs = normalizeRouteSheet(concert.routeSheet as RouteSheet | null, concert, bandDefaultRouteSheet);
    return { ...rs, schedule: editSchedule(rs.schedule, { kind, time, exactTime }) };
  });
  const hour = { kind, time, exactTime }, mainAt = mainPhaseIndex(rsf.schedule, hour), live = { ...hour, address };
  const { updateSection, addItem, removeItem, reorder, dragHandlers } = useRouteSheetOps(setRsf);
  // Eliminar una fila que ja té alguna cosa escrita demana confirmació
  // (amb un diàleg propi) — una de buida s'esborra directament.
  const [pendingRemove, setPendingRemove] = useState<{ section: Section; index: number } | null>(null);
  function confirmRemove(section: Section, index: number) {
    const item = (rsf[section] as unknown[])[index];
    // Amb el Pàrquing se'n va també el número de vehicles.
    const count = section === "lloc" ? llocPack(rsf.lloc).inside.get(index) : undefined;
    if (rsItemHasContent(section, item, live) || (count != null && rsItemHasContent("lloc", rsf.lloc[count]))) setPendingRemove({ section, index });
    else dropItem(section, index);
  }
  function dropItem(section: Section, index: number) {
    if (section === "schedule" && index === mainAt) onExactTimeChange(""); // sense la fila, l'esdeveniment es queda sense la seva hora
    removeItem(section, index);
  }
  const [saving, setSaving] = useState(false);
  const [savedSection, setSavedSection] = useState<Section | null>(null);
  const lastSaved = useRef(rsf); // tal com ha arribat, o l'última versió que s'ha enviat
  const saveTimer = useRef<number | null>(null);
  const refreshTimer = useRef<number | null>(null);

  // Punt de referència de les "opcions" (etiquetes/fases/càrrecs i
  // interruptors) de cada secció tal com estaven en obrir el full de ruta —
  // el botó de "desa com a predeterminat" només apareix quan l'usuari edita
  // o afegeix un camp que faci que l'estructura actual difereixi d'aquest
  // punt de referència (mai per canviar només un detall/valor).
  const sectionBaselineRef = useRef<Record<Section, string>>({
    lloc: JSON.stringify(stripSectionForDefault("lloc", rsf.lloc)),
    contacts: JSON.stringify(stripSectionForDefault("contacts", rsf.contacts)),
    schedule: JSON.stringify(stripSectionForDefault("schedule", rsf.schedule)),
    hospitalitat: JSON.stringify(stripSectionForDefault("hospitalitat", rsf.hospitalitat)),
    tecnic: JSON.stringify(stripSectionForDefault("tecnic", rsf.tecnic)),
  });
  function isSectionDirty(section: Section): boolean {
    return JSON.stringify(stripSectionForDefault(section, rsf[section])) !== sectionBaselineRef.current[section];
  }

  // Camps omplerts / camps a omplir de cada secció. Contactes i horaris
  // compten 1 unitat per fila (no una per subcamp): un contacte compta com
  // a fet quan hi ha totes les seves dades, una fase quan hi ha alguna
  // hora — així el comptador reflecteix "quantes files", no "quants
  // camps solts".
  // Camps fets / camps a omplir de cada secció: el mateix criteri que la barra
  // de dalt de la fitxa (vegeu rsSectionChecks). "Adreça" i la fase "Concert"
  // són camps compartits amb Informació general: es compten en directe.
  const sectionStats = (section: Section) => rsSectionStats(rsf, section, live);
  const [openSections, setOpenSections] = useState<Record<Section, boolean>>(() => {
    // La primera secció incompleta, oberta; la resta, plegades.
    const order: Section[] = ["lloc", "contacts", "schedule", "hospitalitat", "tecnic"];
    const out: Record<Section, boolean> = { lloc: false, contacts: false, schedule: false, hospitalitat: false, tecnic: false };
    const firstIncomplete = order.find((s) => { const st = sectionStats(s); return st.filled < st.total; });
    out[firstIncomplete || "lloc"] = true;
    return out;
  });

  async function saveSectionAsDefault(section: Section) {
    let stripped = stripSectionForDefault(section, rsf[section]) as unknown[];
    // Quants vehicles porta el grup es tria a «Valors per defecte»: d'aquí no es toca.
    const cars = section === "lloc" ? bandDefaultRouteSheet?.lloc?.find(isVehicleCount) : undefined;
    if (cars) stripped = (stripped as RouteSheet["lloc"]).map((it) => (isVehicleCount(it) ? { ...it, value: cars.value, plates: cars.plates } : it));
    await saveDefaultRouteSheetSectionAction(concert.bandId, section, stripped, !stripped.length);
    sectionBaselineRef.current[section] = JSON.stringify(stripSectionForDefault(section, rsf[section]));
    setSavedSection(section);
    window.setTimeout(() => setSavedSection((s) => (s === section ? null : s)), 1800);
  }
  function SectionDefaultBtn({ section }: { section: Section }) {
    if (!canSetDefault || (!isSectionDirty(section) && savedSection !== section)) return null;
    const saved = savedSection === section;
    // A la barra de la fitxa; al mòbil només la icona, que la barra no es parteixi.
    if (form) {
      const label = saved ? "Desat com a predeterminat" : "Desa com a predeterminat";
      return (
        <button type="button" className={"rs-default-btn" + (saved ? " done" : "")} aria-label={label} title={saved ? label : "Els bolos nous d'aquest grup sortiran amb aquests camps"} onClick={() => saveSectionAsDefault(section)}>
          <Icon name={saved ? "check" : "pin"} /><span>{label}</span>
        </button>
      );
    }
    return (
      <button type="button" className="link-btn rs-save-default-btn" onClick={() => saveSectionAsDefault(section)}>
        {saved ? "Desat com a predeterminat ✓" : "Desa les opcions com a predeterminades"}
      </button>
    );
  }

  function updateHosp(i: number, patch: Partial<HospitalitatItem>) {
    updateSection("hospitalitat", (arr) => arr.map((x, xi) => xi === i ? { ...x, ...patch } : x));
  }

  // Abans de pintar, i no després: qui desa la resta del formulari ho ha de saber a l'instant.
  useIsomorphicLayoutEffect(() => {
    if (rsf === lastSaved.current) return;
    lastSaved.current = rsf;
    if (onTouched) { onTouched(); return; }
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(async () => {
      setSaving(true);
      await saveRouteSheetAction(concert.id, rsf);
      setSaving(false);
      onSaved?.();
    }, 600);
    // El refresc de tota la pàgina (per si el % de "Full de ruta" es mostra
    // en algun altre lloc fora d'aquest component) va a part i amb un
    // debounce més llarg que el desat: mentre s'omplen camps seguits no cal
    // refer-la a cada pausa de mig segon, només un cop l'usuari ja s'ha
    // aturat de veres — l'estat local (rsf) ja mostra el canvi a l'instant.
    if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
    refreshTimer.current = window.setTimeout(() => { router.refresh(); }, 2500);
    return () => { if (saveTimer.current) window.clearTimeout(saveTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rsf]);

  const complete = rsIsComplete({ ...concert, routeSheet: rsf });
  const percent = rsCompletionPercent({ ...concert, routeSheet: rsf });
  useEffect(() => { onCompleteChange?.(complete); }, [complete, onCompleteChange]);
  useEffect(() => { onPercentChange?.(percent); }, [percent, onPercentChange]);
  // El pare en fa servir una còpia (per exemple per a la barra de progrés
  // del bànner) que, sense això, només s'actualitzava en refer la pàgina.
  useIsomorphicLayoutEffect(() => { onRouteSheetChange?.(rsf); }, [rsf, onRouteSheetChange]);

  const fieldRowCtx = {
    venue, onVenueCityChange, address, onAddressChange, vehicles, actuacioField,
    venueSearchAction: searchVenuesGoogleAction, venueDetailsAction: getPlaceDetailsAction, addressSearchAction: searchVenuesAction, mapsLinkAction: addressFromMapsLinkAction,
  };
  function fieldRows(section: "lloc" | "tecnic", items: RouteSheet["lloc"] | RouteSheet["tecnic"]) {
    const set = (i: number) => (patch: object) => updateSection(section, (arr) => arr.map((x, xi) => xi === i ? { ...x, ...patch } : x) as never);
    // El Número de vehicles va dins del Pàrquing.
    const pack = section === "lloc" ? llocPack(items as RouteSheet["lloc"]) : { inside: new Map<number, number>(), skip: new Set<number>() };
    return items.map((it, i) => {
      if (pack.skip.has(i)) return null;
      const vi = pack.inside.get(i);
      return (
        <FieldRow
          key={i} section={section} item={it} ctx={fieldRowCtx} fixed={form}
          onChange={set(i)}
          onRemove={() => confirmRemove(section, i)}
          dragProps={dragHandlers(section, i)}
          vehicles={vi != null ? { item: items[vi] as RouteSheet["lloc"][number], onChange: set(vi) } : undefined}
        />
      );
    });
  }

  // ---- Contacts ----
  const contactRows = rsf.contacts.map((ct, i) => (
    <ContactRow
      key={i} item={ct} contacts={contacts} stacked={form}
      onChange={(patch) => updateSection("contacts", (arr) => arr.map((x, xi) => xi === i ? { ...x, ...patch } : x))}
      onRemove={() => confirmRemove("contacts", i)}
      dragProps={dragHandlers("contacts", i)}
      onCreateContact={canAddContact ? async (it) => { const c = await createRouteSheetContactAction(concert.id, it); router.refresh(); return c; } : undefined}
    />
  ));

  // Una fase nova neix a continuació de l'última.
  const add = (section: Section) => addItem(section, section === "schedule" ? nextPhaseTimes(rsf.schedule, exactTime) : undefined);

  // ---- Schedule ----
  const phaseRow = (i: number, drag: PhaseDrag) => (
    <PhaseRow
      key={i} item={rsf.schedule[i]} drag={drag} start={i === mainAt ? mainStart(rsf.schedule[i], hour) : rsf.schedule[i].start || ""} suggest={exactTime || time} showNotes={form}
      onChange={(patch) => {
        const next = patchPhase(rsf.schedule, i, patch, hour);
        updateSection("schedule", () => next.schedule);
        if (next.exactTime !== undefined) onExactTimeChange(next.exactTime);
      }}
      onRemove={() => confirmRemove("schedule", i)}
    />
  );

  // ---- Hospitalitat ----
  const mealCtx: MealContext = {
    schedule: rsf.schedule, onTime: (meal, at) => updateSection("schedule", (arr) => withMealTime(arr, meal, at, exactTime || time)),
    onMeals: (before, after) => updateSection("schedule", (arr) => withMealPhases(arr, before, after, exactTime || time)),
    // Si els horaris diuen quan s'arriba, mana aquella hora.
    arrival: !rsf.schedule.some((p) => normalize(p.phase || "").trim() === "arribada" && isTime(p.start)),
    addressSearchAction: searchVenuesAction, mapsLinkAction: addressFromMapsLinkAction,
  };
  const dietes = dietesIndex(rsf.hospitalitat);
  let hotelBlock: React.ReactNode = null;
  const regularHospRows: React.ReactNode[] = [];
  rsf.hospitalitat.forEach((it, i) => {
    const isHotel = it.label && it.label.trim().toLowerCase() === "allotjament";
    if (!isHotel) {
      const row = {
        item: it, fixed: form, onChange: (patch: Partial<HospitalitatItem>) => updateHosp(i, patch),
        onRemove: () => confirmRemove("hospitalitat", i), dragProps: dragHandlers("hospitalitat", i),
      };
      regularHospRows.push(i === dietes ? <DietesRow key={i} ctx={mealCtx} {...row} /> : <HospRow key={i} {...row} />);
      return;
    }
    const block = (
      <HotelBlock
        key={i} item={it} fixed={form} vehicles={vehicles} onUpdate={(patch) => updateHosp(i, patch)}
        addressSearchAction={searchVenuesAction} mapsLinkAction={addressFromMapsLinkAction}
      />
    );
    // A la fitxa, l'Allotjament va on toca segons l'ordre triat.
    if (form) regularHospRows.push(block); else hotelBlock = block;
  });

  // Cada secció és un desplegable amb la seva icona, el títol i quants camps
  // hi ha omplerts: es veu d'un cop d'ull què falta sense haver-ho d'obrir.
  // Per defecte s'obre la primera secció incompleta; la resta, plegades.
  const sections: { key: Section; title: string; stats: { filled: number; total: number }; body: React.ReactNode; addLabel: string; footer?: React.ReactNode }[] = [
    { key: "lloc", title: "Lloc", stats: sectionStats("lloc"), addLabel: "Afegeix camp",
      body: <div className="rs-repeater" data-rs-section="lloc">{fieldRows("lloc", rsf.lloc)}</div> },
    { key: "contacts", title: "Contactes", stats: sectionStats("contacts"), addLabel: "Afegeix contacte",
      body: <div className="rs-repeater" data-rs-section="contacts">{contactRows}</div> },
    { key: "schedule", title: "Horaris", stats: sectionStats("schedule"), addLabel: "Afegeix fase",
      body: (
        <>
          <div className={"rs-phase-header rs-phase-header-inner" + (form ? " with-notes" : "")}>
            <span></span>
            <span className="rs-col-label">Fase</span>
            <span className="rs-col-label">Inici</span>
            <span className="rs-col-label">Fi</span>
            {form && <span className="rs-col-label">Comentaris</span>}
            <span></span>
          </div>
          <PhaseList schedule={rsf.schedule} exactTime={exactTime || time} onMove={(from, to) => reorder("schedule", from, to)} onSettle={(next) => updateSection("schedule", () => next)} row={phaseRow} />
          <ShownHour schedule={rsf.schedule} hour={hour} />
        </>
      ) },
    { key: "hospitalitat", title: "Hospitalitat", stats: sectionStats("hospitalitat"), addLabel: "Afegeix camp",
      body: <div className="rs-repeater" data-rs-section="hospitalitat">{regularHospRows}{hotelBlock}</div> },
    { key: "tecnic", title: "Detalls tècnics", stats: sectionStats("tecnic"), addLabel: "Afegeix camp",
      body: <div className="rs-repeater" data-rs-section="tecnic">{fieldRows("tecnic", rsf.tecnic)}</div> },
  ];
  const [notesOpen, setNotesOpen] = useState(() => !!(rsf.llocNotes || "").trim());
  const allOpen = sections.every((s) => openSections[s.key]);
  const sectionOrder: Section[] = ["lloc", "contacts", "schedule", "hospitalitat", "tecnic"];
  // "Desa" d'una secció: com que tot ja es desa sol en editar qualsevol
  // camp, aquest botó no fa cap desada extra — plega la secció actual i
  // desplega la següent, perquè avançar pel full de ruta no calgui fer-ho
  // manualment secció a secció.
  function goToNextSection(key: Section) {
    const next = sectionOrder[sectionOrder.indexOf(key) + 1];
    setOpenSections((p) => {
      const out = { ...p, [key]: false };
      if (next) out[next] = true;
      return out;
    });
  }

  const removing = pendingRemove && rsRemoveLabel(pendingRemove.section, (rsf[pendingRemove.section] as unknown[])[pendingRemove.index]);
  const removeDialog = pendingRemove && removing && (
    <ConfirmDialog
      title={`Eliminar ${removing.full}`}
      message={(pendingRemove.section === "lloc" && llocPack(rsf.lloc).inside.has(pendingRemove.index) ? "S'esborrarà el que hi ha escrit, també el número de vehicles." : "S'esborrarà el que hi ha escrit.") + " La resta del full de ruta i l'esdeveniment es queden com estan."}
      confirmLabel={`Eliminar ${removing.short}`}
      onCancel={() => setPendingRemove(null)}
      onConfirm={() => { dropItem(pendingRemove.section, pendingRemove.index); setPendingRemove(null); }}
    />
  );

  if (form) {
    // El llapis: els noms dels camps, l'ordre, afegir-ne i treure'n.
    const paramRows = (key: "lloc" | "hospitalitat" | "tecnic") => {
      const locked = (label: string) => {
        const l = label.trim().toLowerCase();
        return key === "hospitalitat" ? l === "allotjament" : l === "pantalla led" || l === "contra rider";
      };
      // El número de vehicles no és un camp a part: va i ve amb el Pàrquing.
      const all = rsf[key] as { label: string }[], pack = key === "lloc" ? llocPack(rsf.lloc) : null;
      const shown = all.map((_, i) => i).filter((i) => !pack?.skip.has(i));
      return (
        <ParamList
          items={shown.map((i) => ({ label: all[i].label || "", locked: locked(all[i].label || ""), note: pack?.inside.has(i) ? "Amb el número de vehicles" : undefined,
            ...(key === "lloc" ? { icon: llocIcon(rsf.lloc[i]), color: llocColor(rsf.lloc[i]), gig: isActuacioItem(rsf.lloc[i]) } : {}) }))}
          onLook={(i, look) => updateSection("lloc", (arr) => arr.map((x, xi) => (xi === shown[i] ? { ...x, ...look } : x)))}
          onLabel={(i, v) => updateSection(key, (arr) => (arr as { label: string }[]).map((x, xi) => xi !== shown[i] ? x : key === "lloc" ? renameLloc(x as RouteSheet["lloc"][number], v) : { ...x, label: v }) as never)}
          onMove={(from, to) => reorder(key, shown[from], shown[to])}
          onRemove={(i) => confirmRemove(key, shown[i])}
        />
      );
    };
    // En tancar el llapis, els camps nous que s'han quedat sense nom ni res
    // escrit no es guarden.
    const closeParams = (key: "lloc" | "hospitalitat" | "tecnic") => {
      const blank = (it: unknown) => !((it as { label?: string }).label || "").trim() && !rsItemHasContent(key, it, live);
      if ((rsf[key] as unknown[]).some(blank)) updateSection(key, (arr) => (arr as unknown[]).filter((it) => !blank(it)) as never);
      setEditing((e) => ({ ...e, [key]: false }));
    };
    const byKey = Object.fromEntries(sections.map((s) => [s.key, s])) as Record<Section, (typeof sections)[number]>;
    const formSection = (key: Section) => {
      const s = byKey[key];
      const done = s.stats.filled >= s.stats.total;
      const params = key === "lloc" || key === "hospitalitat" || key === "tecnic" ? key : null;
      const pencil = !!params && !!editing[key];
      return (
        <section key={key} className="cd-fsec" id={`rs-${key}`} data-help={helpOf[key]} data-part={partOf[key]}>
          <FoldBar title={s.title} icon={<SectionIcon title={s.title} />} count={<span className={"cd-fsec-count" + (done ? " done" : "")}>{`${s.stats.filled}/${s.stats.total}`}</span>}>
            {!params ? <SectionDefaultBtn section={key} />
              : pencil ? <button type="button" className="btn-save rs-param-done" onClick={() => closeParams(params)}>Fet</button>
              : <button type="button" className="rs-param-btn" aria-label={`Edita els camps de ${s.title}`} title="Edita els camps" data-help="ruta-camps-edita" onClick={() => setEditing((e) => ({ ...e, [key]: true }))}><Icon name="pencil" size={15} /></button>}
          </FoldBar>
          {params && pencil ? (
            <div className="cd-fbox rs-form-box">
              {paramRows(params)}
              <div className="rs-param-foot">
                <AddRowBtn label="Afegeix camp" onClick={() => addItem(key)} />
                <button type="button" className="btn-outline rs-form-add" title="Els bolos nous d'aquest grup sortiran amb aquests camps" data-help="ruta-predeterminat"
                  onClick={() => saveSectionAsDefault(key)}>
                  {savedSection === key ? "Desat com a predeterminat ✓" : "Desa com a predeterminat"}
                </button>
              </div>
              <div className="rs-param-hint">«Desa com a predeterminat» fa que els bolos nous del grup surtin amb aquests camps. El que hi ha escrit en aquest bolo no es copia.</div>
            </div>
          ) : (
            <div className="cd-fbox rs-form-box">
              {params && !s.stats.total && !(rsf[params] as unknown[]).length ? <div className="t-dim">Cap camp. Afegeix-ne amb el llapis.</div> : s.body}
              {!params && <AddRowBtn label={s.addLabel} onClick={() => add(key)} />}
            </div>
          )}
        </section>
      );
    };
    return (
      <div className="rs-form">
        {saving && <div className="cf-saving-indicator rs-saving-float">Desant…</div>}
        {formSection("lloc")}
        {/* Horaris a tota l'amplada; Hospitalitat a sota. */}
        {formSection("schedule")}
        {formSection("hospitalitat")}
        {formSection("tecnic")}
        {formSection("contacts")}
        {/* Detalls: opcional, no compta per completar el full de ruta. */}
        <section className="cd-fsec" data-part="ruta/detalls">
          <FoldBar title="Detalls" icon={<SectionIcon title="Detalls" />} />
          <div className="cd-fbox">
            <FullPageText title="Detalls" placeholder="Qualsevol altra cosa a tenir en compte" value={rsf.llocNotes || ""} onChange={(v) => setRsf((r) => ({ ...r, llocNotes: v }))} />
          </div>
        </section>
        {removeDialog}
      </div>
    );
  }

  return (
    <div style={{ position: "relative" }} className="rs-folds">
      {saving && <div className="cf-saving-indicator rs-saving-float">Desant…</div>}
      <div className="rs-folds-tools">
        <button type="button" className="link-btn" onClick={() => setOpenSections({ lloc: !allOpen, contacts: !allOpen, schedule: !allOpen, hospitalitat: !allOpen, tecnic: !allOpen })}>
          {allOpen ? "Plega-ho tot" : "Desplega-ho tot"}
        </button>
      </div>
      {sections.map((s) => {
        const open = !!openSections[s.key];
        const complete = s.stats.filled >= s.stats.total; // 0/0: res a dir, complet
        return (
          <div key={s.key} className={"rs-fold" + (open ? " open" : "") + (complete ? " done" : "")}>
            <div
              className="rs-fold-head" role="button" tabIndex={0} aria-expanded={open}
              onClick={() => setOpenSections((p) => ({ ...p, [s.key]: !p[s.key] }))}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpenSections((p) => ({ ...p, [s.key]: !p[s.key] })); } }}
            >
              <span className="rs-fold-icon"><SectionIcon title={s.title} /></span>
              <span className="rs-fold-title">{s.title}</span>
              <span className={"rs-fold-badge" + (complete ? " done" : "")}>{complete ? "✓ complet" : `${s.stats.filled}/${s.stats.total}`}</span>
              <button type="button" className="rs-fold-save-btn" onClick={(e) => { e.stopPropagation(); goToNextSection(s.key); }}>Desa</button>
              <span className="rs-fold-chevron" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 6 15 12 9 18"></polyline></svg>
              </span>
            </div>
            {open && (
              <div className="rs-fold-body">
                <div className="rs-fold-toolbar"><SectionDefaultBtn section={s.key} /></div>
                {s.body}
                <AddRowBtn label={s.addLabel} onClick={() => add(s.key)} />
                {s.footer}
              </div>
            )}
          </div>
        );
      })}
      {/* Detalls: un apartat extra a baix de tot, opcional — no compta per
          completar el full de ruta. Es desa com llocNotes. */}
      <div className={"rs-fold rs-fold-extra" + (notesOpen ? " open" : "")}>
        <div className="rs-fold-head" role="button" tabIndex={0} aria-expanded={notesOpen}
          onClick={() => setNotesOpen((v) => !v)}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setNotesOpen((v) => !v); } }}>
          <span className="rs-fold-icon"><SectionIcon title="Detalls" /></span>
          <span className="rs-fold-title">Detalls</span>
          <span className="rs-fold-chevron" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 6 15 12 9 18"></polyline></svg>
          </span>
        </div>
        {notesOpen && (
          <div className="rs-fold-body">
            <LlocNotesField value={rsf.llocNotes || ""} onChange={(v) => setRsf((r) => ({ ...r, llocNotes: v }))} />
          </div>
        )}
      </div>
      {removeDialog}
    </div>
  );
}
