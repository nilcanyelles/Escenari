"use client";

import { useEffect } from "react";
import { forgetEvent, keepEvent } from "@/lib/event-offline";
import type { EventData } from "@/lib/event-screen";

// Desa l'esdeveniment que s'acaba d'obrir, per poder-lo mirar sense cobertura
// (lib/event-offline.ts). Si l'aparell no ho permet, simplement no es desa.
export function KeepEvent({ data }: { data: EventData }) {
  useEffect(() => {
    keepEvent(data).catch(() => {});
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => {});
  }, [data]);
  return null;
}

// Treu el que hi ha desat: un esdeveniment que ja no es pot veure o, sense
// «id» (en tancar la sessió), tots.
export function ForgetEvents({ id }: { id?: string }) {
  useEffect(() => { forgetEvent(id).catch(() => {}); }, [id]);
  return null;
}
