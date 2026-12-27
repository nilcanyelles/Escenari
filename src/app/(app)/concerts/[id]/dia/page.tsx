import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// Els enllaços antics al dia del bolo porten a la pantalla de l'esdeveniment.
export default async function DiaPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/concerts/${(await params).id}`);
}
