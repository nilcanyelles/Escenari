"use client";

import Link from "next/link";

// Selector de dalt de la pestanya Esdeveniments: la llista d'esdeveniments o
// les rutes i gires (abans, un botó solt a la barra de cerca).
export default function EventsSwitch({ base = "", active }: { base?: string; active: "events" | "rutes" }) {
  return (
    <nav className="ev-switch" aria-label="Vista">
      <Link href={`${base}/concerts`} className={"ev-switch-item" + (active === "events" ? " on" : "")} aria-current={active === "events" ? "page" : undefined}>
        Esdeveniments
      </Link>
      <Link href={`${base}/rutes`} className={"ev-switch-item" + (active === "rutes" ? " on" : "")} aria-current={active === "rutes" ? "page" : undefined}>
        Rutes i gires
      </Link>
    </nav>
  );
}
