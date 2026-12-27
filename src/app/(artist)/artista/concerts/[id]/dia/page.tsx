import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// Els enllaços antics al dia del bolo porten a la pantalla de l'esdeveniment.
export default async function ArtistDiaPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/artista/concerts/${(await params).id}`);
}
