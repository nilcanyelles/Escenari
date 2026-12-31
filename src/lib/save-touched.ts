// Desa el que s'ha tocat d'un formulari mentre s'hi pot continuar escrivint. El que
// es desa és el que hi havia tocat en començar: un canvi fet entremig es torna a
// apuntar a «touched» i hi queda pendent. Si alguna cosa falla, el que no s'ha
// arribat a desar també hi torna.
export async function saveTouched<T>(touched: Set<T>, steps: (saveIf: (what: T, save: () => Promise<unknown>) => Promise<void>, todo: Set<T>) => Promise<void>): Promise<void> {
  const todo = new Set(touched);
  touched.clear();
  try {
    await steps(async (what, save) => { if (todo.has(what)) { await save(); todo.delete(what); } }, todo);
  } finally {
    todo.forEach((what) => touched.add(what));
  }
}
