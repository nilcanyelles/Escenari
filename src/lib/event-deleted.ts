// Els esdeveniments que s'han eliminat des de la seva pantalla, mentre dura la visita (OpenedEvent).
const gone = new Set<string>();
export const noteDeleted = (id: string) => { gone.add(id); };
export const wasDeleted = (id: string) => gone.has(id);
export const forgiveDeleted = (id: string) => { gone.delete(id); }; // no s'ha pogut
