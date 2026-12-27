import RouteModalShell from "@/components/RouteModalShell";
import ConcertDetailContent from "@/app/(app)/concerts/[id]/ConcertDetailContent";

export const dynamic = "force-dynamic";

// El formulari de l'esdeveniment: el llapis de la pantalla, o un d'acabat de crear.
export default async function ConcertFormModal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RouteModalShell at={`/concerts/${id}/editar`}><ConcertDetailContent id={id} /></RouteModalShell>;
}
