import RouteModalShell from "@/components/RouteModalShell";
import ConcertDetailContent from "@/app/(app)/concerts/[id]/ConcertDetailContent";

export const dynamic = "force-dynamic";

// El formulari de l'esdeveniment: s'hi va mantenint premut un bloc de la seva pantalla.
export default async function ConcertFormModal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RouteModalShell at={`/concerts/${id}/editar`}><ConcertDetailContent id={id} /></RouteModalShell>;
}
