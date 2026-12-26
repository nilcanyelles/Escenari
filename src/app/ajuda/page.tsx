import { redirect } from "next/navigation";
import { getProfile, hasBandMembership } from "@/lib/current-user";
import { getBands } from "@/lib/data";
import { getViewMode } from "@/lib/view-mode";

export const dynamic = "force-dynamic";

// L'enllaç d'una tasca de l'ajuda que es fa des de qualsevol pantalla amb
// capçalera (les del menú del compte: helpLink a lib/help.ts, i el connector
// de la IA): porta a l'inici de la vista de qui l'obre i hi comença la guia
// (?ajuda=). Fora dels grups (app) i (artist), perquè les seves redireccions
// perdrien el ?ajuda=. Les regles són les de requireManager / requireArtist.
export default async function HelpLinkPage({ searchParams }: { searchParams: Promise<{ tasca?: string }> }) {
  const { tasca } = await searchParams;
  const qs = tasca ? `?ajuda=${encodeURIComponent(tasca)}` : "";
  const profile = await getProfile();
  if (!profile) redirect("/onboarding");
  if (!profile.username) redirect("/escull-usuari");
  const musician = profile.role !== "manager" || !profile.workspaceId
    || ((await getViewMode()) === "artist" && (await hasBandMembership(profile.clerkUserId)));
  if (musician) redirect("/artista/perfil" + qs);
  const bands = await getBands(profile.workspaceId!);
  redirect((bands.length === 1 ? "/grup" : "/agenda") + qs);
}
