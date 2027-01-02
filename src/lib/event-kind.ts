import type { IconName } from "@/components/Icon";

// Els tipus d'esdeveniment: el nom, el color i la icona, els mateixos a tot arreu.
export const KIND_META: Record<string, { label: string; color: string; bg: string }> = {
  bolo: { label: "Bolo", color: "oklch(var(--tag-l) 0.16 290)", bg: "oklch(0.72 0.16 290 / 0.18)" },
  assaig: { label: "Assaig", color: "oklch(var(--tag-l) 0.15 155)", bg: "oklch(0.72 0.15 155 / 0.16)" },
  reunio: { label: "Reunió", color: "oklch(var(--tag-l) 0.14 70)", bg: "oklch(0.78 0.14 70 / 0.16)" },
  altre: { label: "Altre", color: "oklch(var(--tag-l) 0.12 230)", bg: "oklch(0.72 0.12 230 / 0.16)" },
  // Accions de premsa: entrevistes, rodes de premsa, sessions de fotos…
  premsa: { label: "Premsa", color: "oklch(var(--tag-l) 0.16 10)", bg: "oklch(0.74 0.16 10 / 0.16)" },
};
/** Un de cancel·lat, sigui del tipus que sigui. */
export const OFF_META = { label: "Cancel·lat", color: "var(--red)", bg: "oklch(0.68 0.18 25 / 0.16)" };
export const KIND_ORDER = ["bolo", "assaig", "reunio", "premsa", "altre"];
export const KIND_ICON: Record<string, IconName> = { bolo: "mic", assaig: "drum", reunio: "calendar", premsa: "camera", altre: "sparkles" };

// Com s'anomena cada tipus d'esdeveniment quan s'ha de dir exactament què
// s'esborra: "Eliminar el bolo", "Eliminar l'assaig"... Un tipus desconegut és
// un bolo, com a la resta de l'app.
const NAMES: Record<string, { the: string; bare: string }> = {
  bolo: { the: "el bolo", bare: "bolo" },
  assaig: { the: "l'assaig", bare: "assaig" },
  reunio: { the: "la reunió", bare: "reunió" },
  premsa: { the: "l'acció de premsa", bare: "acció de premsa" },
  altre: { the: "l'esdeveniment", bare: "esdeveniment" },
};
const nameOf = (kind?: string | null) => NAMES[kind || "bolo"] || NAMES.bolo;

export const theEvent = (kind?: string | null) => nameOf(kind).the;
export const bareEvent = (kind?: string | null) => nameOf(kind).bare;
