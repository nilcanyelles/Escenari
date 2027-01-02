"use client";

import { useEffect } from "react";
import { samePage } from "./paths";

/** L'adreça de la pantalla, sempre al dia: si ha canviat el nom o la pestanya, o si s'hi ha entrat per una d'abans,
 *  s'hi posa la d'ara. No hi afegeix cap pas a l'historial ni demana res al servidor. Next no en sap res i, quan la
 *  pantalla es refresca, hi torna a escriure la que coneixia: per això es mira cada vegada. «ready»: encara no, si és fals. */
export function useAddress(to: string, ready: () => boolean = () => true) {
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    if ((pathname !== to || hash) && samePage(pathname, to) && ready()) window.history.replaceState(window.history.state, "", to + search);
  });
}
