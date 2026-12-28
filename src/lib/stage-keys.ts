// Les tecles del mode escenari (també les del pedal, que fa de fletxes): avançar,
// tornar enrere, engegar o aturar el desplaçament i fer-lo més ràpid o més lent.
export type StageKey = "next" | "prev" | "scroll" | "faster" | "slower" | null;

type KeyLike = Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "target">;

export function stageKey(e: KeyLike): StageKey {
  if (e.altKey || e.ctrlKey || e.metaKey) return null;
  // Mentre s'escriu (el nom d'un canal), cap tecla no és una drecera. En una barra
  // de volum, sí: si no, després de tocar-la el pedal deixaria d'anar.
  const at = e.target as (HTMLElement & { type?: string }) | null, range = at?.tagName === "INPUT" && at.type === "range";
  if (at?.isContentEditable || /^(TEXTAREA|SELECT)$/.test(at?.tagName || "") || (at?.tagName === "INPUT" && !range)) return null;
  if (e.key === "ArrowRight" || e.key === "PageDown") return "next";
  if (e.key === "ArrowLeft" || e.key === "PageUp") return "prev";
  if (e.key === "ArrowUp") return range ? null : "faster";
  if (e.key === "ArrowDown") return range ? null : "slower";
  // Amb un botó triat amb el tabulador, l'espai el prem.
  return e.key === " " && at?.tagName !== "BUTTON" && at?.tagName !== "A" ? "scroll" : null;
}
