"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";
import PersonCard from "@/components/PersonCard";
import { openPersonCardAction } from "@/app/p/profile-actions";
import type { PersonCardData } from "@/lib/person-card";

// La fitxa d'una persona a sobre de la llista des d'on s'obre, dins de l'app. Té la seva
// adreça (?perfil=…): enrere la tanca i la llista es queda al mateix punt.

const OPENING = "obrint"; // mentre encara no se sap el codi del perfil
const address = (token: string) => {
  const q = new URLSearchParams(window.location.search);
  if (token) q.set("perfil", token); else q.delete("perfil");
  return window.location.pathname + (q.size ? "?" + q : "");
};
const message = (err: unknown) => String(err instanceof Error ? err.message : err);

/** El que ja se'n sap de la llista: es veu a l'instant, mentre n'arriba la resta. */
export type CardHint = Pick<PersonCardData, "name"> & Partial<PersonCardData>;
const hinted = (h: CardHint): PersonCardData => ({
  token: "", username: "", linked: false, photo: "", bio: "", ig: "", phone: "", email: "", does: [], done: 0, rehearsals: 0, since: null,
  groups: [], mine: false, edits: false, editsGroups: false, share: null, full: null, ...h,
});

export function usePersonLayer(bandId: string) {
  const at = useSearchParams().get("perfil") || "";
  const [shown, setShown] = useState<{ card: PersonCardData; loading: boolean } | null>(null);
  const turn = useRef(0), now = useRef(""), opener = useRef<HTMLElement | null>(null);

  function close() {
    if (window.history.state?.perfil) window.history.back();
    else window.history.replaceState(null, "", address(""));
    hide();
  }
  function hide() {
    turn.current++; now.current = "";
    setShown(null);
    const from = opener.current;
    opener.current = null;
    window.setTimeout(() => from?.isConnected && from.focus({ preventScroll: true }), 0);
  }
  async function load(work: () => Promise<PersonCardData>, quiet = false) {
    const mine = ++turn.current;
    try {
      const card = await work();
      if (turn.current !== mine) return;
      now.current = card.token;
      setShown({ card, loading: false });
      if (new URLSearchParams(window.location.search).get("perfil") !== card.token) window.history.replaceState({ perfil: window.history.state?.perfil }, "", address(card.token));
    } catch (err) {
      if (turn.current !== mine) return;
      if (!quiet) close();
      alert(message(err));
    }
  }
  function open(hint: CardHint, work: () => Promise<PersonCardData> = () => openPersonCardAction(bandId, { name: hint.name })) {
    opener.current = document.activeElement as HTMLElement | null;
    now.current = OPENING;
    setShown({ card: hinted(hint), loading: true });
    window.history.pushState({ perfil: true }, "", address(OPENING));
    load(work);
  }

  // L'adreça mana: enrere la tanca, i endavant o tornar a carregar la pàgina l'obren.
  const follow = useRef<() => void>(() => {});
  follow.current = () => {
    if (at === now.current || (at === OPENING && now.current)) return;
    if (!at) { if (now.current) hide(); return; }
    if (at === OPENING) return void window.history.replaceState(null, "", address(""));
    load(() => openPersonCardAction(bandId, { token: at }));
  };
  useEffect(() => { follow.current(); }, [at]);

  const layer = shown && createPortal(
    <Veil onClose={close}>
      <PersonCard card={shown.card} loading={shown.loading} here={bandId} onClose={close}
        onChanged={() => { const token = shown.card.token; if (token) load(() => openPersonCardAction(bandId, { token }), true); }} />
    </Veil>,
    document.body
  );
  return { open, layer };
}

function Veil({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!;
    el.querySelector<HTMLElement>(".per")?.focus({ preventScroll: true });
    // La llista de sota no es mou si aquí no hi ha res per lliscar.
    const hold = (e: Event) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>(".per");
      if (!card || card.scrollHeight <= card.clientHeight) e.preventDefault();
    };
    el.addEventListener("wheel", hold, { passive: false });
    el.addEventListener("touchmove", hold, { passive: false });
    return () => { el.removeEventListener("wheel", hold); el.removeEventListener("touchmove", hold); };
  }, []);
  return <div ref={box} className="per-veil" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>{children}</div>;
}
