// Destinatari del formulari del promotor. Per defecte és el contacte del bolo i
// el segueix mentre ningú no l'hagi canviat a mà.
export type Recipient = { name: string; email: string };
type Loose = { name?: string | null; email?: string | null } | null | undefined;

export function cleanRecipient(p: Loose): Recipient {
  return { name: (p?.name || "").trim(), email: (p?.email || "").trim() };
}
export const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// No hi ha cap marca de "canviat a mà": ho és si diu alguna cosa que no és del
// contacte. Un camp buit no compta (l'enllaç es pot haver fet abans de posar-lo).
export function followsContact(recipient: Loose, contact: Loose): boolean {
  const r = cleanRecipient(recipient), c = cleanRecipient(contact);
  return (!r.name || r.name === c.name) && (!r.email || sameEmail(r.email, c.email));
}

// A qui va de debò un enllaç ara mateix.
export function recipientOf(link: { recipientName: string; recipientEmail: string }, contact: Loose): Recipient & { follows: boolean } {
  const own = { name: link.recipientName, email: link.recipientEmail };
  const follows = followsContact(own, contact);
  return { ...cleanRecipient(follows ? contact : own), follows };
}
