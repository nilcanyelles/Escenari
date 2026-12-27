// Un «no» que s'ha d'explicar a qui ho demana (no hi ha places, falta l'import...).
// Els textos dels errors que surten d'una acció del servidor no arriben al
// navegador: per això l'acció el torna com a { error }.
export class No extends Error {}
export type Result = { error?: string };
export async function attempt(run: () => Promise<void>): Promise<Result> {
  try { await run(); return {}; } catch (err) { if (err instanceof No) return { error: err.message }; throw err; }
}
