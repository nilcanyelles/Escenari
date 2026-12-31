"use client";

import { useEffect, useState, type ReactNode } from "react";
import Icon, { type IconName } from "@/components/Icon";
import BackLink from "@/components/BackLink";

const EVENT = "escenari:ben-aviat";

/** Avisa que això encara no es pot obrir. Què hi ha tancat: lib/soon.ts. */
export const showSoon = (what: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: { what } }));
/** Avisa, al mateix lloc, que una cosa no s'ha pogut fer. */
export const showFail = (what: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: { what, bad: true } }));

// L'avís, un sol cop a AppShell: surt un moment a sota i marxa sol.
export function SoonToast() {
  const [now, setNow] = useState<{ what: string; bad?: boolean; n: number } | null>(null);
  useEffect(() => {
    let t = 0;
    const show = (e: Event) => {
      window.clearTimeout(t);
      const d = (e as CustomEvent<{ what: string; bad?: boolean }>).detail;
      setNow((v) => ({ ...d, n: (v?.n || 0) + 1 }));
      t = window.setTimeout(() => setNow(null), d.bad ? 5000 : 2400);
    };
    window.addEventListener(EVENT, show);
    return () => { window.clearTimeout(t); window.removeEventListener(EVENT, show); };
  }, []);
  return (
    <div className="soon-toast" role="status">
      {now && <div key={now.n}><Icon name={now.bad ? "alert" : "clock"} />{!now.bad && <b>Ben aviat</b>}<span>{now.what}</span></div>}
    </div>
  );
}

// Un apartat tancat dins d'una pantalla: es toca i avisa.
export function SoonRow({ icon, what, children }: { icon: IconName; what: string; children: ReactNode }) {
  return (
    <button type="button" className="soon-row" onClick={() => showSoon(what)}>
      <Icon name={icon} /><span>{children}</span><em>Ben aviat</em>
    </button>
  );
}

// Una pantalla sencera, per si s'hi arriba per l'adreça.
export function SoonPage({ icon, title, back }: { icon: IconName; title: string; back?: string }) {
  return (
    <div className="soon-page">
      <span className="soon-ico"><Icon name={icon} /></span>
      <h1>Ben aviat</h1>
      <p>{title}</p>
      {back && <BackLink href={back}>Torna al grup</BackLink>}
    </div>
  );
}
