import { redirect } from "next/navigation";
import { getProfile } from "@/lib/current-user";
import ChooseUsernameForm from "./ChooseUsernameForm";
import { paths } from "@/lib/paths";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tria el teu usuari" };

// Pantalla de pas per a comptes creats abans que el nom d'usuari (@...)
// existís: requireManager/requireArtist hi redirigeixen qui encara no en
// té, i no deixa continuar fins que en tria un de disponible.
export default async function ChooseUsernamePage() {
  const profile = await getProfile();
  if (!profile) redirect(paths.onboarding());
  if (profile.username) redirect(profile.role === "artist" ? paths.entry : paths.entry);

  return (
    <div className="onboarding-screen">
      <div className="login-glow"></div>
      <img className="login-bg-logo" src="/logo-escenari.png" alt="" />
      <ChooseUsernameForm name={profile.name} role={profile.role} />
    </div>
  );
}
