// El text de les caselles numèriques (NumberField): amb coma decimal, sense
// zeros sobrers al davant i buit quan no hi ha res.

// El que s'acaba d'escriure, net: «0150» és «150» i «0,50» es pot continuar.
export function cleanNumber(text: string, decimals = 0): string {
  // «1.500» enganxat de cop: el punt és de milers.
  const thousands = /^\d{1,3}(\.\d{3})+(,\d*)?$/.test(text.trim());
  const t = text.replace(/\./g, thousands ? "" : ",").replace(/[^\d,]/g, "");
  const [int, ...dec] = t.split(",");
  const whole = int.replace(/^0+(?=\d)/, "");
  if (!decimals || !dec.length) return whole;
  return `${whole || "0"},${dec.join("").slice(0, decimals)}`;
}

export const numberOf = (text: string): number => parseFloat(text.replace(",", ".")) || 0;

export function numberText(value: number | string | null | undefined, decimals = 0, showZero = false): string {
  if (value === "" || value == null) return "";
  const n = typeof value === "number" ? value : numberOf(value);
  if (!Number.isFinite(n) || (n === 0 && !showZero)) return "";
  const f = 10 ** decimals;
  return String(Math.round(n * f) / f).replace(".", ",");
}
