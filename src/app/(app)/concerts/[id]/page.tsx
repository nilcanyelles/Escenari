import EventPage from "@/components/event/EventPage";
import { toEventArea } from "@/lib/my-groups-data";

export const dynamic = "force-dynamic";

// La pantalla d'un esdeveniment, quan s'hi entra per un enllaç o es torna a
// carregar. Des d'una altra pantalla s'obre per sobre seu (@modal).
export default async function ConcertPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await toEventArea(id, "manager");
  return <EventPage id={id} base="" />;
}
