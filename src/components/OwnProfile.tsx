"use client";

import { useRouter } from "next/navigation";
import PersonCard from "@/components/PersonCard";
import type { PersonCardData } from "@/lib/person-card";

/** El teu perfil, a la seva pàgina dins de l'app. */
export default function OwnProfile({ card }: { card: PersonCardData }) {
  const router = useRouter();
  return <div className="per-own"><PersonCard card={card} onChanged={() => router.refresh()} /></div>;
}
