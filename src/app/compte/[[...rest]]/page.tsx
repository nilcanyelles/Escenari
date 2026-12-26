import type { Metadata } from "next";
import { UserProfile } from "@clerk/nextjs";
import { getProfile } from "@/lib/current-user";
import { getViewMode } from "@/lib/view-mode";
import { clerkAppearance } from "@/lib/clerk-appearance";
import BackLink from "@/components/BackLink";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "El teu compte · Escenari" };

// El compte de Clerk de qui ha entrat: correu, Google, contrasenya i sessions
// oberts. «Canvia la contrasenya» del menú del perfil porta a /compte/security.
// Fora dels grups (app) i (artist) perquè la fan servir totes dues vistes;
// Clerk la protegeix (src/middleware.ts: no és pública).
export default async function AccountPage() {
  const [profile, view] = await Promise.all([getProfile(), getViewMode()]);
  // Torna al perfil de la vista on era: un gestor que ha triat la de músic, al de músic.
  const back = !profile ? "/" : profile.role === "manager" && profile.workspaceId && view !== "artist" ? "/perfil" : "/artista/perfil";
  return (
    <div className="pf-screen compte-page">
      <div className="pf-container compte-container">
        <BackLink href={back}>Perfil</BackLink>
        <UserProfile path="/compte" routing="path" appearance={APPEARANCE} />
      </div>
    </div>
  );
}

// Sense «Elimina compte»: esborrar el compte de Clerk deixaria el perfil, els
// grups i l'agència d'Escenari sense ningú que hi pugui entrar. Qui vulgui
// marxar-ne ho demana i es fa des d'Escenari.
const APPEARANCE = {
  ...clerkAppearance,
  elements: { ...clerkAppearance.elements, profileSection__danger: { display: "none" } },
};
