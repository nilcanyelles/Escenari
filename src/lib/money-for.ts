import type { Band, Concert, MemberPerms } from "./types";
import { myPayout } from "./payouts";

// Quins diners surten del servidor cap a cada persona. Tot bolo o grup que
// s'enviï a una pantalla de músic ha de passar per aquí: amagar-ho només a la
// pantalla no n'hi ha prou, perquè les dades ja són al navegador.

// Sense «Dades econòmiques», d'un bolo només s'envia el que li toca a qui mira. El
// contracte i la factura (que també porten l'import), només als admins.
export function concertFor<C extends Concert>(c: C, can: MemberPerms, myName: string): C {
  if (can.admin) return c;
  const clean = { ...c, contract: null, contractToken: "", clientInvoiceFileId: null };
  if (can.finances) return clean;
  const mine = myPayout(c.payouts || {}, myName);
  return { ...clean, amount: 0, payouts: mine === null ? {} : { [myName]: mine }, agencyPct: undefined, agencyAssumesExpenses: undefined };
}

// "rate" i "agencyPct" són el caixet i la comissió predeterminats del grup.
export function bandFor<B extends Band>(b: B, can: MemberPerms): B {
  return can.finances ? b : { ...b, rate: 0, agencyPct: undefined };
}
