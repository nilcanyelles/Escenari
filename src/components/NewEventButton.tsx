"use client";

import Icon from "@/components/Icon";
import QuickEvent, { KIND_ICON } from "@/components/QuickEvent";
import { KINDS } from "@/lib/event-screen";
import BandLogo from "@/components/BandLogo";
import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import type { Band } from "@/lib/types";
import { saveConcertAction, createEventAction } from "@/app/(app)/concerts/actions";
import { bandPhotoDataUri } from "@/lib/tags";
import { normalize } from "@/lib/text";
import { markNewEvent, openEvent } from "@/lib/event-preview";
import { listLinkedMemberNamesAction } from "@/app/(app)/grup/actions";

const ORDER = ["bolo", "assaig", "reunio", "premsa", "altre"] as const;
// Les marques de l'ajuda guiada (data-help) de cada tipus.
const helpOf: Record<string, string> = { bolo: "esdeveniment-tipus-bolo", assaig: "esdeveniment-tipus-assaig", reunio: "esdeveniment-tipus-reunio", premsa: "esdeveniment-tipus-premsa", altre: "esdeveniment-tipus-altre" };

// "+ Nou esdeveniment": si es miren tots els grups, primer es tria
// de quin és; després, el tipus. Un bolo es crea de seguida i s'obre
// la seva pantalla, on s'omple el que falta; la resta es crea en un moment des de QuickEvent.
export default function NewEventButton({ bands, selectedBandId = "", allowBolo = () => true, defaultDate, dayChosen = false, detailBase = () => "/concerts", trigger, onImport }: {
  bands: Band[];
  onImport?: (bandId: string) => void; // afegeix «Importa Excel» al final del menú, on es poden crear bolos
  trigger?: (open: () => void) => React.ReactNode; // un altre botó per obrir-lo (pestanya Esdeveniments)
  selectedBandId?: string;
  allowBolo?: (bandId: string) => boolean; // els músics amb permís creen assajos/reunions, no bolos
  defaultDate?: string;
  dayChosen?: boolean; // defaultDate l'ha triat la persona (un dia del calendari): si no, un bolo neix sense dia decidit
  detailBase?: (bandId: string) => string; // "/concerts" (gestor) o "/artista/concerts" (músic)
}) {
  const router = useRouter();
  const todayStr = new Date().toISOString().slice(0, 10);
  const [step, setStep] = useState<"closed" | "band" | "kind" | "quick">("closed");
  const [kind, setKind] = useState<"assaig" | "reunio" | "altre" | "premsa">("assaig");
  const [bandId, setBandId] = useState(selectedBandId || bands[0]?.id || "");
  // Aquest botó viu muntat tota l'estona (no es refà en canviar de dia al
  // calendari), així que l'inicial de "defaultDate" només serveix per al
  // primer cop — es torna a agafar el dia sel·leccionat cada vegada que
  // s'obre el flux (vegeu el onClick del botó "+ Nou esdeveniment").
  const [date, setDate] = useState(defaultDate || todayStr);
  const [busy, setBusy] = useState(false);
  // Els popups es pengen de <body> via portal: el botó viu dins la barra de
  // filtres (que té backdrop-filter), i un overlay "fixed" a dins seu
  // quedava atrapat i sortia per sota de la pàgina.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const portal = (node: React.ReactNode) => (mounted ? createPortal(node, document.body) : null);

  const band = bands.find((b) => b.id === bandId) || null;
  // Qui té compte d'Escenari vinculat (tick lila als convidats) — només es
  // consulta quan el popup és obert.
  const [linkedNames, setLinkedNames] = useState<string[]>([]);
  useEffect(() => {
    if (step === "closed" || !bandId) return;
    let alive = true;
    listLinkedMemberNamesAction(bandId).then((n) => { if (alive) setLinkedNames(n); }).catch(() => {});
    return () => { alive = false; };
  }, [bandId, step]);
  const linkedSet = new Set(linkedNames.map(normalize));

  async function createBolo() {
    setBusy(true);
    const created = await saveConcertAction({
      id: null, bandId: band?.id, bandName: band?.name || "", date: date || defaultDate || todayStr,
      time: "", venue: "", city: "", festaEntitat: "", amount: 0, status: "pendent",
      attendance: {}, substitutes: {}, noSubstitute: {}, skipDefaults: true, dayPending: !dayChosen,
    });
    setBusy(false);
    setStep("closed");
    if (created) { markNewEvent(created.id); openEvent(router, `${detailBase(bandId)}/${created.id}`, created); }
  }

  const many = !selectedBandId && bands.length > 1;
  function openKinds() {
    setDate(defaultDate || todayStr);
    if (!many) setBandId(selectedBandId || bands[0]?.id || "");
    setStep(many ? "band" : "kind");
  }

  async function chooseKind(k: "bolo" | "assaig" | "reunio" | "altre" | "premsa") {
    if (k === "bolo") {
      await createBolo();
      return;
    }
    setKind(k);
    setStep("quick");
  }

  const forBand = band && <span className="cc-band"><BandLogo src={band.logo || bandPhotoDataUri(band)} alt="" />{band.name}</span>;

  return (
    <>
      {trigger ? trigger(openKinds) : <button className="glow-cta" onClick={openKinds} data-help="esdeveniment-nou">+ Nou esdeveniment</button>}

      {step === "band" && portal(
        <div className="te-scrim" onClick={(e) => { if (e.target === e.currentTarget) setStep("closed"); }}>
          <div className="te-sheet" role="dialog" aria-modal="true" aria-label="De quin grup és?">
            <div className="te-sheet-head">
              <div><h3>De quin grup és?</h3></div>
              <button type="button" className="cf-head-close" aria-label="Tanca" onClick={() => setStep("closed")}>✕</button>
            </div>
            <div className="ne-groups" data-help="esdeveniment-grup">
              {bands.map((b) => (
                <button key={b.id} type="button" onClick={() => { setBandId(b.id); setStep("kind"); }}>
                  <BandLogo src={b.logo || bandPhotoDataUri(b)} alt="" />{b.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* «Nou esdeveniment»: mateix format que triar el transport d'un
          vehicle nou a una ruta — fitxes amb icona i nom, sense explicacions. */}
      {step === "kind" && portal(
        <div className="te-scrim" onClick={(e) => { if (e.target === e.currentTarget) setStep("closed"); }}>
          <div className="te-sheet" role="dialog" aria-modal="true" aria-label="Nou esdeveniment">
            <div className="te-sheet-head">
              {many && <button type="button" className="cf-head-close" aria-label="Torna a triar el grup" title="Torna a triar el grup" onClick={() => setStep("band")}><Icon name="back" size={16} /></button>}
              <div><h3>Nou esdeveniment</h3>{!selectedBandId && forBand}</div>
              <button type="button" className="cf-head-close" aria-label="Tanca" onClick={() => setStep("closed")}>✕</button>
            </div>
            <div className="te-modes">
              {ORDER.filter((k) => allowBolo(bandId) || k !== "bolo").map((k) => (
                <button key={k} type="button" className="te-mode ne-kind" style={{ "--k": KINDS[k].color, "--k-soft": KINDS[k].soft } as CSSProperties} disabled={busy} onClick={() => chooseKind(k)} data-help={helpOf[k]}>
                  <Icon name={KIND_ICON[k]} />{KINDS[k].label}
                </button>
              ))}
              {onImport && allowBolo(bandId) && (
                <button type="button" className="te-mode ne-import" onClick={() => { setStep("closed"); onImport(bandId); }} data-help="esdeveniment-importa">
                  <Icon name="upload" />Importa Excel
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {step === "quick" && band && (
        <QuickEvent band={band} start={kind} date={date} today={todayStr} sub={!selectedBandId && forBand} linked={linkedSet} onClose={() => setStep("closed")}
          onCreate={async (input) => { await createEventAction(input); setStep("closed"); router.refresh(); }} />
      )}
    </>
  );
}
