// Torna a fer les imatges d'obertura de l'iPhone i l'iPad (public/arrencada), amb el mateix
// dibuix que la pantalla d'obertura (src/lib/splash.ts). Només cal si canvia el logo:
//   node scripts/arrencada.mjs
import { mkdirSync } from "node:fs";
import sharp from "sharp";
import { load } from "../tests/support/app.mjs";
const { SPLASH_ART, SPLASH_BG, STARTUP, startupFile } = await load("lib/splash.ts");
mkdirSync("public/arrencada", { recursive: true });
for (const theme of ["dark", "light"]) for (const s of STARTUP) {
  const width = 176 * s.k, art = await sharp(Buffer.from(SPLASH_ART.replace(/class="brill" opacity="[^"]*"/g, theme === "light" ? 'opacity="0"' : "$&").replace("<svg ", `<svg width="${width}" height="${Math.round(width * 640 / 706)}" `))).png().toBuffer();
  await sharp({ create: { width: s.w, height: s.h, channels: 3, background: SPLASH_BG[theme] } })
    .composite([{ input: art, left: Math.round((s.w - width) / 2), top: Math.round(s.h / 2 - 80 * s.k) }])
    .png({ palette: true, colours: 200, compressionLevel: 9 }).toFile("public" + startupFile(s, theme));
}
