"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type TripEditor from "@/components/TripEditor";
import type { CarExtras } from "@/components/TripCard";
import TripList from "@/components/TripList";
import Icon from "@/components/Icon";
import { readNavAppCookie, type NavApp } from "@/lib/nav-app";
import { assignTransportAction, setHotelStayAction } from "@/app/(app)/rutes/actions";
import { type BandTrips, type Trip, type TripInput } from "@/lib/trips";

// Els trajectes d'un esdeveniment («list»), i l'editor que s'hi obre a sobre
// («editor»), a la pestanya Ubicacions de la seva pantalla, que hi afegeix el que es pot fer
// amb cada vehicle («car») i proposar-ne un («foot»). Tocant dos cops un viatge s'edita.
export function useGigTripList({ concertId, data: all, locked = false, car, foot }: {
  concertId: string; data: BandTrips;
  locked?: boolean; // només per mirar
  car?: CarExtras; foot?: ReactNode;
}): { trips: Trip[]; list: ReactNode; editor: ReactNode; edit: (id: string) => void; plan: () => void; opening: string } {
  const router = useRouter(), refresh = () => router.refresh();
  const [navApp, setNavApp] = useState<NavApp>("google");
  const [opening, setOpening] = useState(""); // viatge que s'està a punt d'editar
  const [editing, setEditing] = useState<{ View: typeof TripEditor; data: BandTrips; trip: TripInput } | null>(null);
  const [error, setError] = useState("");
  const canEdit = all.canEdit && !locked, data = canEdit === all.canEdit ? all : { ...all, canEdit };
  const trips = data.trips.filter((t) => t.fromConcertId === concertId || t.toConcertId === concertId);
  const routes = data.routes.filter((r) => trips.some((t) => t.routeId === r.id));
  const tours = data.tours.filter((t) => routes.some((r) => r.tourId === t.id));
  const part = [...routes.map((r) => `la ruta ${r.name}`), ...tours.map((t) => `la gira ${t.name}`)];

  useEffect(() => { setNavApp(readNavAppCookie()); }, []);

  // Aquí només hi ha un resum dels viatges: per editar-ne un, o afegir-ne un,
  // es demanen sencers, i així s'obre sempre l'última versió desada.
  async function open(key: string, make: (full: BandTrips, editor: typeof import("@/components/TripEditor")) => TripInput | null, gone: string) {
    if (opening) return;
    setOpening(key); setError("");
    try {
      const [m, r] = await Promise.all([import("@/components/TripEditor"), fetch(`/api/trips/${concertId}`)]);
      if (!r.ok) throw new Error(String(r.status));
      const full = (await r.json()) as BandTrips, trip = make(full, m);
      if (trip) setEditing({ View: m.default, data: full, trip });
      else { setError(gone); refresh(); }
    } catch { setError("No s'ha pogut obrir el viatge. Torna-ho a provar."); } finally { setOpening(""); }
  }
  const edit = (id: string) => open(id, (full) => full.trips.find((t) => t.id === id) || null, "Aquest viatge ja no existeix.");
  const plan = () => open("+anada", (full, m) => {
    const c = full.concerts.find((x) => x.id === concertId);
    return c ? m.newTripInput(full, { date: c.date, toConcertId: concertId }) : null;
  }, "No s'ha trobat el bolo.");
  // La nit a l'allotjament del full de ruta: es veu de seguida i es desa a part.
  const hotel = data.concerts.find((c) => c.id === concertId)?.hotel || null;
  const [stay, setStay] = useState<boolean | null>(null);
  const staying = stay ?? !!hotel?.stay;
  const shown = stay === null || !hotel ? data
    : { ...data, concerts: data.concerts.map((c) => (c.id === concertId && c.hotel ? { ...c, hotel: { ...c.hotel, stay } } : c)) };
  async function changeStay(on: boolean) {
    setStay(on); setError("");
    try {
      const r = await setHotelStayAction(concertId, on);
      if (r.error) { setStay(!on); setError(r.error); } else refresh();
    } catch { setStay(!on); setError("No s'ha pogut desar. Torna-ho a provar."); }
  }

  async function assign(t: Trip, name: string, value: string) {
    const r = await assignTransportAction(t.id, name, value);
    refresh();
    return r;
  }

  const list = (
    <div className="gig-trips">
      {part.length > 0 && <div className="t-dim trip-note">Forma part de {part.join(" i de ")}</div>}
      {error && <div className="trip-error" role="alert">{error}</div>}
      {trips.length === 0 && (canEdit
        ? <button type="button" className="trip-plan" disabled={!!opening} onClick={plan} data-help="viatge-programa">
            <Icon name="wheel" />
            {opening === "+anada" ? "Obrint…" : "Programa el viatge"}
          </button>
        : <div className="t-dim trip-none">No hi ha cap viatge programat.</div>)}
      <TripList trips={trips} data={shown} navApp={navApp} onEdit={canEdit ? (t) => edit(t.id) : undefined} opening={opening} tapEdit={canEdit} fold onAssign={canEdit ? assign : undefined}
        car={car} gigId={concertId} onStay={canEdit ? (_, on) => changeStay(on) : undefined} />
      {canEdit && hotel && !staying && (
        <div className="trip-add-modes">
          <button type="button" className="btn-outline trip-btn" onClick={() => changeStay(true)}>+ Es queden a dormir a l&apos;allotjament</button>
        </div>
      )}
      {foot}
    </div>
  );
  return { trips, list, editor: editing && <editing.View data={editing.data} initial={editing.trip} onClose={() => setEditing(null)} onSaved={(_, stay) => { if (!stay) setEditing(null); refresh(); }} />, edit, plan, opening };
}
