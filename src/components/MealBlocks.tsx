"use client";

import { useRef, useState } from "react";
import { useDraftCommit } from "@/lib/draft-field";
import ConfirmDialog from "@/components/ConfirmDialog";
import FoldCard from "@/components/FoldCard";
import Icon from "@/components/Icon";
import { ArrangedByToggle, CheckedAddressField, HospRow, MapsCheckButton, TimePairInput, type VenueResult } from "@/components/RouteSheetFields";
import type { ReadMapsLink } from "@/components/useMapsLink";
import usePhone from "@/components/usePhone";
import { filledMeals, MEAL_HOURS, MEAL_NAMES, MEALS, mealTime, newMeal, patchOwned, phaseLeft, servedMeals, type MealKind, type MealPlace } from "@/lib/meals";
import type { HospitalitatItem, ScheduleItem } from "@/lib/route-sheet";

export type MealContext = {
  schedule: ScheduleItem[];
  onTime: (meal: MealKind, time: string) => void; // l'inici de la fase d'Horaris
  onMeals?: (before: MealPlace[], after: MealPlace[]) => void; // l'àpat d'un restaurant surt als horaris (vegeu withMealPhases)
  canTime?: boolean; // un promotor sense accés a Horaris veu l'hora i no la canvia
  promoter?: boolean; // el que porta el grup, només el nom
  arrival?: boolean; // cap «Arribada» als horaris: cada àpat pot comptar-hi o no
  addressSearchAction: (query: string) => Promise<VenueResult[]>;
  mapsLinkAction?: ReadMapsLink;
};

// La fila de Dietes, amb els restaurants a sota quan n'hi ha. La fan servir igual
// la fitxa i el formulari del promotor.
export function DietesRow({ ctx, item, onChange, ...row }: Parameters<typeof HospRow>[0] & { ctx: MealContext }) {
  const meals = item.meals || [];
  const update = (patch: Partial<HospitalitatItem>) => {
    const before = servedMeals(item), after = servedMeals({ ...item, ...patch }), kinds = (list: MealPlace[]) => list.map((m) => m.meal || "").sort().join();
    onChange(patch);
    if (ctx.canTime !== false && kinds(before) !== kinds(after)) ctx.onMeals?.(before, after);
  };
  const change = (patch: Partial<HospitalitatItem>) => {
    const kept = patch.included === true && item.included !== true ? filledMeals(meals) : meals;
    update(kept.length < meals.length ? { ...patch, meals: kept } : patch);
  };
  // El promotor no pot treure una fila que té restaurants del grup.
  const locked = ctx.promoter && meals.some((m) => m.arrangedBy === "grup");
  return (
    <HospRow {...row} item={item} onChange={change} locked={locked}>
      {item.included === true && (
        <div className="rs-meals">
          {meals.map((m) => (
            <MealCard key={m.id} meal={m} ctx={ctx} used={meals.flatMap((x) => (x.meal && x.id !== m.id ? [x.meal] : []))}
              onChange={(patch) => update({ meals: meals.map((x) => (x.id === m.id ? patchOwned(x, patch) : x)) })}
              onRemove={() => update({ meals: meals.filter((x) => x.id !== m.id) })} />
          ))}
          {meals.length < MEALS.length && (
            <button type="button" className="rs-meal-add" onClick={() => update({ meals: [...meals, newMeal(ctx.schedule, meals)] })}><span aria-hidden="true">+</span> Afegir restaurant</button>
          )}
        </div>
      )}
    </HospRow>
  );
}

function MealCard({ meal: m, ctx, used, onChange, onRemove }: { meal: MealPlace; ctx: MealContext; used: MealKind[]; onChange: (patch: Partial<MealPlace>) => void; onRemove: () => void }) {
  const [asking, setAsking] = useState(false);
  const name = m.meal ? MEAL_NAMES[m.meal] : "Restaurant", place = m.value.trim();
  const restricted = !!ctx.promoter && m.arrangedBy === "grup", left = phaseLeft(ctx.schedule, m.meal);
  const checked = !!m.asText || (!!(m.location || "").trim() && typeof m.lat === "number" && typeof m.lon === "number");
  return (<>
    <FoldCard id={m.id} icon={<Icon name="utensils" />} title={name} label={place ? `${name}: ${place}` : name} done={!!place}
      line={[mealTime(ctx.schedule, m.meal), place || "Encara per decidir"]} warn={place && !restricted && !checked ? "L'adreça no està comprovada" : undefined}
      tools={!restricted && <button type="button" className="rs-param-btn danger" aria-label={`Elimina el restaurant${m.meal ? ` del ${name.toLowerCase()}` : ""}`} title="Elimina el restaurant" onClick={() => (place ? setAsking(true) : onRemove())}><Icon name="trash" size={15} /></button>}>
      <MealFields meal={m} ctx={ctx} used={used} onChange={onChange} />
    </FoldCard>
      {asking && (
        <ConfirmDialog title="Eliminar el restaurant" confirmLabel="Eliminar el restaurant"
          message={<>S&apos;esborrarà «{place}».{left ? ` La fase «${left}» dels horaris es queda com està.` : ""}</>}
          onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); onRemove(); }} />
      )}
  </>);
}

// Els camps d'un restaurant. També surten a la pantalla de l'esdeveniment, per
// afegir-ne un sense obrir el formulari.
export function MealFields({ meal: m, ctx, used, onChange }: { meal: MealPlace; ctx: MealContext; used: MealKind[]; onChange: (patch: Partial<MealPlace>) => void }) {
  const name = m.meal ? MEAL_NAMES[m.meal] : "Restaurant", place = m.value.trim(), address = (m.location || "").trim();
  const time = mealTime(ctx.schedule, m.meal), arrival = !!ctx.arrival && !!time;
  const by = <div className="cd-f"><span className="cd-flabel">A càrrec de</span><div className="rs-hotel-ctl"><ArrangedByToggle value={m.arrangedBy} onChange={(v) => onChange({ arrangedBy: v })} /></div></div>;
  if (ctx.promoter && m.arrangedBy === "grup") return (
    <div className="rs-hotel-fields">
      <div className="cd-f wide"><span className="cd-flabel">Lloc</span><div className="rs-hotel-ctl">{place || "Encara per decidir"}</div></div>
      {by}
    </div>
  );
  return (
    <div className="rs-hotel-fields">
      <div className="cd-f wide">
        <span className="cd-flabel">Lloc</span>
        <CheckedAddressField
          value={m.value} verified={!!address && typeof m.lat === "number" && typeof m.lon === "number"} label="Restaurant, adreça o text"
          searchAction={ctx.addressSearchAction} linkAction={ctx.mapsLinkAction}
          okText={address && address !== place ? `Adreça comprovada: ${address}` : "Adreça comprovada"}
          onText={(v) => onChange({ value: v, location: undefined, lat: undefined, lon: undefined, placeId: undefined, ...(v.trim() ? {} : { asText: undefined }) })}
          onPick={(p) => onChange({ value: (p.name || "").trim() || p.address, location: p.address, lat: p.lat, lon: p.lon, placeId: p.placeId, asText: undefined })}
          asText={!!m.asText} onAsText={() => onChange({ asText: true })}
          after={m.asText ? undefined : <MapsCheckButton query={address || place} at={address ? m : null} />}
        />
      </div>
      <div className="cd-f wide">
        <span className="cd-flabel">Àpat</span>
        <div className="rs-hotel-ctl rs-meal-kinds">
          {MEALS.map((k) => (
            <button key={k} type="button" className={"rs-arranged-btn" + (m.meal === k ? " active" : "")} aria-pressed={m.meal === k} disabled={used.includes(k)}
              title={used.includes(k) ? "Aquest àpat ja té restaurant" : undefined} onClick={() => onChange({ meal: m.meal === k ? undefined : k })}>{MEAL_NAMES[k]}</button>
          ))}
        </div>
      </div>
      <div className={"cd-f" + (arrival ? " wide" : "")}>
        <span className="cd-flabel">Hora</span>
        <div className="rs-hotel-ctl">
          {!m.meal ? <span className="rs-meal-wait">Tria l&apos;àpat</span>
            : ctx.canTime === false ? <span className="rs-meal-wait">{time || "Encara per decidir"}</span>
            : <MealTime key={m.meal} name={name} suggest={MEAL_HOURS[m.meal]} value={time} onChange={(v) => ctx.onTime(m.meal!, v)} />}
          {arrival && (
            <button type="button" className={"rs-meal-arrival" + (m.noArrival ? "" : " on")} aria-pressed={!m.noArrival}
              title={m.noArrival ? "L'hora d'arribada surt de la primera altra cosa dels horaris" : "Si és el primer dels horaris, s'hi arriba abans d'aquest àpat"}
              onClick={() => onChange({ noArrival: m.noArrival ? undefined : true })}><Icon name={m.noArrival ? "x" : "check"} /> Compta per a l&apos;arribada</button>
          )}
        </div>
      </div>
      {by}
    </div>
  );
}

// L'hora d'un àpat. A l'ordinador es desa en sortir de la casella: mentre
// s'escriu, encara no se sap a quin lloc dels horaris va la fase.
function MealTime({ name, value, suggest, onChange }: { name: string; value: string; suggest: string; onChange: (v: string) => void }) {
  const phone = usePhone();
  const [draft, setDraft] = useState<string | null>(null), box = useRef<HTMLInputElement>(null);
  const done = () => { if (draft !== null && draft !== value) onChange(draft); setDraft(null); };
  useDraftCommit(box, done);
  if (phone) return <TimePairInput title={`Hora: ${name.toLowerCase()}`} suggest={suggest} value={value} onChange={onChange} />;
  return (
    <div className="rs-time-pair">
      <input ref={box} data-draft="" type="time" className="field-input rs-time-box" title={`Hora: ${name.toLowerCase()}`} aria-label={`Hora: ${name.toLowerCase()}`} value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === "Enter") done(); }} />
    </div>
  );
}
