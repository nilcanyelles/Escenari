import EventPage from "@/components/event/EventPage";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

// Oberta des d'una altra pantalla de l'app: es posa a sobre i, en tornar, la de
// sota és tal com estava.
export default async function EventModal({ params }: Props) {
  return <EventPage code={(await params).id} modal />;
}
