import { redirect } from "next/navigation";
import { currentUser } from "@clerk/nextjs/server";
import { getProfile } from "@/lib/current-user";
import { joinGroupAt, sameName } from "@/lib/join-band";
import OnboardingFlow from "./OnboardingFlow";
import { moved, paths } from "@/lib/paths";

export const dynamic = "force-dynamic";
export const metadata = { title: "Crea el perfil" };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const nextRaw = Array.isArray(sp.next) ? sp.next[0] : sp.next;
  // Només rutes internes (p. ex. l'enllaç d'un grup, per entrar-hi un cop creat el perfil); si és una d'abans, la d'ara.
  const [path, query] = (nextRaw || "").split("?");
  const next = nextRaw && nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? moved(path, query ? "?" + query : "") || nextRaw : undefined;

  const profile = await getProfile();
  if (profile) redirect(next || paths.entry);

  const user = await currentUser();
  if (!user) redirect(paths.signIn());
  const own = [user.firstName, user.lastName].filter(Boolean).join(" ");
  // Des de l'enllaç d'un grup: si és el d'una persona, ja se sap com es diu i què hi fa (si el compte no diu una altra cosa).
  const [, invite, code] = (next || "").split("?")[0].match(/^\/(invitacio|uneix-te)\/([^/]+)$/) || [];
  const link = invite && (await joinGroupAt(invite === "invitacio" ? { token: decodeURIComponent(code) } : { code: decodeURIComponent(code) }));
  const his = link && link.open && (!own || sameName(own, link.name)) ? link : null;
  const invited = invite ? { name: his?.name || "", does: his?.does || [], crew: !!his?.crew } : undefined;
  const defaultName = own || invited?.name || user.username || "";

  return (
    <div className="onboarding-screen">
      <div className="login-glow"></div>
      <img className="login-bg-logo" src="/logo-escenari.png" alt="" />
      <OnboardingFlow defaultName={defaultName} next={next} invited={invited} />
    </div>
  );
}
