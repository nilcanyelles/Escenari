import { cookies } from "next/headers";
import { isActingUser } from "./acting-user";

export const VIEW_COOKIE = "escenari_view";

// Un gestor que també toca en algun grup veu unes pantalles o les altres segons el
// grup que té obert. AppShell ho apunta en una cookie, perquè la cerca sàpiga en
// quina és. Els que només gestionen, o només toquen, no en fan cap ús.
export async function getViewMode(): Promise<"manager" | "artist" | null> {
  // Una crida del connector (lib/acting-user) porta les cookies d'OpenAI o
  // Anthropic, no les de l'usuari: no n'hi ha cap a llegir.
  if (isActingUser()) return null;
  const store = await cookies();
  const v = store.get(VIEW_COOKIE)?.value;
  return v === "manager" || v === "artist" ? v : null;
}
