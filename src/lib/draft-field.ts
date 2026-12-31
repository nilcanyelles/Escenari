import { useEffect, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";

// Les caselles que no compten fins que se'n surt (els imports, l'hora d'un àpat)
// també s'han de poder desar mentre encara s'hi és: es donen per acabades sense
// treure'n el cursor. Es reconeixen per la marca data-draft.
const DONE = "escenari:draft";

export const isDraft = (el: EventTarget | null): el is HTMLElement => el instanceof HTMLElement && el.dataset.draft !== undefined;

export function commitDraft(): void {
  const el = document.activeElement;
  if (isDraft(el)) flushSync(() => { el.dispatchEvent(new Event(DONE)); });
}

export function useDraftCommit(ref: RefObject<HTMLElement | null>, commit: () => void): void {
  const now = useRef(commit);
  now.current = commit;
  useEffect(() => {
    const el = ref.current, run = () => now.current();
    el?.addEventListener(DONE, run);
    return () => el?.removeEventListener(DONE, run);
  }, [ref]);
}
