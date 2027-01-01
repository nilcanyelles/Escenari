"use client";

import { useEffect, useState } from "react";
import AttendanceLinkModal, { type AttendanceLinkIntent } from "@/components/AttendanceLinkModal";
import { InfoButton, ShareButton, type InfoRow } from "@/components/ShareBits";
import { createAttendanceLinkAction, listAttendanceLinkConcertsAction, type AttendanceLinkConcert } from "@/app/conf/actions";
import { formatDateFull } from "@/lib/format";
import { copyText, openUrl } from "@/lib/share-out";
import type { Concert } from "@/lib/types";
import { paths } from "@/lib/paths";

const HELP: InfoRow[] = [
  { icon: "users", text: "Un sol enllaç per a tot el grup: cada músic es marca i confirma si hi serà." },
  { icon: "calendar", text: "Serveix per a aquest esdeveniment o per a uns quants alhora." },
  { icon: "user", text: "Qui no té compte se'l crea en un moment i queda vinculat al grup." },
];
const ONE: Record<string, string> = { bolo: "al bolo", assaig: "a l'assaig", reunio: "a la reunió", premsa: "a l'acció de premsa" };
const MANY: Record<string, string> = { bolo: "als propers bolos", assaig: "als propers assajos", reunio: "a les properes reunions", premsa: "a les properes accions de premsa" };

function message(c: Concert, url: string, multi: boolean): string {
  const kind = c.kind || "bolo";
  if (multi) return `Hola! Confirmeu si sereu ${MANY[kind] || "als propers esdeveniments"} de ${c.bandName}: ${url}`;
  return `Hola! Confirmeu si sereu ${ONE[kind] || "a l'esdeveniment"} de ${c.bandName} el ${formatDateFull(c.date).toLowerCase()}${c.city ? " a " + c.city.split(",")[0] : ""}: ${url}`;
}

// Compartir l'enllaç on cada músic confirma si hi serà. Si el grup té més
// esdeveniments propers, abans es pregunta per a quins.
export default function ConvocatoriaShare({ concert }: { concert: Concert }) {
  const [token, setToken] = useState(concert.attToken || "");
  const [others, setOthers] = useState<AttendanceLinkConcert[] | null>(null);
  const [asking, setAsking] = useState<AttendanceLinkIntent | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    const list = (await listAttendanceLinkConcertsAction(concert.id)).filter((c) => c.id !== concert.id);
    setOthers(list);
    return list;
  };
  // Es llegeixen en obrir la pestanya: en prémer ja se sap si cal preguntar, i
  // el Safari deixa copiar i obrir WhatsApp perquè passa dins del mateix clic.
  useEffect(() => { load().catch(() => {}); }, [concert.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(intent: AttendanceLinkIntent, link: string | Promise<string>, multi: boolean) {
    const urlOf = (t: string) => window.location.origin + paths.links.confirm(t);
    if (intent === "wa") {
      const wa = (t: string) => `https://wa.me/?text=${encodeURIComponent(message(concert, urlOf(t), multi))}`;
      await openUrl(typeof link === "string" ? wa(link) : link.then(wa));
      return;
    }
    if (await copyText(typeof link === "string" ? urlOf(link) : link.then(urlOf))) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } else setError(`No s'ha pogut copiar. L'enllaç és ${urlOf(await link)}`);
  }
  async function start(intent: AttendanceLinkIntent) {
    setError(""); setBusy(true);
    try {
      if ((others || (await load())).length) { setAsking(intent); return; }
      await send(intent, token || createAttendanceLinkAction(concert.id).then((r) => { setToken(r.token); return r.token; }), false);
    } catch { setError("No s'ha pogut crear l'enllaç. Torna-ho a provar."); } finally { setBusy(false); }
  }

  return (
    <div className="cd-fbox cv-share">
      <div className="cv-share-row">
        <div className="cd-subtitle">Compartir convocatòria</div>
        <InfoButton title="Compartir convocatòria" rows={HELP} />
        <div className="sh-icons">
          <ShareButton icon="whatsapp" tone="wa" label="Envia la convocatòria per WhatsApp" disabled={busy} onClick={() => start("wa")} help="convocatoria-whatsapp" />
          <ShareButton icon="link" label="Copia l'enllaç de la convocatòria" done={copied ? "Copiat" : ""} disabled={busy} onClick={() => start("copy")} help="convocatoria-enllac" />
        </div>
      </div>
      <span className="sr-only" role="status">{copied ? "Enllaç copiat" : ""}</span>
      {error && <div className="sh-error" role="alert">{error}</div>}
      {asking && (
        <AttendanceLinkModal concert={concert} others={others || []} intent={asking} onClose={() => setAsking(null)}
          onLink={async (link, multi) => {
            await send(asking, link, multi);
            if (!multi) setToken(await link);
            setAsking(null);
          }} />
      )}
    </div>
  );
}
