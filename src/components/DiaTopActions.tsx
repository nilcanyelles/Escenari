"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Concert, Band } from "@/lib/types";
import Icon from "@/components/Icon";
import RouteSheetPreview from "@/components/RouteSheetPreview";
import ConcertPosterModal from "@/components/ConcertPosterModal";
import { InstagramIcon } from "@/components/SocialIcons";
import { createAttendanceLinkAction } from "@/app/conf/actions";
import { copyText } from "@/lib/share-out";
import { paths } from "@/lib/paths";

const KIND_FOR: Record<string, string> = { bolo: "per l'actuació", assaig: "per a l'assaig", reunio: "per a la reunió", premsa: "per a l'acció de premsa" };

// Botons de compartir del bolo: descarregar el full de ruta (amb el seu
// propi botó d'imprimir) i compartir — que desplega un petit menú: l'enllaç a
// aquesta mateixa pantalla (l'obre qui ja la pot veure, amb el seu compte: cadascú
// hi veu el que li toca), el cartell d'Instagram (obre el generador de
// sempre) o un WhatsApp amb un missatge fet i l'enllaç públic de "confirma
// l'assistència" (el mateix que ja es fa servir des de la fitxa del
// concert), perquè qui el rebi vegi els detalls sense necessitat de compte.
// "iconBtnClass" deixa que cada lloc hi encaixi el seu estil de botó.
// "onInstagramClick", si es dona, substitueix l'obertura del modal del pòster.
// "canWhatsApp": l'enllaç per confirmar l'assistència només el fan els admins.
// "onEdit": si es pot editar el full de ruta, el llapis de dins del PDF hi porta.
export default function DiaTopActions({ concert, band, iconBtnClass, onInstagramClick, showRouteSheet = true, canWhatsApp = true, onEdit, link }: {
  concert: Concert; band: Band | null; iconBtnClass: string; onInstagramClick?: () => void; showRouteSheet?: boolean; canWhatsApp?: boolean; onEdit?: () => void; link: string; // l'adreça de la pantalla, sense el domini
}) {
  const [rsOpen, setRsOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [waBusy, setWaBusy] = useState(false);
  const [waText, setWaText] = useState("");
  const [copied, setCopied] = useState<"" | "ok" | "no">("");
  const shareWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!shareMenuOpen) return;
    function onDocClick(e: MouseEvent) {
      if (shareWrapRef.current && !shareWrapRef.current.contains(e.target as Node)) setShareMenuOpen(false);
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setShareMenuOpen(false); };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDocClick); window.removeEventListener("keydown", onKey); };
  }, [shareMenuOpen]);

  // Al mòbil i a la tauleta, el menú de compartir del mateix aparell; si no, es copia.
  async function shareLink() {
    const url = window.location.origin + link;
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      setShareMenuOpen(false);
      try { await navigator.share({ url }); return; } catch (e) { if ((e as Error).name === "AbortError") return; setShareMenuOpen(true); }
    }
    setCopied((await copyText(url)) ? "ok" : "no");
    window.setTimeout(() => { setCopied(""); setShareMenuOpen(false); }, 1600);
  }

  // Prepara el missatge per defecte i l'obre en un editor abans d'enviar-lo
  // — mai directe a WhatsApp, perquè es pugui retocar el text primer.
  async function openWhatsAppEditor() {
    setShareMenuOpen(false);
    setWaBusy(true);
    let token = concert.attToken || "";
    if (!token) {
      const r = await createAttendanceLinkAction(concert.id);
      token = r.token;
    }
    setWaBusy(false);
    const city = (concert.city || "").split(",")[0];
    setWaText(`Tot a punt ${KIND_FOR[concert.kind || "bolo"] || "per a l'esdeveniment"} de ${concert.bandName}${city ? ` a ${city}` : ""}. Clica a l'enllaç per veure els detalls: ${window.location.origin}${paths.links.confirm(token)}`);
  }
  function sendWhatsApp() {
    window.open(`https://wa.me/?text=${encodeURIComponent(waText)}`, "_blank");
    setWaText("");
  }

  return (
    <>
      <div className="dia-top-actions">
        {showRouteSheet && <button type="button" className={iconBtnClass} aria-label="Full de ruta en PDF" title="Full de ruta en PDF" onClick={() => setRsOpen(true)}><Icon name="download" size={20} /></button>}
        <div className="dia-share-wrap" ref={shareWrapRef}>
          <button type="button" className={iconBtnClass} aria-label="Comparteix" title="Comparteix" aria-expanded={shareMenuOpen} onClick={() => setShareMenuOpen((v) => !v)} data-help="dia-comparteix"><Icon name="share" size={20} /></button>
          {shareMenuOpen && (
            <div className="dia-share-menu" data-help="dia-comparteix-menu">
              <button type="button" className="dia-share-menu-item" data-help="dia-comparteix-enllac" onClick={() => void shareLink()}>
                <Icon name={copied === "ok" ? "check" : "link"} size={15} /> <span aria-live="polite">{copied === "ok" ? "Copiat" : copied ? "No s'ha pogut copiar" : "Enllaç"}</span>
              </button>
              <button type="button" className="dia-share-menu-item" onClick={() => { setShareMenuOpen(false); if (onInstagramClick) onInstagramClick(); else setPosterOpen(true); }}>
                <InstagramIcon /> Instagram
              </button>
              {canWhatsApp && <button type="button" className="dia-share-menu-item" disabled={waBusy} onClick={openWhatsAppEditor}>
                <Icon name="whatsapp" size={15} /> {waBusy ? "Preparant…" : "WhatsApp"}
              </button>}
            </div>
          )}
        </div>
      </div>
      {rsOpen && (
        <RouteSheetPreview concert={concert} onClose={() => setRsOpen(false)} onEdit={onEdit} />
      )}
      {posterOpen && (
        <ConcertPosterModal concert={concert} band={band} onClose={() => setPosterOpen(false)} />
      )}
      {waText && createPortal(
        <div className="modal-overlay" onClick={() => setWaText("")}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <div className="modal-head">
              <div className="modal-title">Missatge per WhatsApp</div>
              <button type="button" className="modal-close" onClick={() => setWaText("")}>✕</button>
            </div>
            <textarea className="field-input rider-textarea" rows={5} value={waText} onChange={(e) => setWaText(e.target.value)} autoFocus />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button type="button" className="btn-outline" onClick={() => setWaText("")}>Cancel·la</button>
              <button type="button" className="btn-save" onClick={sendWhatsApp}>Obre WhatsApp</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
