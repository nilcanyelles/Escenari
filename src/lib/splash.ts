import { THEME_COOKIE, type Theme } from "./theme";
import { paths } from "./paths";

// La pantalla d'obertura: el logo i el nom, amb el focus que s'apaga i s'encén, mentre l'app arriba del
// servidor. És una pàgina sencera i petita, sense res a baixar: la dona /sw.js a l'instant (o
// /resum, si encara no hi és) i ella mateixa obre l'app a sobre. En passar de pantalla no surt mai.
// Dins de l'app, el mateix dibuix surt en canviar de grup (components/shell/GroupSplash.tsx).
// Les imatges fixes que ensenya l'iPhone abans (public/arrencada) es fan amb scripts/arrencada.mjs.

/** El color de fons de l'app (--bg), perquè en obrir-se no es noti el canvi. */
export const SPLASH_BG: Record<Theme, string> = { dark: "#0a1018", light: "#f4f4f8" };
export const OPENED = "obert"; // «/resum?obert»: la pantalla d'obertura ja hi és

const LETTERS = ["M50 4H4V66H50M4 35H45", "M50 14C44 7 37 4 28 4C14 4 6 11 6 20C6 41 52 29 52 50C52 60 42 66 28 66C18 66 9 62 4 54", "M60 15A31 31 0 1 0 60 55", "M50 4H4V66H50M4 35H45", "M4 70V7L52 63V0", "M2 70L31 5L60 70M12 48H50", "M4 70V4H27A17 17 0 0 1 27 38H4M27 38L48 70", "M4 0V70"];
// Cada lletra, d'un to entre el lila i el blau del logo.
const tint = (t: number) => "#" + [[122, 69], [112, 166], [255, 255]].map(([a, b]) => Math.round(a + (b - a) * t).toString(16).padStart(2, "0")).join("");
const AT = [0, 96, 188, 300, 396, 494, 602, 698];

/** El dibuix: el logo (313 × 430) i, a sota, el nom. */
export const SPLASH_ART = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 706 640" role="img" aria-label="Escenari">
<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="313" y2="0"><stop stop-color="#6355ff"/><stop offset="1" stop-color="#3b9fff"/></linearGradient>
<linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4f78ff"/><stop offset=".55" stop-color="#8fa6e8" stop-opacity=".75"/><stop offset="1" stop-color="#dfe6ff" stop-opacity=".25"/></linearGradient>
<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#cfe4ff" stop-opacity=".55"/></linearGradient>
<radialGradient id="r" gradientUnits="userSpaceOnUse" cx="156" cy="330" r="330"><stop stop-color="#fff" stop-opacity=".7"/><stop offset="1" stop-color="#fff" stop-opacity=".12"/></radialGradient>
<radialGradient id="f"><stop stop-color="#45aaff"/><stop offset="1" stop-color="#5a4fff"/></radialGradient></defs>
<g transform="translate(196.5 0)"><path class="resta" fill="url(#g)" d="M0 0H313V83H0zM0 157H313V240H0zM0 321H87L51 404H0zM226 321H313V404H262z"/><path class="brill" opacity=".75" fill="url(#r)" d="M0 0H313V83H0zM0 157H313V240H0zM0 321H87L51 404H0zM226 321H313V404H262z"/>
<g class="llum"><path fill="url(#c)" d="M142 270H171L229 414H84z"/><ellipse cx="156.5" cy="270" rx="14.5" ry="5" fill="#45aaff"/><ellipse cx="156.5" cy="416" rx="76" ry="14" fill="url(#f)"/>
<g class="brill" opacity=".75"><path fill="url(#b)" d="M142 270H171L229 414H84z"/><ellipse cx="156.5" cy="416" rx="76" ry="14" fill="#bfe2ff" opacity=".75"/></g></g></g>
<g class="resta" fill="none" stroke-width="9">${LETTERS.map((d, i) => `<path d="${d}" stroke="${tint(AT[i] / 698)}" transform="translate(${AT[i]} 560)"/>`).join("")}</g></svg>`;

/** El focus s'apaga i s'encén a poc a poc, i s'espera uns instants apagat i encès del tot. La resta
 * del logo en rep la llum: amb ell apagat queda a mitja llum, mai del tot fosca. */
export const SPLASH_MOVE = `.llum,.resta,.brill{animation:llum 3.8s ease-in-out infinite}.resta{animation-name:resta}.brill{animation-name:brill}
@keyframes llum{0%,12%,88%,100%{opacity:1}41%,59%{opacity:.12}}
@keyframes resta{0%,12%,88%,100%{opacity:1}41%,59%{opacity:.33}}
@keyframes brill{0%,12%,88%,100%{opacity:.75}30%,70%{opacity:0}}
@media (prefers-reduced-motion:reduce){.llum,.resta,.brill{animation:none}}`;

export const splashHtml = () => `<!DOCTYPE html><html lang="ca"><head><meta charset="utf-8"><title>Escenari</title>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="${SPLASH_BG.dark}"><meta name="apple-mobile-web-app-capable" content="yes">
<style>
html{--bg:${SPLASH_BG.dark};background:var(--bg)}html.clar{--bg:${SPLASH_BG.light};}
body{margin:0;height:100vh;height:100dvh;overflow:hidden;background:var(--bg)}
svg{position:fixed;left:50%;top:50%;width:176px;margin:-80px 0 0 -88px;overflow:visible}
${SPLASH_MOVE}
.clar .brill{display:none}
</style><script>if(document.cookie.includes("${THEME_COOKIE}=light")){document.documentElement.className="clar";document.querySelector("[name=theme-color]").content="${SPLASH_BG.light}"}</script>
<noscript><meta http-equiv="refresh" content="0;url=${paths.entry}?${OPENED}"></noscript></head>
<body>${SPLASH_ART}
<script>(function(){var gone=0,go=function(){if(!gone){gone=1;location.replace("${paths.entry}?${OPENED}")}};requestAnimationFrame(function(){requestAnimationFrame(go)});setTimeout(go,150)})()</script></body></html>`;

/** iPhone i iPad, en punts i densitat: l'imatge fixa que ensenyen en tocar la icona. */
const PHONES = [[320, 568, 2], [375, 667, 2], [414, 736, 3], [375, 812, 3], [414, 896, 2], [414, 896, 3], [390, 844, 3], [428, 926, 3], [393, 852, 3], [430, 932, 3], [402, 874, 3], [420, 912, 3], [440, 956, 3]];
const TABLETS = [[744, 1133, 2], [768, 1024, 2], [810, 1080, 2], [820, 1180, 2], [834, 1112, 2], [834, 1194, 2], [834, 1210, 2], [1024, 1366, 2], [1032, 1376, 2]];
export const STARTUP = [...PHONES.map((s) => [...s, 0]), ...TABLETS.flatMap((s) => [[...s, 0], [...s, 1]])].map(([w, h, k, flat]) => ({
  w: (flat ? h : w) * k, h: (flat ? w : h) * k, k,
  media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${k}) and (orientation: ${flat ? "landscape" : "portrait"})`,
}));
export const startupFile = (s: { w: number; h: number }, theme: Theme) => `/arrencada/${s.w}x${s.h}${theme === "light" ? "-clar" : ""}.png`;
