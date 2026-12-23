import type { Metadata, Viewport } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { caES } from "@clerk/localizations";
import { getCustomInstruments } from "@/lib/custom-instruments";
import { resetCustomInstruments } from "@/lib/tags";
import InstrumentRegistry from "@/components/InstrumentRegistry";
import NoPageZoom from "@/components/NoPageZoom";
import ThemeSync from "@/components/ThemeSync";
import { ALWAYS_DARK, THEME_COOKIE, type Theme } from "@/lib/theme";
import "../../style.css";

export const metadata: Metadata = {
  title: "Escenari",
  description: "Gestió d'actuacions musicals",
};

// Pantalla fixa al mòbil, com una app: sense ampliar amb dos dits ni en tocar
// un camp d'un formulari.
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Instruments personalitzats: només els del compte que fa la petició. Es
  // buida el registre abans d'omplir-lo (resetCustomInstruments) perquè un
  // procés Node reutilitzat entre peticions (habitual a producció) no hi
  // deixi acumulats els d'un compte d'una petició anterior.
  const { userId } = await auth();
  const customInstruments = await getCustomInstruments(userId);
  resetCustomInstruments(customInstruments);
  const theme: Theme = (await cookies()).get(THEME_COOKIE)?.value === "light" ? "light" : "dark";
  return (
    <ClerkProvider localization={caES}>
      <html lang="ca" data-theme={theme === "light" ? "light" : undefined} suppressHydrationWarning>
        <head>
          {/* Abans de pintar res: les pantalles sempre fosques no fan servir el mode clar. */}
          {theme === "light" && (
            <script dangerouslySetInnerHTML={{ __html: `if(${ALWAYS_DARK}.test(location.pathname))document.documentElement.removeAttribute("data-theme")` }} />
          )}
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
          <link
            rel="stylesheet"
            href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap"
          />
        </head>
        <body>
          <NoPageZoom />
          <ThemeSync theme={theme} />
          <InstrumentRegistry items={customInstruments} />
          {children}
        </body>
      </html>
    </ClerkProvider>
  );
}
