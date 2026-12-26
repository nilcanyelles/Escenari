"use client";

import { useState } from "react";

// L'adreça del connector, amb un botó per copiar-la (a Claude i ChatGPT cal enganxar-la).
export default function CopyUrl({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="ia-url">
      <code className="ia-url-text">{url}</code>
      <button
        type="button"
        className="btn-primary ia-url-btn" data-help="ia-copia"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
          } catch {
            // Sense permís per al porta-retalls: l'adreça es pot seleccionar a mà.
          }
        }}
      >
        {copied ? "Copiada ✓" : "Copia"}
      </button>
    </div>
  );
}
