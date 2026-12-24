import TripList from "@/components/TripList";
import { requireConcertAccess } from "@/lib/band-access";
import { getBandTrips } from "@/lib/trips-data";

// Viatges d'anada i tornada a la vista "dia de bolo". No surt a la pàgina
// pública de confirmació: cal sessió i accés al grup.
export default async function DiaTrips({ concertId, navApp }: { concertId: string; navApp?: string }) {
  const access = await requireConcertAccess(concertId);
  const data = await getBandTrips(access.bandId, access);
  const trips = data.trips.filter((t) => t.fromConcertId === concertId || t.toConcertId === concertId);
  if (!trips.length) return null;
  return (
    <div className="dia-card">
      <div className="dia-card-title">Viatges</div>
      <TripList trips={trips} data={data} navApp={navApp} gigId={concertId} />
    </div>
  );
}
