export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "?";
}

const SMALL = new Set(["el", "la", "els", "les", "l", "lo", "los", "las", "the", "de", "del", "dels", "d", "i", "y", "and", "a", "en", "na"]);
/** Les inicials d'un grup o d'una agència: «Nit de Gralles» és NG, i «Els Trons de Vilaclara», TV. */
export function groupInitials(name: string): string {
  const all = name.split(/[\s'’·.-]+/).filter(Boolean), big = all.filter((w) => !SMALL.has(w.toLowerCase())), words = big.length ? big : all;
  return words.slice(0, 2).map((w) => [...w][0]).join("").toUpperCase() || "?";
}
