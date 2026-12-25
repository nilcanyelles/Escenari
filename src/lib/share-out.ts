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

// Obre una adreça en una finestra nova. Si encara no se sap, obre la finestra ara
// i l'hi posa després. Si el navegador no en deixa obrir cap, hi va des d'aquesta.
export async function openUrl(url: string | Promise<string>): Promise<void> {
  const w = window.open(typeof url === "string" ? url : "", "_blank");
  if (w) w.opener = null;
  if (typeof url === "string") { if (!w) window.location.href = url; return; }
  try {
    const u = await url;
    if (w && !w.closed) w.location.href = u; else window.location.href = u;
  } catch (e) { w?.close(); throw e; }
}
