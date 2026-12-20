"use client";

import Icon from "@/components/Icon";
import { useRef, useState } from "react";
import type { TripTicket } from "@/lib/trips";

async function uploadOne(bandId: string, file: File): Promise<{ ticket?: TripTicket; error?: string }> {
  const fd = new FormData();
  fd.set("bandId", bandId);
  fd.set("file", file);
  try {
    const res = await fetch("/api/trip-tickets", { method: "POST", body: fd, signal: AbortSignal.timeout(90000) });
    if (res.status === 413) return { error: "pesa massa" };
    return await res.json();
  } catch { return { error: "no s'ha pogut pujar" }; }
}

// Bitllets en PDF d'un transport, dins de l'editor d'un viatge.
export default function TripTickets({ bandId, tickets, onAdd, onRemove, onBusy }: {
  bandId: string; tickets: TripTicket[]; onAdd: (k: TripTicket) => void; onRemove: (id: string) => void; onBusy: (delta: number) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [left, setLeft] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);

  async function upload(files: File[]) {
    setErrors([]);
    setLeft(files.length);
    onBusy(1);
    for (const f of files) {
      const r = await uploadOne(bandId, f);
      if (r.ticket) onAdd(r.ticket);
      else setErrors((p) => [...p, `${f.name}: ${r.error || "no s'ha pogut pujar"}.`]);
      setLeft((n) => n - 1);
    }
    onBusy(-1);
  }

  return (
    <div className="trip-tickets">
      {tickets.map((k) => (
        <div key={k.id} className="trip-ticket">
          <a href={`/api/file/${k.id}`} target="_blank" rel="noreferrer"><Icon name="file" /> {k.name}</a>
          <button type="button" className="cf-head-close" title="Treu aquest bitllet" aria-label={`Treu el bitllet ${k.name}`} onClick={() => onRemove(k.id)}>✕</button>
        </div>
      ))}
      <button type="button" className="btn-outline trip-btn" disabled={left > 0} onClick={() => input.current?.click()}>
        {left > 0 ? `Pujant… (en queden ${left})` : <><Icon name="paperclip" /> Afegeix bitllets (PDF)</>}
      </button>
      <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden aria-label="Bitllets en PDF"
        onChange={(e) => { const files = Array.from(e.target.files || []); e.target.value = ""; if (files.length) upload(files); }} />
      {errors.length > 0 && <div className="trip-error" role="alert">{errors.map((x) => <div key={x}>{x}</div>)}</div>}
    </div>
  );
}
