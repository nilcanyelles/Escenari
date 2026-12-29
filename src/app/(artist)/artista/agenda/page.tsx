import { redirect } from "next/navigation";

// El calendari encara no es pot obrir: els enllaços antics van a la llista.
export default function AgendaPage() {
  redirect("/artista/concerts");
}
