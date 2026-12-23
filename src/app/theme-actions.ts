"use server";

import { cookies } from "next/headers";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

// Des del servidor perquè Safari esborra als 7 dies les galetes que posa la pàgina.
export async function setThemeAction(theme: Theme): Promise<void> {
  (await cookies()).set(THEME_COOKIE, theme === "light" ? "light" : "dark", {
    path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax",
  });
}
