import type { Metadata, Viewport } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { caES } from "@clerk/localizations";
import { getCustomInstruments } from "@/lib/custom-instruments";
import { resetCustomInstruments } from "@/lib/tags";
import InstrumentRegistry from "@/components/InstrumentRegistry";
import Motion from "@/components/Motion";
import NoPageZoom from "@/components/NoPageZoom";
import ThemeSync from "@/components/ThemeSync";
import { BAR_COLOR, THEME_COOKIE, type Theme } from "@/lib/theme";
import { ALWAYS_DARK } from "@/lib/paths";
import { STARTUP, startupFile } from "@/lib/splash";
import "../../style.css";

const savedTheme = async (): Promise<Theme> => ((await cookies()).get(THEME_COOKIE)?.value === "light" ? "light" : "dark");

// A la pantalla d'inici del mòbil, com una aplicació (vegeu manifest.ts). La
// barra d'estat de l'iPhone és negra en mode fosc i blanca en mode clar.
export async function generateMetadata(): Promise<Metadata> {
  const theme = await savedTheme();
  return {
    title: { default: "Escenari", template: "%s · Escenari" }, // el nom de cada pantalla: lib/titles.ts
    description: "Gestió d'actuacions musicals",
    appleWebApp: { capable: true, title: "Escenari", statusBarStyle: theme === "light" ? "default" : "black", startupImage: STARTUP.map((s) => ({ url: startupFile(s, theme), media: s.media })) },
    other: { "apple-mobile-web-app-capable": "yes" },
  };
}

// Pantalla fixa al mòbil, com una app: sense ampliar amb dos dits ni en tocar
// un camp d'un formulari.
export async function generateViewport(): Promise<Viewport> {
  return {
    width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: "cover",
    themeColor: BAR_COLOR[await savedTheme()],
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Instruments personalitzats: només els del compte que fa la petició. Es
  // buida el registre abans d'omplir-lo (resetCustomInstruments) perquè un
  // procés Node reutilitzat entre peticions (habitual a producció) no hi
  // deixi acumulats els d'un compte d'una petició anterior.
  const { userId } = await auth();
  const customInstruments = await getCustomInstruments(userId);
  resetCustomInstruments(customInstruments);
  const theme = await savedTheme();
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
          <Motion />
          <ThemeSync theme={theme} />
          <InstrumentRegistry items={customInstruments} />
          {children}
          {/* LLM Manager feedback mode: a small Feedback button, clients sign in through their portal */}
          <script dangerouslySetInnerHTML={{ __html: `(function(){try{var k="lm_fb",m=location.hash.match(/lm_fb=([\\w.-]+)/);if(m){sessionStorage.setItem(k,m[1]);localStorage.setItem(k,m[1]);history.replaceState(history.state,"",location.pathname+location.search)}}catch(e){}var s=document.createElement("script");s.src="https://adriallm.com/widget.js";s.async=true;document.head.appendChild(s)})();` }} />
        </body>
      </html>
    </ClerkProvider>
  );
}
