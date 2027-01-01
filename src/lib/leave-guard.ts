// Guarda de sortida per a la finestra emergent d'una fitxa (RouteModalShell).
// Tancar-la amb Esc o tocant el fons passa per aquí abans de tirar enrere:
// si el formulari de dins té canvis sense desar, el formulari mateix
// pregunta «Vols desar els canvis?» i la finestra es queda oberta.
// Torna true si es pot tancar ja.
// «go» és el que es volia fer, per si es pot continuar un cop contestada la pregunta.
type Guard = (go?: () => void) => boolean;
let current: Guard | null = null;

export function setLeaveGuard(g: Guard | null) { current = g; }
export function clearLeaveGuard(g: Guard) { if (current === g) current = null; }
/** Hi ha un formulari amb canvis: no es pot passar de pantalla lliscant. */
export const leaveHeld = () => !!current;
export function canLeave(go?: () => void): boolean { return current ? current(go) : true; }
