"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import SaveChangesDialog from "@/components/SaveChangesDialog";
import Sheet from "@/components/Sheet";
import { MealFields } from "@/components/MealBlocks";
import { HotelFields } from "@/components/RouteSheetFields";
import type { EventCtx } from "@/components/event/EventScreen";
import { addHospitalityAction, addressFromMapsLinkAction, searchVenuesAction } from "@/app/(app)/concerts/actions";
import { sheetOf } from "@/lib/event-screen";
import { hotelRow } from "@/lib/hospitality";
import { mealTime, newMeal, withMealPhases, withMealTime, dietesIndex, type MealKind } from "@/lib/meals";
import type { HospitalitatItem } from "@/lib/route-sheet";
import { normalize } from "@/lib/text";
import { isTime } from "@/lib/wheel";

// Afegir un restaurant o l'allotjament sense sortir de la pantalla: els mateixos
// camps que a Hospitalitat, al formulari, i es desa de seguida.
export default function AddCare({ ctx, what, onClose }: { ctx: EventCtx; what: "meal" | "hotel"; onClose: () => void }) {
  const { data: { concert: c, band }, done } = ctx, router = useRouter(), exact = c.exactTime || "";
  const [first] = useState(() => {
    const rs = sheetOf(c), row = rs.hospitalitat[dietesIndex(rs.hospitalitat)];
    const there = row?.included === true ? (row.meals || []).filter((m) => m.value.trim()) : [];
    const hotel: HospitalitatItem = { label: "Allotjament", value: "", ...hotelRow(rs), included: true };
    return { rs, used: there.flatMap((m) => (m.meal ? [m.meal] : [])), draft: { meal: newMeal(rs.schedule, there), schedule: rs.schedule, timed: undefined as MealKind | undefined, hotel } };
  });
  const [draft, setDraft] = useState(first.draft), { meal, schedule, hotel } = draft;
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const isMeal = what === "meal", ok = !!(isMeal ? meal.value : hotel.value).trim(), changed = JSON.stringify(draft) !== JSON.stringify(first.draft);

  async function save() {
    if (busy) return;
    if (!ok) { setAsking(false); setError(isMeal ? "Falta dir on es menja." : "Falta dir on es dorm."); return; }
    setBusy(true); setError("");
    const r = await addHospitalityAction(c.id, isMeal ? { meal, ...(meal.meal && draft.timed === meal.meal ? { time: mealTime(schedule, meal.meal) } : {}) } : { hotel }).catch(() => ({ error: "No s'ha pogut desar. Torna-ho a provar." }));
    setBusy(false); setAsking(false);
    if (r.error) { setError(r.error); return; }
    done(isMeal ? "Restaurant afegit." : "Allotjament afegit.");
    router.refresh();
    onClose();
  }
  // Esc amb la pregunta oberta és quedar-s'hi.
  const close = () => { if (busy) return; if (asking) setAsking(false); else if (changed) setAsking(true); else onClose(); };
  const search = { addressSearchAction: searchVenuesAction, mapsLinkAction: addressFromMapsLinkAction };
  return (
    <Sheet alone tall title={isMeal ? "Afegir restaurant" : "Afegir allotjament"} onClose={close}>
      <form className="es-in es-care rs-meal" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {isMeal ? (
          <MealFields meal={meal} used={first.used} onChange={(patch) => setDraft((d) => { const next = { ...d.meal, ...patch }; return { ...d, meal: next, schedule: withMealPhases(d.schedule, [d.meal], [next], exact) }; })} ctx={{
            ...search, schedule, onTime: (k, time) => setDraft((d) => ({ ...d, timed: k, schedule: withMealTime(d.schedule, k, time, exact) })),
            arrival: !schedule.some((p) => normalize(p.phase || "").trim() === "arribada" && isTime(p.start)),
          }} />
        ) : <HotelFields {...search} item={hotel} vehicles={band?.vehicles || []} onUpdate={(patch) => setDraft((d) => ({ ...d, hotel: { ...d.hotel, ...patch } }))} />}
        {error && <div className="sh-error" role="alert">{error}</div>}
        <div className="es-foot"><button type="button" className="es-btn" disabled={busy} onClick={close}>Cancel·la</button><button type="submit" className="es-btn main" disabled={!ok || busy}>{busy ? "Desant…" : "Desa"}</button></div>
      </form>
      {asking && <SaveChangesDialog busy={busy} onSave={save} onDiscard={onClose} onStay={() => setAsking(false)} />}
    </Sheet>
  );
}
