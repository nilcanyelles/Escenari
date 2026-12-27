"use client";

import { useCallback, useEffect, useState } from "react";
import GigTrips, { TripsSection } from "@/components/GigTrips";
import { getConcertTripsAction } from "@/app/(app)/rutes/actions";
import { withCallup, type BandTrips } from "@/lib/trips";

// Pestanya «Desplaçaments» de la fitxa d'un esdeveniment: com s'hi va i com se'n
// torna, en dos apartats que es pleguen cadascun pel seu compte, «Mapa» i
// «Trajectes». Es carrega ella mateixa en obrir-la (les pàgines no han de
// saber-ne res) i el servidor decideix què hi veu cadascú.
// people: els convocats tal com es veuen a la fitxa, amb els canvis sense desar.
export default function TripsPanel({ concertId, base = "", people }: { concertId: string; base?: string; people?: string[] }) {
  const [data, setData] = useState<BandTrips | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try { setData(await getConcertTripsAction(concertId)); } catch { setFailed(true); }
  }, [concertId]);
  useEffect(() => { load(); }, [load]);

  // <a> i no Link: la fitxa pot ser una finestra interceptada, que amb una
  // navegació interna es quedaria oberta a sobre.
  const routes = <a href={`${base}/rutes`} className="btn-outline cd-head-btn" data-help="bolo-rutes">Rutes i gires</a>;

  return (
    <div className="cd-tabbody" id="cd-viatges">
      {failed ? (
        <TripsSection title="Trajectes" tools={routes}>
          <div className="t-dim">No s&apos;han pogut carregar els viatges. <button type="button" className="btn-outline trip-btn" onClick={load}>Torna-ho a provar</button></div>
        </TripsSection>
      ) : !data ? (
        // El mapa va primer: mentre es carrega, «Trajectes» apareix a sota sense moure res.
        <TripsSection title="Mapa"><div className="t-dim">Carregant…</div></TripsSection>
      ) : (
        <GigTrips concertId={concertId} data={withCallup(data, concertId, people)} people={people} onChanged={load} tools={routes} />
      )}
    </div>
  );
}
