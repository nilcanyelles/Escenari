import TripCard from "@/components/TripCard";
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
      {trips.map((t) => <TripCard key={t.id} trip={t} concerts={data.concerts} everyone={data.people} myName={data.myName} canEdit={data.canEdit} navApp={navApp} allTrips={data.trips} />)}
    </div>
  );
}
