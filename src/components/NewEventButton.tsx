"use client";

import QuickEvent, { type NewGig } from "@/components/QuickEvent";
import BandLogo from "@/components/BandLogo";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import type { Band } from "@/lib/types";
import { contactsForNewGigAction, saveConcertAction, createEventAction } from "@/app/(app)/concerts/actions";
import type { SavedContact } from "@/lib/contact-search";
import { bandPhotoDataUri } from "@/lib/tags";
import { normalize } from "@/lib/text";
import { markNewEvent, openEvent } from "@/lib/event-preview";
import { listLinkedMemberNamesAction } from "@/app/(app)/grup/actions";

// "+ Nou esdeveniment": si es miren tots els grups, primer es tria
// de quin és. Després, una sola finestra (QuickEvent) per a tots els tipus, amb el més bàsic.
export default function NewEventButton({ bands, selectedBandId = "", allowBolo = () => true, defaultDate, dayChosen = false, detailBase = () => "/concerts", trigger, onImport }: {
  bands: Band[];
  onImport?: (bandId: string) => void; // afegeix «Importa Excel» a dalt de la finestra, on es poden crear bolos
  trigger?: (open: () => void) => React.ReactNode; // un altre botó per obrir-lo (pestanya Esdeveniments)
  selectedBandId?: string;
  allowBolo?: (bandId: string) => boolean; // els músics amb permís creen assajos/reunions, no bolos
  defaultDate?: string;
  dayChosen?: boolean; // defaultDate l'ha triat la persona (un dia del calendari): si no, un bolo neix sense dia decidit
  detailBase?: (bandId: string) => string; // "/concerts" (gestor) o "/artista/concerts" (músic)
}) {
  const router = useRouter();
  const todayStr = new Date().toISOString().slice(0, 10);
  const [step, setStep] = useState<"closed" | "band" | "quick">("closed");
  const [bandId, setBandId] = useState(selectedBandId || bands[0]?.id || "");
  // Aquest botó viu muntat tota l'estona (no es refà en canviar de dia al
  // calendari), així que l'inicial de "defaultDate" només serveix per al
  // primer cop — es torna a agafar el dia sel·leccionat cada vegada que
  // s'obre el flux (vegeu el onClick del botó "+ Nou esdeveniment").
  const [date, setDate] = useState(defaultDate || todayStr);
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
  // Els contactes desats, per triar el contacte principal d'un bolo.
  const [contacts, setContacts] = useState<SavedContact[]>([]), gigs = step === "quick" && !!bandId && allowBolo(bandId);
  useEffect(() => {
    if (!gigs) return;
    let alive = true;
    setContacts([]);
    contactsForNewGigAction(bandId).then((list) => { if (alive) setContacts(list); }).catch(() => {});
    return () => { alive = false; };
  }, [bandId, gigs]);

  // Un cop creat, s'obre la pantalla del bolo.
  async function createBolo(b: NewGig) {
    const created = await saveConcertAction({
      id: null, bandId: band?.id, bandName: band?.name || "", date: b.date || todayStr, dayPending: !b.date,
      time: b.time, venue: b.venue, city: b.city, address: b.address, venuePoint: b.venuePoint, festaEntitat: b.title, amount: b.amount, contact: b.contact, status: "pendent",
      attendance: {}, substitutes: {}, noSubstitute: {}, skipDefaults: true,
    });
    if (!created) throw new Error("No s'ha creat");
    setStep("closed");
    markNewEvent(created.id);
    openEvent(router, `${detailBase(bandId)}/${created.id}`, { ...created, dayPending: !b.date });
  }

  const many = !selectedBandId && bands.length > 1;
  function start() {
    setDate(defaultDate || todayStr);
    if (!many) setBandId(selectedBandId || bands[0]?.id || "");
    setStep(many ? "band" : "quick");
  }

  const forBand = band && <span className="cc-band"><BandLogo src={band.logo || bandPhotoDataUri(band)} alt="" />{band.name}</span>;

  return (
    <>
      {trigger ? trigger(start) : <button className="glow-cta" onClick={start} data-help="esdeveniment-nou">+ Nou esdeveniment</button>}

      {step === "band" && portal(
        <div className="te-scrim" onClick={(e) => { if (e.target === e.currentTarget) setStep("closed"); }}>
          <div className="te-sheet" role="dialog" aria-modal="true" aria-label="De quin grup és?">
            <div className="te-sheet-head">
              <div><h3>De quin grup és?</h3></div>
              <button type="button" className="cf-head-close" aria-label="Tanca" onClick={() => setStep("closed")}>✕</button>
            </div>
            <div className="ne-groups" data-help="esdeveniment-grup">
              {bands.map((b) => (
                <button key={b.id} type="button" onClick={() => { setBandId(b.id); setStep("quick"); }}>
                  <BandLogo src={b.logo || bandPhotoDataUri(b)} alt="" />{b.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {step === "quick" && band && (
        <QuickEvent band={band} bolo={allowBolo(bandId)} date={date} dayChosen={dayChosen} today={todayStr} sub={!selectedBandId && forBand} linked={linkedSet} contacts={contacts} onClose={() => setStep("closed")}
          onCreate={async (input) => { await createEventAction(input); setStep("closed"); router.refresh(); }}
          onCreateBolo={createBolo} onImport={onImport && allowBolo(bandId) ? () => { setStep("closed"); onImport(bandId); } : undefined} />
      )}
    </>
  );
}
