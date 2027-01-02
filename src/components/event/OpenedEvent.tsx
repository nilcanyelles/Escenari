"use client";

import { useRef, type ReactNode } from "react";
import EventScreen from "@/components/event/EventScreen";
import { ForgetEvents, KeepEvent } from "@/components/event/SavedEvents";
import { wasDeleted } from "@/lib/event-deleted";
import type { EventData } from "@/lib/event-screen";

// L'esdeveniment obert o, si ja no hi és, «missing». Quan s'elimina des d'aquí mateix, es queda com
// estava fins que la pantalla marxa: si no, abans es veuria un moment que no es troba.
export default function OpenedEvent({ id, data, missing, ...look }: { id: string; data: EventData | null; missing: ReactNode; modal: boolean; asked: string }) {
  const last = useRef(data);
  if (data) last.current = data;
  const shown = data || (wasDeleted(id) ? last.current : null);
  return <>{shown ? <EventScreen data={shown} {...look} /> : missing}{data ? <KeepEvent data={data} /> : <ForgetEvents id={id} />}</>;
}
