import EventPage from "@/components/event/EventPage";

export const dynamic = "force-dynamic";

// La pantalla d'un esdeveniment, quan s'hi entra per un enllaç o es torna a
// carregar. Des d'una altra pantalla s'obre per sobre seu (@modal).
export default async function ArtistConcertPage({ params }: { params: Promise<{ id: string }> }) {
  return <EventPage id={(await params).id} base="/artista" />;
}
