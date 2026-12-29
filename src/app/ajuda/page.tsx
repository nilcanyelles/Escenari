import { redirect } from "next/navigation";
import { getProfile } from "@/lib/current-user";

export const dynamic = "force-dynamic";

// L'enllaç d'una tasca de l'ajuda que es fa des de qualsevol pantalla amb
// capçalera (les del menú del compte: helpLink a lib/help.ts, i el connector
// de la IA): porta al perfil de qui l'obre i hi comença la guia
// (?ajuda=). Fora dels grups (app) i (artist), perquè les seves redireccions
// perdrien el ?ajuda=. Les regles són les de requireManager / requireArtist.
export default async function HelpLinkPage({ searchParams }: { searchParams: Promise<{ tasca?: string }> }) {
  const { tasca } = await searchParams;
  const qs = tasca ? `?ajuda=${encodeURIComponent(tasca)}` : "";
  const profile = await getProfile();
  if (!profile) redirect("/onboarding");
  if (!profile.username) redirect("/escull-usuari");
  redirect((profile.role === "manager" && profile.workspaceId ? "/perfil" : "/artista/perfil") + qs);
}
