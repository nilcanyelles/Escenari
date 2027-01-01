"use client";

import { useEffect, useRef, useState } from "react";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import Icon, { type IconName } from "@/components/Icon";

// El botó de desar, el mateix a tot arreu: desa i es continua editant allà mateix. Diu ell
// sol en quin moment és, i no canvia mai d'amplada. També amb ⌘S (Ctrl+S).
type Look = "dirty" | "saving" | "done" | "saved" | "failed" | "new";
const LOOKS: Record<Look, [IconName, string]> = {
  dirty: ["save", "Desa"], saving: ["spin", "Desant…"], done: ["check", "Desat"], saved: ["check", "Desat"], failed: ["alert", "Torna-hi"],
  new: ["save", "Desa"], // encara no s'hi ha posat res: no hi ha res desat
};

// Amb una finestra oberta sobre una altra, ⌘S només és per a la de sobre.
const keys: { current: () => void }[] = [];
function onKey(e: KeyboardEvent) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "s" || !keys.length) return;
  e.preventDefault();
  if (!e.repeat && !document.querySelector(".cf-confirm-modal")) keys[keys.length - 1].current();
}

export default function SaveButton({ dirty, saving, failed = false, fresh = false, wait = false, className = "", help, onSave }: {
  dirty: boolean; saving: boolean; failed?: boolean;
  fresh?: boolean; // una cosa nova que encara no s'ha desat mai
  wait?: boolean; // s'està acabant alguna cosa (una pujada, un càlcul): encara no es pot desar
  className?: string; help?: string; onSave: () => void;
}) {
  const [done, setDone] = useState(false), was = useRef(false);
  useIsomorphicLayoutEffect(() => {
    const ended = was.current && !saving;
    was.current = saving;
    if (!ended || failed) return;
    setDone(true);
  }, [saving, failed]);
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setDone(false), 1500);
    return () => window.clearTimeout(t);
  }, [done]);

  const look: Look = saving ? "saving" : failed && dirty ? "failed" : dirty ? "dirty" : done ? "done" : fresh ? "new" : "saved";
  const can = (look === "dirty" || look === "failed") && !wait;
  const press = () => { if (can) onSave(); };
  const key = useRef(press);
  key.current = press;
  useEffect(() => {
    if (!keys.length) window.addEventListener("keydown", onKey, true);
    keys.push(key);
    return () => {
      keys.splice(keys.indexOf(key), 1);
      if (!keys.length) window.removeEventListener("keydown", onKey, true);
    };
  }, []);

  const [icon, text] = LOOKS[look];
  return (
    <>
      {/* No agafa mai el cursor: qui estava escrivint continua on era. */}
      <button type="button" className={`sv-btn ${look} ${className}`} aria-disabled={!can} data-help={help} title={can ? "Desa i continua editant" : undefined}
        onMouseDown={(e) => e.preventDefault()} onClick={press}>
        <Icon key={icon + (look === "done")} name={icon} size={17} />{text}
      </button>
      <span className="sr-only" role="status">{look === "failed" ? "No s'ha pogut desar" : done ? "Desat" : ""}</span>
    </>
  );
}
