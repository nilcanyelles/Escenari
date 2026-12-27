import EventPage from "@/components/event/EventPage";

export const dynamic = "force-dynamic";

// Oberta des d'una altra pantalla de l'app: es posa a sobre i, en tornar, la de
// sota és tal com estava.
export default async function ArtistConcertModal({ params }: { params: Promise<{ id: string }> }) {
  return <EventPage id={(await params).id} base="/artista" modal />;
}
