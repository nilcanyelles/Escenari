"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import PersonCard from "@/components/PersonCard";
import type { PersonCardData } from "@/lib/person-card";

/** La fitxa a la seva pròpia adreça (/persona/…). «home»: on torna qui té compte. */
export default function PersonPage({ card, home }: { card: PersonCardData; home?: string }) {
  const router = useRouter();
  // Si s'hi ha arribat des d'una altra pantalla de l'app, tancar hi torna.
  const inside = useRef(false);
  useEffect(() => {
    const first = performance.getEntriesByType("navigation")[0]?.name;
    inside.current = !!first && new URL(first).pathname !== window.location.pathname;
  }, []);
  return (
    <div className="per-page">
      <header><a href={home || "/"}><img src="/logo-mark.png" alt="" /><b>ESCENARI</b></a></header>
      <PersonCard card={card} onChanged={() => router.refresh()} onClose={home ? () => { if (inside.current) router.back(); else router.push(home); } : undefined} />
    </div>
  );
}
