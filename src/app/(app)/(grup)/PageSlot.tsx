"use client";

import { Suspense, type ReactNode } from "react";
import { usePathname } from "next/navigation";

/** La pàgina de l'adreça on som. A les del grup no s'hi veu res (la pantalla és a layout.tsx), però en tornar
 * enrere després de desar Next la pot voler tornar a demanar, i fins que no la té no canvia res del que es veu;
 * com que les pestanyes canvien d'adreça sense passar per Next, pot ser que no li arribi mai. Amb una espera
 * pròpia per a cada adreça, la pantalla no en depèn. */
export default function PageSlot({ children }: { children: ReactNode }) {
  return <Suspense key={usePathname()} fallback={null}>{children}</Suspense>;
}
