"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { chooseBand, chosenBand } from "@/lib/band-cookie";

/** S'ha obert una cosa d'aquest grup (p. ex. des d'un enllaç): passa a ser el grup triat.
 * «keepAll»: si es miren tots els grups, s'hi continua. «shown»: la pantalla ja és la d'aquest grup; només s'apunta. */
export default function OpenGroup({ id, keepAll = false, shown = false }: { id: string; keepAll?: boolean; shown?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    const now = chosenBand();
    if (keepAll && !now) return;
    chooseBand(id); // encara que ja ho sigui: és l'últim que s'ha fet servir
    if (now !== id && !shown) router.refresh();
  }, [id, keepAll, shown, router]);
  return null;
}
