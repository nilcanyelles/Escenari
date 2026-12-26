// El número tal com el vol wa.me: només xifres i amb el prefix del país (el
// d'aquí, si no en porta cap). Buit si no hi ha número.
export function waNumber(phone = ""): string {
  const n = phone.replace(/[^\d+]/g, "");
  if (!n) return "";
  if (n.startsWith("+")) return n.slice(1);
  if (n.startsWith("00")) return n.slice(2);
  return n.length === 11 && n.startsWith("34") ? n : "34" + n;
}
