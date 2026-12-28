// Les tecles del mode escenari (també les del pedal, que fa de fletxes): cançó
// següent, cançó anterior i engegar o aturar el desplaçament.
export type StageKey = "next" | "prev" | "scroll" | null;

type KeyLike = Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "target">;

export function stageKey(e: KeyLike): StageKey {
  if (e.altKey || e.ctrlKey || e.metaKey) return null;
  // Mentre s'escriu (el nom d'un canal), cap tecla no és una drecera. En una barra
  // de volum, sí: si no, després de tocar-la el pedal deixaria d'anar.
  const at = e.target as (HTMLElement & { type?: string }) | null;
  if (at?.isContentEditable || /^(TEXTAREA|SELECT)$/.test(at?.tagName || "") || (at?.tagName === "INPUT" && at.type !== "range")) return null;
  if (e.key === "ArrowRight" || e.key === "PageDown") return "next";
  if (e.key === "ArrowLeft" || e.key === "PageUp") return "prev";
  return e.key === " " ? "scroll" : null;
}
