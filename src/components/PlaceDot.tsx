// La icona d'un lloc, igual que el seu pin al mapa del viatge: l'actuació, la
// descàrrega, el pàrquing, l'allotjament, un restaurant, un punt de trobada o, si no, una rodoneta.
export type PlaceIcon = "gig" | "load" | "parking" | "hotel" | "meal" | "meet" | "dot";

const MEET_ARROWS = "M12 2v5M9.5 4.5 12 7l2.5-2.5M12 22v-5M9.5 19.5 12 17l2.5 2.5M2 12h5M4.5 9.5 7 12l-2.5 2.5M22 12h-5M19.5 9.5 17 12l2.5 2.5";

// Icones de dins dels pins (traços de 24×24, com les de components/Icon.tsx).
export const PIN_ICONS = {
  parking: "",
  load: "M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z M3.3 7 12 12l8.7-5 M12 22V12", // la caixa de la descàrrega
  hotel: "M13 5h6l-6 7h6 M5 13h5l-5 6h5", // unes zetes de dormir, com al recorregut
  meal: "M4 2v6c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2 M8 2v20 M20 15V2a4.5 4.5 0 0 0-4 5v6c0 1.1.9 2 2 2h2Zm0 0v7", // forquilla i ganivet
  meet: MEET_ARROWS, // el punt de trobada: quatre fletxes que hi apunten (en blanc, vegeu TripMap)
  gig: "M5.8 11.3 2 22l10.7-3.79 M4 3h.01 M22 8h.01 M15 2h.01 M22 20h.01 M22 2l-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10 M22 13l-.82-.33c-.86-.34-1.82.2-1.98 1.11c-.11.7-.72 1.22-1.43 1.22H17 M11 2l.33.82c.34.86-.2 1.82-1.11 1.98C9.52 4.9 9 5.52 9 6.23V7 M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z",
};

export default function PlaceDot({ icon }: { icon?: PlaceIcon }) {
  if (icon === "meet") return (
    <span className="trip-map-place-dot meet" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
        <path d={MEET_ARROWS} />
      </svg>
    </span>
  );
  if (!icon || icon === "dot") return <span className="trip-map-place-dot small" aria-hidden="true"><span /></span>;
  if (icon === "parking") return <span className="trip-map-place-dot" aria-hidden="true"><b>P</b></span>;
  return (
    <span className={"trip-map-place-dot" + (icon === "gig" ? " gig" : "")} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d={PIN_ICONS[icon]} /></svg>
    </span>
  );
}
