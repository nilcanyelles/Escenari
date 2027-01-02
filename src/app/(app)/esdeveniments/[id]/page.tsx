import EventPage from "@/components/event/EventPage";
import { eventWindow } from "@/lib/event-data";
import { findId } from "@/lib/find-id";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };
export const generateMetadata = async ({ params }: Props) => ({ title: await eventWindow(await findId("concerts", (await params).id)) });

// La pantalla d'un esdeveniment, quan s'hi entra per un enllaç o es torna a
// carregar. Des d'una altra pantalla s'obre per sobre seu (@modal).
export default async function EventRoute({ params }: Props) {
  return <EventPage code={(await params).id} />;
}
