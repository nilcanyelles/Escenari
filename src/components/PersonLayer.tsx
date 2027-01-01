"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import PersonCard from "@/components/PersonCard";
import { openOwnCardAction } from "@/app/p/own-actions";
import { openPersonCardAction } from "@/app/p/profile-actions";
import type { PersonCardData } from "@/lib/person-card";

// La fitxa d'una persona a sobre de la llista des d'on s'obre, dins de l'app. Té la seva
// adreça (?perfil=…, o ?persona=… des del cercador): enrere la tanca i la llista es queda al mateix punt.

const OPENING = "obrint"; // mentre encara no se sap el codi del perfil
const message = (err: unknown) => String(err instanceof Error ? err.message : err);

/** El que ja se'n sap de la llista: es veu a l'instant, mentre n'arriba la resta. */
export type CardHint = Pick<PersonCardData, "name"> & Partial<PersonCardData>;
const hinted = (h: CardHint): PersonCardData => ({
  token: "", username: "", linked: false, photo: "", bio: "", ig: "", phone: "", email: "", does: [], done: 0, rehearsals: 0, since: null,
  groups: [], mine: false, edits: false, editsGroups: false, share: null, full: null, ...h,
});

type Opens = (who: { name: string } | { token: string }) => Promise<PersonCardData>;
/** «bandId»: el grup des d'on s'obre, si n'hi ha. «opens»: com es demana la fitxa. «param»: a l'adreça, si a la mateixa pantalla n'hi pot haver dues. «foot»: què s'hi pot fer, al final de la fitxa. */
const OWN = "jo"; // el teu perfil: a l'adreça no hi va cap codi
export function usePersonLayer(bandId = "", opens: Opens = (who) => openPersonCardAction(bandId, who), param = "perfil", foot?: (card: PersonCardData) => React.ReactNode) {
  const address = (token: string) => {
    const q = new URLSearchParams(window.location.search);
    if (token) q.set(param, token); else q.delete(param);
    return window.location.pathname + (q.size ? "?" + q : "");
  };
  const at = useSearchParams().get(param) || "";
  const [shown, setShown] = useState<{ card: PersonCardData; loading: boolean } | null>(null);
  const router = useRouter(), own = param === OWN;
  const turn = useRef(0), now = useRef(""), opener = useRef<HTMLElement | null>(null);

  function close() {
    if (window.history.state?.[param]) window.history.back();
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
      const key = own ? "1" : card.token;
      now.current = key;
      setShown({ card, loading: false });
      if (new URLSearchParams(window.location.search).get(param) !== key) window.history.replaceState({ [param]: window.history.state?.[param] }, "", address(key));
    } catch (err) {
      if (turn.current !== mine) return;
      if (!quiet) close();
      alert(message(err));
    }
  }
  function open(hint: CardHint, work: () => Promise<PersonCardData> = () => opens({ name: hint.name })) {
    opener.current = document.activeElement as HTMLElement | null;
    now.current = OPENING;
    setShown({ card: hinted(hint), loading: true });
    window.history.pushState({ [param]: true }, "", address(OPENING));
    load(work);
  }

  // L'adreça mana: enrere la tanca, i endavant o tornar a carregar la pàgina l'obren.
  const follow = useRef<() => void>(() => {});
  follow.current = () => {
    if (at === now.current || (at === OPENING && now.current)) return;
    if (!at) { if (now.current) hide(); return; }
    if (at === OPENING) return void window.history.replaceState(null, "", address(""));
    load(() => opens({ token: at }));
  };
  useEffect(() => { follow.current(); }, [at]);

  const layer = shown && createPortal(
    <Veil onClose={close}>
      <PersonCard card={shown.card} loading={shown.loading} here={bandId || undefined} foot={foot?.(shown.card)} onClose={close}
        onChanged={() => { const token = shown.card.token; if (token || own) load(() => opens({ token }), true); if (own) router.refresh(); }} />
    </Veil>,
    document.body
  );
  return { open, close, layer };
}

const OPEN_OWN = "escenari:el-meu-perfil";
/** Obre el teu perfil a sobre de la pantalla on ets, si té la capçalera de l'app. */
export const openOwnProfile = () => window.dispatchEvent(new Event(OPEN_OWN));
/** El teu perfil a sobre de qualsevol pantalla (AppShell). */
export function OwnLayer({ name, photoUrl = "" }: { name: string; photoUrl?: string }) {
  const own = usePersonLayer("", () => openOwnCardAction(), OWN), show = useRef(() => {});
  show.current = () => own.open({ name, photo: photoUrl.replace("/api/file/", "") }, () => openOwnCardAction());
  useEffect(() => {
    const on = () => show.current();
    window.addEventListener(OPEN_OWN, on);
    return () => window.removeEventListener(OPEN_OWN, on);
  }, []);
  return own.layer;
}

export function Veil({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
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
