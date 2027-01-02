import { eventIn, isIn, paths, placeIn, type GroupPlace } from "./paths";

// Com es diu cada pantalla: al menú, a la seva capçalera i a la finestra del navegador («Cançons · Escenari»).
export const PLACE_NAME: Record<GroupPlace, string> = {
  inici: "Inici", cancons: "Cançons", equip: "Equip", recursos: "Documents", documents: "Riders", cotxes: "Vehicles", contactes: "Contactes",
  config: "Configuració del grup", dades: "Dades del grup", permisos: "Membres i permisos", valors: "Valors per defecte", diners: "Caixet i comissió",
};
/** Les de l'agència que es diuen diferent. */
const OF_AGENCY: Partial<Record<GroupPlace, string>> = { config: "Configuració de l'agència", dades: "Nom i logo" };
const SCREENS: [string, string][] = [
  [paths.events, "Esdeveniments"], [paths.trips, "Rutes i gires"], [paths.stats, "Estadístiques"], [paths.socials, "Xarxes"], [paths.subs, "Busca suplents"], [paths.contacts(), "Contactes"],
  [paths.groups, "Grups"], [paths.plan, "Pla i subscripció"], [paths.newAgency, "Crea una agència"], [paths.invoices(), "Facturació"], [paths.people, "Base de dades"],
  [paths.profile, "El teu perfil"], [paths.library, "Biblioteca de cançons"], [paths.practice, "Pràctica"], [paths.availability, "La meva disponibilitat"],
  [paths.subJobs, "Suplències"], [paths.newGroup, "Crea un grup"],
];
/** El nom de la pantalla d'una adreça; "" si no en té un de fix (un esdeveniment, que porta el seu). «agency»: amb «Tots els grups» de l'agència obert. */
export function titleOf(path: string, agency = false): string {
  if (eventIn(path)) return "";
  const place = placeIn(path);
  return place ? (agency && OF_AGENCY[place]) || PLACE_NAME[place] : SCREENS.find(([at]) => isIn(path, at))?.[1] || "";
}
/** El que hi posa la finestra: el mateix que fa la plantilla de app/layout.tsx. */
export const windowTitle = (name: string) => (name ? name + " · Escenari" : "Escenari");
