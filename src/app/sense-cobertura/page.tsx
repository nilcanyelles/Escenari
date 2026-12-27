import type { Metadata } from "next";
import OfflineEvents from "./OfflineEvents";

// El que surt quan no hi ha cobertura (vegeu ../sw.js). No porta cap dada: els
// esdeveniments surten del que hi ha desat en aquest aparell.
export const metadata: Metadata = { title: "Escenari", robots: { index: false } };

export default function OfflinePage() {
  return <OfflineEvents />;
}
