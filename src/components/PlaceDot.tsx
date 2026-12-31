import { LLOC_COLORS, type LlocColor, type LlocIcon } from "@/lib/route-sheet";

// La icona d'un lloc, igual que el seu pin al mapa del viatge: l'actuació, la
// descàrrega, el pàrquing, l'allotjament, un restaurant, un punt de trobada o, si no, una rodoneta.
export type PlaceIcon = LlocIcon | "meet";

const MEET_ARROWS = "M12 2v5M9.5 4.5 12 7l2.5-2.5M12 22v-5M9.5 19.5 12 17l2.5 2.5M2 12h5M4.5 9.5 7 12l-2.5 2.5M22 12h-5M19.5 9.5 17 12l2.5 2.5";

// Icones de dins dels pins (traços de 24×24, com les de components/Icon.tsx).
export const PIN_ICONS = {
  parking: "",
  load: "M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z M3.3 7 12 12l8.7-5 M12 22V12", // la caixa de la descàrrega
  hotel: "M13 5h6l-6 7h6 M5 13h5l-5 6h5", // unes zetes de dormir, com al recorregut
  meal: "M4 2v6c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2 M8 2v20 M20 15V2a4.5 4.5 0 0 0-4 5v6c0 1.1.9 2 2 2h2Zm0 0v7", // forquilla i ganivet
  meet: MEET_ARROWS, // el punt de trobada: quatre fletxes que hi apunten (en blanc, vegeu TripMap)
  door: "M18 20V6a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v14 M2.5 20h19 M14.2 12.5v.01",
  hanger: "M9.4 6.6a2.6 2.6 0 1 1 3.7 2.3c-.7.4-1.1.9-1.1 1.6v.7 M12 11.200 2.800 17.200A1 1 0 0 0 3.400 19h17.200a1 1 0 0 0 .6-1.800Z",
  music: "M9 18V5l12-2v13 M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M18 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  flag: "M5 22V3 M5 4h14l-3 4.500L19 13H5",
  bus: "M5 17V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v11Z M5 11h14 M7.500 17v3 M16.500 17v3 M8.500 14h.01 M15.500 14h.01",
  coffee: "M4 9h13v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Z M17 10h1.500a2.500 2.500 0 0 1 0 5H17 M8 2.500V5 M13 2.500V5",
  ticket: "M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z M14 5v2.500 M14 11v2 M14 16.500V19",
  store: "M3 21V8l9-5 9 5v13 M7.500 21v-9h9v9 M7.500 16.500h9",
  info: "M12 11v9 M12 4.500h.01",
  star: "M12 2.500l2.900 6 6.600.9-4.800 4.600 1.200 6.500L12 17.400l-5.900 3.100 1.200-6.500L2.500 9.400l6.600-.9Z",
  gig: "M5.8 11.3 2 22l10.7-3.79 M4 3h.01 M22 8h.01 M15 2h.01 M22 20h.01 M22 2l-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10 M22 13l-.82-.33c-.86-.34-1.82.2-1.98 1.11c-.11.7-.72 1.22-1.43 1.22H17 M11 2l.33.82c.34.86-.2 1.82-1.11 1.98C9.52 4.9 9 5.52 9 6.23V7 M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z",
  meetup: MEET_ARROWS, // les mateixes fletxes, però dins del cercle: triades com a icona
  map: "M9 4 3 6.500v14L9 18l6 2.500 6-2.500V3.500L15 6 9 4Z M9 4v14 M15 6v14.500",
  pin: "M12 21.500s7.500-6.500 7.500-12a7.500 7.500 0 0 0-15 0c0 5.500 7.500 12 7.500 12Z M12 9.500h.01",
  van: "M3 16.500V6h11v10.500 M14 9.500h4l3 3.500v3.500h-2 M9 16.500h6 M3 16.500h2 M5 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M15 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  car: "M5 12l1.800-5.300A2 2 0 0 1 8.700 5.500h6.600a2 2 0 0 1 1.900 1.200L19 12 M3 18v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4Z M5.500 18v2.500 M18.500 18v2.500 M7 15h.01 M17 15h.01",
  train: "M8 3h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z M5 10.500h14 M8.500 17 6 21.500 M15.500 17l2.500 4.500 M8.500 13.800h.01 M15.500 13.800h.01",
  plane: "M17.800 19.200 16 11l3.500-3.500C21 6 21.500 4 21 3c-1-.5-3 0-4.500 1.500L13 8 4.800 6.200c-.5-.1-.9.1-1.100.5l-.3.5c-.2.5-.1 1 .3 1.300L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.500 5.300c.3.4.8.5 1.300.3l.5-.2c.4-.3.6-.7.5-1.200Z",
  fuel: "M2.500 21h12 M4 21V5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v16 M4 10.500h9 M13 13.500h1.500a2 2 0 0 1 2 2V17a2 2 0 0 0 4 0V9L17 5.500",
  charge: "M13 2 4 14h7l-1 8 9-12h-7Z",
  wc: "", // es dibuixa amb lletres, com la P del pàrquing
  shower: "M4 21.500V6.500a3.700 3.700 0 0 1 7.400 0V8 M6.500 12.500a4.900 4.900 0 0 1 9.800 0Z M8 16.500v.01 M12 16.500v.01 M16 16.500v.01 M10 20.500v.01 M14 20.500v.01",
  aid: "M4.500 7.500h15A1.500 1.500 0 0 1 21 9v10a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 19V9a1.500 1.500 0 0 1 1.500-1.500Z M8.500 7.500V5A1.500 1.500 0 0 1 10 3.500h4A1.500 1.500 0 0 1 15.500 5v2.500 M12 11v6 M9 14h6",
  key: "M10.700 13.300 21 3 M16.500 7.500l3 3 M12 16.500a4.500 4.500 0 1 1-9 0a4.500 4.500 0 1 1 9 0",
  camera: "M4 7h3.500l1.500-3h6l1.500 3H20a1.500 1.500 0 0 1 1.500 1.500v10A1.500 1.500 0 0 1 20 20H4a1.500 1.500 0 0 1-1.500-1.500v-10A1.500 1.500 0 0 1 4 7Z M15.500 13a3.500 3.500 0 1 1-7 0a3.500 3.500 0 1 1 7 0",
  house: "M3.500 11 12 3.500l8.500 7.500 M5.500 9.500V20.500h13V9.500 M10 20.500V14.500h4v6",
  beach: "M12 3.500a8.500 8.500 0 0 1 8.500 8.500h-17A8.500 8.500 0 0 1 12 3.500Z M12 12v7.500 M3 20.500c1.500-1.300 3-1.300 4.500 0s3 1.300 4.500 0 3-1.300 4.500 0 3 1.300 4.500 0",
  lift: "M6 2.500h12A1.500 1.500 0 0 1 19.500 4v16a1.500 1.500 0 0 1-1.500 1.500H6A1.500 1.500 0 0 1 4.500 20V4A1.500 1.500 0 0 1 6 2.500Z M9 10l3-3.500 3 3.500 M9 14l3 3.500 3-3.500",
  stairs: "M3 20.500h5v-5h5v-5h5v-5h3.500",
  shirt: "M8.500 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5.500-3a3.500 3.500 0 0 1-7 0Z",
};
// Les que són lletres.
export const PIN_TEXT: Partial<Record<PlaceIcon, string>> = { parking: "P", wc: "WC" };

// gig: el lloc de l'esdeveniment, en lila encara que tingui una altra icona.
// color: el que s'ha triat al full de ruta; sense, el de sempre.
export default function PlaceDot({ icon, gig = icon === "gig", color }: { icon?: PlaceIcon; gig?: boolean; color?: LlocColor }) {
  const tint = color && { background: LLOC_COLORS[color].hex };
  const cls = "trip-map-place-dot" + (gig ? " gig" : "");
  if (icon === "meet") return (
    <span className="trip-map-place-dot meet" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
        <path d={MEET_ARROWS} />
      </svg>
    </span>
  );
  if (!icon || icon === "dot") return <span className="trip-map-place-dot small" aria-hidden="true"><span style={tint} /></span>;
  if (PIN_TEXT[icon]) return <span className={cls + (icon === "wc" ? " wide" : "")} style={tint} aria-hidden="true"><b>{PIN_TEXT[icon]}</b></span>;
  return (
    <span className={cls} style={tint} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d={PIN_ICONS[icon]} /></svg>
    </span>
  );
}
