"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import { copyText } from "@/lib/share-out";

/** Un enllaç per enviar: per WhatsApp o copiat. */
export default function ShareLink({ title, url, text }: { title: string; url: string; text: string }) {
  const [said, setSaid] = useState<"" | "ok" | "no">("");
  useEffect(() => setSaid(""), [url]);
  useEffect(() => { if (!said) return; const t = window.setTimeout(() => setSaid(""), 2000); return () => window.clearTimeout(t); }, [said]);
  return (
    <div className="stp-share">
      <p aria-live="polite">{said === "no" ? "No s'ha pogut copiar" : title}</p>
      <div>
        <button type="button" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`${text}: ${url}`)}`, "_blank", "noopener")}><Icon name="whatsapp" size={18} />WhatsApp</button>
        <button type="button" onClick={() => void copyText(url).then((ok) => setSaid(ok ? "ok" : "no"))}><Icon name={said === "ok" ? "check" : "link"} size={18} />{said === "ok" ? "Copiat" : "Copia l'enllaç"}</button>
      </div>
    </div>
  );
}
