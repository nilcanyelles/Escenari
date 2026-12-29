// Porta la pantalla fins a una part (una o més peces seguides) i la ressalta un
// moment. Queda al mig; si no hi cap sencera, a dalt, amb el títol a la vista. No
// posa el focus enlloc, perquè al mòbil no s'obri el teclat.
export function showPart(found: (Element | null | undefined)[]): (() => void) | void {
  const parts = found.filter((x): x is Element => !!x);
  if (!parts.length) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Un instant després, quan la pantalla ja té la mida de debò i s'ha acabat de col·locar.
  const wait = window.setTimeout(() => {
    const boxes = parts.map((p) => p.getBoundingClientRect()), top = Math.min(...boxes.map((b) => b.top)), height = Math.max(...boxes.map((b) => b.bottom)) - top;
    const page = parts[0].closest(".route-modal-overlay"), tall = window.innerHeight;
    const by = top - (height + 40 < tall ? (tall - height) / 2 : 24);
    (page || window).scrollBy({ top: by, behavior: calm ? "instant" : "smooth" });
    parts.forEach((p) => {
      p.classList.add("part-here");
      window.setTimeout(() => p.classList.remove("part-here"), 1900);
    });
  }, 80);
  return () => window.clearTimeout(wait);
}
