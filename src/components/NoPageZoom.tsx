"use client";
import { useEffect } from "react";

// Mòbil: la pàgina no s'amplia amb dos dits (com qualsevol app). Safari
// d'iPhone no fa cas de "user-scalable=no", però sí d'aturar el gest.
// Els mapes continuen ampliant-se: ho fan amb els seus propis tocs.
export default function NoPageZoom() {
  useEffect(() => {
    const stop = (e: Event) => e.preventDefault();
    document.addEventListener("gesturestart", stop, { passive: false });
    document.addEventListener("gesturechange", stop, { passive: false });
    return () => {
      document.removeEventListener("gesturestart", stop);
      document.removeEventListener("gesturechange", stop);
    };
  }, []);
  return null;
}
