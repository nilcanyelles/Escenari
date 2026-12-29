"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { chooseBand, chosenBand } from "@/lib/band-cookie";

/** S'ha obert una cosa d'aquest grup (p. ex. des d'un enllaç): passa a ser el grup triat.
 * «keepAll»: si es miren tots els grups, s'hi continua. */
export default function OpenGroup({ id, keepAll = false }: { id: string; keepAll?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    const now = chosenBand();
    if (now === id || (keepAll && !now)) return;
    chooseBand(id);
    router.refresh();
  }, [id, keepAll, router]);
  return null;
}
