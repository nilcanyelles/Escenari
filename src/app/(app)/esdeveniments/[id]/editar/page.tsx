import { redirect } from "next/navigation";
import { paths } from "@/lib/paths";

export const dynamic = "force-dynamic";

// El formulari només s'obre des de l'app (@modal): qui torna a carregar la pàgina
// és a la pantalla de l'esdeveniment, on amb dos tocs s'edita.
export default async function ConcertFormPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(paths.event((await params).id));
}
