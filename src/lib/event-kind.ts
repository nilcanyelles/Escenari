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
