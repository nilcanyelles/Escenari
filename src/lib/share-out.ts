// Copiar i obrir una finestra des d'un botó, també quan abans cal esperar el
// servidor: el Safari del mòbil ho bloqueja si no es demana dins del mateix clic.

export async function copyText(text: string | Promise<string>): Promise<boolean> {
  if (typeof text !== "string" && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]);
      return true;
    } catch { /* es prova de l'altra manera */ }
  }
  const t = await text;
  try { await navigator.clipboard.writeText(t); return true; } catch { /* sense permís o sense https */ }
  const box = document.createElement("textarea");
  box.value = t; box.style.cssText = "position:fixed;opacity:0"; box.readOnly = true;
  document.body.append(box); box.select();
  try { return document.execCommand("copy"); } catch { return false; } finally { box.remove(); }
}

// Obre la finestra ara i hi posa l'adreça quan se sap. Si el navegador no en
// deixa obrir cap, hi va des d'aquesta mateixa.
export function openLater(): { go: (url: string) => void; cancel: () => void } {
  const w = window.open("", "_blank");
  return {
    go: (url) => { if (w && !w.closed) { w.opener = null; w.location.href = url; } else window.location.href = url; },
    cancel: () => w?.close(),
  };
}
