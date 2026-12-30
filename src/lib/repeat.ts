export type Repeat = { freq: "cap" | "setmanal" | "quinzenal" | "mensual"; count: number };

/** Els dies («AAAA-MM-DD») d'un esdeveniment que es repeteix, comptant el primer. */
export function repeatDates(date: string, { freq, count }: Repeat): string[] {
  const [y, m, d] = date.split("-").map(Number), n = freq === "cap" ? 1 : Math.min(Math.max(count, 1), 30);
  return Array.from({ length: n }, (_, i) => {
    const at = freq === "mensual" ? new Date(y, m - 1 + i, d) : new Date(y, m - 1, d + i * (freq === "quinzenal" ? 14 : 7));
    return at.getFullYear() + "-" + String(at.getMonth() + 1).padStart(2, "0") + "-" + String(at.getDate()).padStart(2, "0");
  });
}
