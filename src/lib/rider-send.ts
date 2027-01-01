import { formatDateFull } from "./format";
import { paths } from "./paths";

// Enviar els riders d'un bolo per WhatsApp o per correu: les mateixes paraules al
// formulari i a la pantalla de l'esdeveniment.
export function riderWords(many: boolean, c: { bandName: string; city: string; date: string }): { subject: string; message: string } {
  const day = formatDateFull(c.date);
  return {
    subject: `${many ? "Riders" : "Rider"} de ${c.bandName}${c.city ? " · " + c.city : ""} · ${day}`,
    message: `Hola! Us passem ${many ? "els riders" : "el rider"} de ${c.bandName} pel ${day}${c.city ? " a " + c.city : ""}.`,
  };
}
export const riderText = (message: string, riders: { name: string; token: string }[]) =>
  `${message}\n\n${riders.map((r) => `${r.name}: ${window.location.origin}${paths.links.pdf(r.token)}`).join("\n")}`;
export const whatsAppUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
export const mailUrl = (to: string, subject: string, text: string) => `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
