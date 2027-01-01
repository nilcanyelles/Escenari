import type { MetadataRoute } from "next";
import { SPLASH_BG } from "@/lib/splash";
import { BAR_COLOR } from "@/lib/theme";
import { paths } from "@/lib/paths";

// Fa que Escenari es pugui afegir a la pantalla d'inici del mòbil i s'obri com
// una aplicació: amb la seva icona i sense la barra del navegador.
// Comença a /resum, on va tothom en entrar (els músics hi passen de llarg cap a
// la seva àrea, i qui no té la sessió oberta, cap a l'entrada).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "Escenari", short_name: "Escenari", description: "Gestió d'actuacions musicals", lang: "ca",
    start_url: paths.entry, scope: "/", display: "standalone",
    background_color: SPLASH_BG.dark, theme_color: BAR_COLOR.dark,
    // El logotip deixa prou marge perquè Android el pugui retallar rodó.
    icons: (["any", "maskable"] as const).flatMap((purpose) => [192, 512].map((n) => ({
      src: `/app-icon/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose,
    }))),
  };
}
