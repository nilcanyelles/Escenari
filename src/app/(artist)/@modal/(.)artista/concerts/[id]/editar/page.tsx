import RouteModalShell from "@/components/RouteModalShell";
import ArtistConcertDetailContent from "@/app/(artist)/artista/concerts/[id]/ArtistConcertDetailContent";

export const dynamic = "force-dynamic";

// El formulari de l'esdeveniment: el llapis de la pantalla, o un d'acabat de crear.
export default async function ArtistConcertFormModal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RouteModalShell at={`/artista/concerts/${id}/editar`}><ArtistConcertDetailContent id={id} /></RouteModalShell>;
}
