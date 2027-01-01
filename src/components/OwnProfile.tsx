"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import PersonCard from "@/components/PersonCard";
import { Veil } from "@/components/PersonLayer";
import type { PersonCardData } from "@/lib/person-card";
import { paths } from "@/lib/paths";

/** El teu perfil quan s'hi entra per l'adreça: sobre de tot, com la fitxa de qualsevol. En tancar-lo, a l'Inici. */
export default function OwnProfile({ card }: { card: PersonCardData }) {
  const router = useRouter(), close = () => router.push(paths.entry);
  const [here, setHere] = useState(false); // al servidor no hi ha document on posar-lo
  useEffect(() => setHere(true), []);
  return here && createPortal(<Veil onClose={close}><PersonCard card={card} onClose={close} onChanged={() => router.refresh()} /></Veil>, document.body);
}
