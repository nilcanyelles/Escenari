import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// El formulari només s'obre des de l'app (@modal): qui torna a carregar la pàgina
// és a la pantalla de l'esdeveniment, amb el llapis a mà.
export default async function ConcertFormPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/concerts/${(await params).id}`);
}
