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

// El que diu la confirmació d'eliminar un esdeveniment sencer.
export function deleteEventText(kind?: string | null): string {
  return (nameOf(kind) === NAMES.bolo ? "S'esborrarà tot: la informació, la convocatòria, el full de ruta i el repartiment." : "S'esborrarà tota la informació.")
    + " Els viatges que tingui no s'eliminen, però quedaran solts. No es pot desfer.";
}
