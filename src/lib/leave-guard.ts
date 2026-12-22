// Guarda de sortida per a la finestra emergent d'una fitxa (RouteModalShell).
// Tancar-la amb Esc o tocant el fons passa per aquí abans de tirar enrere:
// si el formulari de dins té canvis sense desar, el formulari mateix
// pregunta «Vols desar els canvis?» i la finestra es queda oberta.
// Torna true si es pot tancar ja.
type Guard = () => boolean;
let current: Guard | null = null;

export function setLeaveGuard(g: Guard | null) { current = g; }
export function clearLeaveGuard(g: Guard) { if (current === g) current = null; }
export function canLeave(): boolean { return current ? current() : true; }
