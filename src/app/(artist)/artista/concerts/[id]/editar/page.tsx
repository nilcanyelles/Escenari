import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// El formulari només s'obre des de l'app (@modal): qui torna a carregar la pàgina
// és a la pantalla de l'esdeveniment, on mantenint premut s'edita.
export default async function ArtistConcertFormPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/artista/concerts/${(await params).id}`);
}
