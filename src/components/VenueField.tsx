"use client";

import { useCallback, useRef } from "react";
import { addressFromMapsLinkAction, getPlaceDetailsAction, searchVenuesAction, searchVenuesGoogleAction } from "@/app/(app)/concerts/actions";
import { CheckedAddressField, MapsCheckButton } from "@/components/RouteSheetFields";
import { linkToVenue, resolvePlaceToVenueFields, type VenuePick } from "@/components/VenueSearchField";
import type { LinkPlace } from "@/lib/maps-link";

type VenueHit = Awaited<ReturnType<typeof searchVenuesAction>>[number] & { google?: boolean };

// La casella del recinte: el nom, l'adreça o un enllaç de Google Maps. Comprovat quan s'ha triat de
// la llista o ve d'un enllaç (llavors se'n sap l'adreça). La mateixa al formulari i en crear.
export default function VenueField({ venue, city, address, at, onText, onPick }: {
  venue: string; city: string; address: string;
  at?: { lat: number; lon: number; placeId?: string } | null; // el punt que obre el mapa; sense, busca pel nom i l'adreça
  onText: (venue: string) => void; // escrit a mà: encara per comprovar
  onPick: (v: VenuePick) => void;
}) {
  // Primer Google (els recintes amb el seu carrer i número) i, si no en troba res, Photon. Es
  // guarden els resultats sencers per saber, en triar-ne un, d'on venen.
  const hits = useRef(new Map<string, VenueHit>());
  const search = useCallback(async (q: string) => {
    const g = await searchVenuesGoogleAction(q).catch(() => []);
    const r: VenueHit[] = g.length
      ? g.map((x) => ({ description: x.description, placeId: x.placeId, name: "", city: "", street: "", housenumber: "", lat: null, lon: null, google: true }))
      : await searchVenuesAction(q);
    hits.current = new Map(r.map((x) => [x.description, x]));
    return r;
  }, []);
  async function pick(p: LinkPlace) {
    // Només un enllaç porta l'adreça per parts.
    if (p.city !== undefined) { onPick(linkToVenue(p)); return; }
    const r = hits.current.get(p.address);
    if (r?.google) {
      const d = await getPlaceDetailsAction(r.placeId);
      if (d) { onPick(await resolvePlaceToVenueFields({ ...d, name: d.name || p.address.split(",")[0] })); return; }
    }
    onPick(await resolvePlaceToVenueFields(r && !r.google
      ? { name: r.name || [r.street, r.housenumber].filter(Boolean).join(" ") || p.address.split(",")[0], city: r.city, street: r.street, housenumber: r.housenumber, lat: r.lat, lon: r.lon }
      : { name: (p.name || "").trim() || p.address.split(",")[0], lat: p.lat, lon: p.lon }));
  }
  const query = [venue, address, address.includes((city || "").split(",")[0].trim()) ? "" : city].filter((x) => (x || "").trim()).join(", ");
  return (
    <CheckedAddressField
      value={venue} verified={!!venue.trim() && !!address.trim()} label="Nom del recinte, adreça o enllaç de Google Maps"
      okText={address ? `Adreça comprovada: ${address}` : "Adreça comprovada"} searchAction={search} linkAction={addressFromMapsLinkAction}
      onText={onText} onPick={pick} after={<MapsCheckButton query={query} at={at} />}
    />
  );
}
