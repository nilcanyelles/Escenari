// Mode fosc (el de sempre) o mode clar. Es tria al peu del perfil personal i
// es desa en una galeta, així el servidor ja envia la pàgina amb el color bo i
// no fa cap pampallugada en obrir-la. És per aparell, no per compte.
// Els colors clars: style.css (variables) i postcss/mode-clar.cjs (la resta).
export const THEME_COOKIE = "escenari_theme";
export type Theme = "dark" | "light";
// El color de la capçalera (--bg-panel), per a la barra d'estat del mòbil.
export const BAR_COLOR: Record<Theme, string> = { dark: "#060a12", light: "#fdfdff" };

// Pantalles que són sempre fosques: la portada i l'entrada (el disseny és un
// escenari a les fosques) i el mode escenari (es mira de nit, tocant).
export const ALWAYS_DARK = /^\/(?:$|sign-in|sign-up|onboarding|escull-usuari|escenari-mode)/;
