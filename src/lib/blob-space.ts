// El límit d'espai de tota l'app. El pla gratuït de Vercel dóna 1 GB de fitxers i, si es passa,
// els bloqueja TOTS durant 30 dies (partitures, àudios, fotos). Per això ens aturem una mica
// abans: es deixa de poder pujar, però tot el que hi ha es continua veient, baixant i eliminant.
// La base de dades va a part i no hi té res a veure.

export const SPACE_LIMIT = 980_000_000; // bytes; Vercel compta 1 GB com a 1.000 MB
export const NO_SPACE = "No hi ha prou espai per pujar-lo. Elimina algun fitxer i torna-ho a provar.";
export const SPACE_UNKNOWN = "No s'ha pogut comprovar l'espai que queda. Torna-ho a provar d'aquí a una estona.";

const FRESH = 10 * 60_000; // comptar el magatzem gasta operacions de Vercel: es recorda una estona

/** Porta el compte del que hi ha al magatzem. `measure` el compta de debò. */
export function spaceKeeper(measure: () => Promise<number>, limit = SPACE_LIMIT, now = () => Date.now()) {
  let known: { bytes: number; at: number } | null = null;
  let counting: Promise<void> | null = null;
  const count = () => (counting ??= measure().then((bytes) => { known = { bytes, at: now() }; }).finally(() => { counting = null; }));
  const fits = (size: number) => !!known && known.bytes + size <= limit;
  return {
    /** Per què no es pot pujar, o res si hi cap. */
    async problem(size: number): Promise<string> {
      try {
        const counted = !known || now() - known.at > FRESH;
        if (counted) await count();
        // Abans de dir que no, es torna a comptar: potser s'acaba d'eliminar alguna cosa.
        if (!fits(size) && !counted) await count();
      } catch { return SPACE_UNKNOWN; }
      return fits(size) ? "" : NO_SPACE;
    },
    add(size: number) { if (known) known.bytes += size; },
    forget() { known = null; },
  };
}
