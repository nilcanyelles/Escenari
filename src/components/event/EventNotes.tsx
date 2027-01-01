"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { EventCtx } from "@/components/event/EventScreen";
import { saveNotesAction } from "@/app/(app)/concerts/actions";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import SaveButton from "@/components/SaveButton";

// Escriure els detalls (o l'ordre del dia) allà mateix, sense obrir el formulari. El que
// s'ha escrit i no s'ha desat es guarda aquí mentre l'app és oberta: si s'hi torna, hi és.
const drafts = new Map<string, string>();
export const hasNotesDraft = (id: string) => drafts.has(id);

export default function EventNotes({ ctx, text: first, what, onDone }: { ctx: EventCtx; text: string; what: string; onDone: (saved?: string) => void }) {
  const { data: { concert: c }, holdDraft } = ctx, router = useRouter();
  const [text, setText] = useState(() => drafts.get(c.id) ?? first), [was, setWas] = useState(first), kept = useRef<string | undefined>(undefined); // el que s'ha desat des d'aquí
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null);
  const changed = text.trim() !== was.trim();
  useEffect(() => { if (changed) drafts.set(c.id, text); else drafts.delete(c.id); }, [changed, text, c.id]);

  // Es desa i es continua escrivint.
  async function save(): Promise<boolean> {
    if (busy) return false;
    if (!changed) return true;
    setBusy(true); setError("");
    const r = await saveNotesAction(c.id, text, was).catch(() => ({ error: "No s'ha pogut desar. El text continua aquí: torna-ho a provar.", now: undefined }));
    setBusy(false);
    if (r.error) { setError(r.error); if (r.now !== undefined) setWas(r.now); return false; }
    drafts.delete(c.id);
    setWas(text); kept.current = text.trim();
    router.refresh();
    return true;
  }
  const drop = () => { drafts.delete(c.id); onDone(kept.current); };

  // Mentre hi ha canvis, la pantalla pregunta abans de marxar d'aquí (EventScreen).
  const now = useRef({ save, drop });
  now.current = { save, drop };
  useIsomorphicLayoutEffect(() => {
    holdDraft(changed ? { save: async () => { const ok = await now.current.save(); if (ok) now.current.drop(); return ok; }, drop: () => now.current.drop() } : null);
    return () => holdDraft(null);
  }, [changed, holdDraft]);

  // La casella creix amb el text i, amb el teclat del mòbil obert, no queda mai a sota.
  useIsomorphicLayoutEffect(() => {
    const el = field.current!;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + 2 + "px";
  }, [text]);
  useEffect(() => {
    const el = field.current!, page = box.current!.closest<HTMLElement>(".route-modal-overlay"), vv = window.visualViewport;
    const start = () => { el.focus({ preventScroll: true }); };
    start();
    el.setSelectionRange(el.value.length, el.value.length);
    // S'hi pot haver arribat mantenint premut: a l'iPhone, el teclat només s'obre en aixecar el dit.
    window.addEventListener("touchend", start, { once: true });
    const fit = () => {
      const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight, top = vv?.offsetTop || 0;
      if (page) page.style.paddingBottom = Math.max(0, window.innerHeight - bottom) + "px";
      el.style.maxHeight = Math.max(110, (bottom - top) * 0.45) + "px";
      const r = box.current?.getBoundingClientRect();
      if (r && document.activeElement === el && r.bottom > bottom - 14) (page || window).scrollBy({ top: r.bottom - bottom + 14 });
    };
    fit();
    vv?.addEventListener("resize", fit);
    el.addEventListener("input", fit);
    el.addEventListener("focus", fit);
    return () => { window.removeEventListener("touchend", start); vv?.removeEventListener("resize", fit); el.removeEventListener("input", fit); el.removeEventListener("focus", fit); if (page) page.style.paddingBottom = ""; };
  }, []);

  return (
    <div ref={box} className="es-notes" data-nohold="" data-nohint="">
      <textarea ref={field} className="es-input" rows={2} value={text} aria-label={what} placeholder="Qualsevol altra cosa a tenir en compte" onChange={(e) => setText(e.target.value)} data-help="esdeveniment-detalls-text"
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); if (changed) ctx.after(drop); else drop(); }
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void save(); }
        }} />
      {error && <div className="sh-error" role="alert">{error}</div>}
      <div className="es-notes-b">
        <button type="button" className="es-btn sm" disabled={busy} onClick={drop}>{changed ? "Cancel·la" : "Tanca"}</button>
        <SaveButton dirty={changed} saving={busy} failed={!!error} help="esdeveniment-detalls-desa" onSave={() => void save()} />
      </div>
    </div>
  );
}
