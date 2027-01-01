import { redirect } from "next/navigation";
import { getProfile } from "@/lib/current-user";
import { paths } from "@/lib/paths";

export const dynamic = "force-dynamic";

// L'enllaç d'una tasca de l'ajuda que es fa des de qualsevol pantalla amb
// capçalera (les del menú del compte: helpLink a lib/help.ts, i el connector
// de la IA): porta a l'entrada de l'app i hi comença la guia
// (?ajuda=). Fora d'(app), perquè allà, a qui no té compte o nom d'usuari, se li
// perdria el ?ajuda=. Les regles són les de requireAccount.
export default async function HelpLinkPage({ searchParams }: { searchParams: Promise<{ tasca?: string }> }) {
  const { tasca } = await searchParams;
  const qs = tasca ? `?ajuda=${encodeURIComponent(tasca)}` : "";
  const profile = await getProfile();
  if (!profile) redirect(paths.onboarding());
  if (!profile.username) redirect(paths.username);
  redirect(paths.entry + qs);
}
