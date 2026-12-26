"use client";

import FoldTitle from "@/components/FoldTitle";
import { useCallback, useEffect, useState } from "react";
import GigTrips from "@/components/GigTrips";
import { getConcertTripsAction } from "@/app/(app)/rutes/actions";
import { withCallup, type BandTrips } from "@/lib/trips";

// Pestanya "Viatges" de la fitxa d'un esdeveniment: com s'hi va i com se'n
// torna. Es carrega ella mateixa en obrir-la (les pàgines no han de saber-ne
// res) i el servidor decideix què hi veu cadascú.
// people: els convocats tal com es veuen a la fitxa, amb els canvis sense desar.
export default function TripsPanel({ concertId, base = "", people }: { concertId: string; base?: string; people?: string[] }) {
  const [data, setData] = useState<BandTrips | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try { setData(await getConcertTripsAction(concertId)); } catch { setFailed(true); }
  }, [concertId]);
  useEffect(() => { load(); }, [load]);

  return (
    <section className="cd-fsec">
      <div className="cd-fsec-head">
        <FoldTitle>Desplaçaments</FoldTitle>
        <div className="cd-fsec-tools">
          {/* <a> i no Link: la fitxa pot ser una finestra interceptada, que amb
              una navegació interna es quedaria oberta a sobre. */}
          <a href={`${base}/rutes`} className="btn-outline cd-head-btn" data-help="bolo-rutes">Rutes i gires</a>
        </div>
      </div>
      {failed ? (
        <div className="t-dim">No s&apos;han pogut carregar els viatges. <button type="button" className="btn-outline trip-btn" onClick={load}>Torna-ho a provar</button></div>
      ) : !data ? (
        <div className="t-dim">Carregant…</div>
      ) : (
        // El mateix que en desplegar el bolo a l'inici del grup: el mapa, els
        // viatges plegats amb les fletxes, el bolo en lila i l'allotjament.
        <GigTrips concertId={concertId} data={withCallup(data, concertId, people)} people={people} onChanged={load} />
      )}
    </section>
  );
}
