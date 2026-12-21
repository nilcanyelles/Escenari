"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/Icon";
import type { ExpressionSpecification, FilterSpecification, Map as LiveMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import TripSketch, { shortPlace } from "@/components/TripSketch";
import { DARK_MAP } from "@/lib/map-style";
import { mapsHrefFor, NAV_APP_OPTIONS, readNavAppCookie } from "@/lib/nav-app";
import { arrivalPoint, isReturn, meetingPoint, placeLabel, type Trip, type TripConcert } from "@/lib/trips";
import type { MapSpot, TripLine } from "@/lib/trips-data";

// Camí de cada vehicle i els llocs on comença i acaba. Un lloc comú a uns
// quants vehicles només hi surt un cop, i el de l'esdeveniment mana. Si se sap
// on és l'actuació (spot), només aquell punt és l'esdeveniment: un viatge que
// acaba al pàrquing hi acaba, i l'actuació surt a part, al seu lloc. Un final
// que és un dels llocs del full de ruta (extras) surt com aquell lloc.
function tripGeo(lines: TripLine[], trips: Trip[], concerts: TripConcert[], spot?: MapSpot | null, extras: MapSpot[] = []) {
  const pins = new Map<string, { at: [number, number]; label: string; gig: boolean; icon?: string }>();
  const keyOf = (lon: number, lat: number) => lat.toFixed(3) + "," + lon.toFixed(3);
  const spotKey = spot ? keyOf(spot.at[0], spot.at[1]) : "";
  const taken = new Set(extras.map((e) => keyOf(e.at[0], e.at[1])));
  const pin = (p: { lat: number; lon: number }, label: string, gig: boolean) => {
    const key = keyOf(p.lon, p.lat), old = pins.get(key);
    if (spot) gig = key === spotKey;
    if (!gig && taken.has(key)) return;
    if (!old || (gig && !old.gig)) pins.set(key, { at: [p.lon, p.lat], label: shortPlace(label), gig });
  };
  for (const l of lines) {
    const t = trips.find((v) => v.id === l.tripId), x = t?.transports.find((v) => v.id === l.transportId);
    if (!t || !x) continue;
    pin(l.from, placeLabel(meetingPoint(t, x, concerts)), !!t.fromConcertId);
    pin(l.to, placeLabel(arrivalPoint(t, x, concerts)), !!t.toConcertId);
  }
  if (spot && lines.length && !pins.has(spotKey)) pins.set(spotKey, { at: spot.at, label: spot.label, gig: true });
  // Un sol esdeveniment al mapa: el seu punt és l'actuació.
  const gigs = [...pins.values()].filter((p) => p.gig);
  if (gigs.length === 1) Object.assign(gigs[0], { label: "Actuació", icon: "gig" });
  const lons = lines.flatMap((l) => l.line.map((p) => p[0])), mid = (Math.min(...lons) + Math.max(...lons)) / 2;
  return {
    labels: [...pins.values()].map((p) => p.label),
    roads: { type: "FeatureCollection" as const, features: lines.map((l) => ({ type: "Feature" as const, properties: { road: l.road, back: (() => { const t = trips.find((v) => v.id === l.tripId); return !!t && isReturn(t); })() }, geometry: { type: "LineString" as const, coordinates: l.line } })) },
    places: { type: "FeatureCollection" as const, features: [...pins.values()].map((p) => ({ type: "Feature" as const, properties: { label: p.label, gig: p.gig, east: p.at[0] > mid, ...(p.icon ? { icon: p.icon } : {}) }, geometry: { type: "Point" as const, coordinates: p.at } })) },
  };
}

const GIG_LILAC = "#a490ff"; // oklch(0.72 0.16 290), el color dels bolos

// Icones de dins dels pins (traços de 24×24, com les de components/Icon.tsx).
const PIN_ICONS = {
  parking: "",
  hotel: "M13 5h6l-6 7h6 M5 13h5l-5 6h5", // unes zetes de dormir, com al recorregut
  gig: "M5.8 11.3 2 22l10.7-3.79 M4 3h.01 M22 8h.01 M15 2h.01 M22 20h.01 M22 2l-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10 M22 13l-.82-.33c-.86-.34-1.82.2-1.98 1.11c-.11.7-.72 1.22-1.43 1.22H17 M11 2l.33.82c.34.86-.2 1.82-1.11 1.98C9.52 4.9 9 5.52 9 6.23V7 M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z",
};
const PIN_INK = "#1a1433";
function pinIcon(name: keyof typeof PIN_ICONS): ImageData {
  const c = document.createElement("canvas"); c.width = c.height = 48;
  const g = c.getContext("2d")!;
  g.scale(2, 2);
  if (name === "parking") {
    // El pàrquing, una P com la dels senyals.
    g.fillStyle = PIN_INK; g.font = "800 19px system-ui, -apple-system, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("P", 12, 13);
  } else {
    g.strokeStyle = PIN_INK; g.lineWidth = 2.4; g.lineCap = "round"; g.lineJoin = "round";
    g.stroke(new Path2D(PIN_ICONS[name]));
  }
  return g.getImageData(0, 0, 48, 48);
}
// On pot anar el nom d'un pin, cap a dins del mapa perquè no es talli a la vora.
function anchors(east: boolean, d: number): ExpressionSpecification {
  return ["literal", east ? ["right", [-d, 0], "top", [0, d], "bottom", [0, -d], "left", [d, 0]] : ["left", [d, 0], "top", [0, d], "bottom", [0, -d], "right", [-d, 0]]] as unknown as ExpressionSpecification;
}

// Mapa d'uns viatges: el camí de cada vehicle (la carretera real; puntejat si
// va per un altre mitjà o no se'n sap el traçat) sobre un mapa amb carreteres i
// poblacions. La biblioteca de mapes només es descarrega quan se n'obre un.
export default function TripMap({ lines, trips, concerts, spot, extras = [], big = false, onClose }: {
  lines: TripLine[]; trips: Trip[]; concerts: TripConcert[];
  spot?: MapSpot | null; // on és l'actuació (sense cap traçat, l'únic punt)
  extras?: MapSpot[]; // altres llocs del full de ruta: descàrrega, pàrquing, allotjament
  big?: boolean; onClose?: () => void; // el mateix mapa, ampliat en una finestra al centre
}) {
  const [enlarged, setEnlarged] = useState(false);
  const live = useRef<LiveMap | null>(null);
  // Ampliat: el lloc triat de la llista (un clic hi apropa el mapa; un altre
  // ofereix obrir-lo amb l'app de navegació).
  const [picked, setPicked] = useState<{ i: number; offer: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"wait" | "ready" | "failed">("wait");
  const geo = tripGeo(lines, trips, concerts, spot, extras);
  if (!lines.length && spot) {
    geo.labels = [spot.label];
    geo.places.features = [{ type: "Feature", properties: { label: spot.label, gig: true, east: false, ...(spot.icon ? { icon: spot.icon } : {}) }, geometry: { type: "Point", coordinates: spot.at } }];
  }
  // Els altres llocs del full de ruta, amb el seu nom i un punt d'un altre color.
  const center = spot?.at[0] ?? (geo.places.features[0]?.geometry.coordinates[0] || 0);
  for (const e of extras) {
    geo.labels.push(e.label);
    geo.places.features.push({ type: "Feature", properties: { label: e.label, gig: false, extra: true, east: e.at[0] > center, ...(e.icon ? { icon: e.icon } : {}) } as never, geometry: { type: "Point", coordinates: e.at } });
  }

  useEffect(() => {
    let map: LiveMap | null = null, alive = true;
    const fail = () => { if (alive) setState("failed"); };
    // Si en 12 segons no hi ha mapa de fons, val més el croquis que esperar.
    const timer = window.setTimeout(fail, 12000);
    import("maplibre-gl").then(({ default: gl }) => {
      if (!alive || !box.current) return;
      const bounds = new gl.LngLatBounds();
      lines.forEach((l) => l.line.forEach((p) => bounds.extend(p)));
      // Sense viatge: uns 200 km d'un cantó a l'altre, per situar el bolo.
      if (!lines.length) {
        const [lon, lat] = spot!.at, dx = 100000 / (111320 * Math.cos((lat * Math.PI) / 180));
        bounds.extend([lon - dx, lat]).extend([lon + dx, lat]);
      }
      extras.forEach((e) => bounds.extend(e.at));
      if (spot) bounds.extend(spot.at);
      const pad = big ? 90 : 0; // ampliat, més marge perquè els noms no quedin tallats a la vora
      const fit = lines.length ? { padding: { top: 34 + pad, bottom: 40 + pad, left: 46 + pad, right: 46 + pad }, maxZoom: 13 } : { padding: pad, maxZoom: 18 };
      const m = map = live.current = new gl.Map({
        container: box.current, style: DARK_MAP, bounds, attributionControl: false,
        fitBoundsOptions: fit,
        dragRotate: false, pitchWithRotate: false, touchPitch: false,
        // Passar-hi el dit o la roda mou la pàgina, no el mapa (ampliat, sí).
        cooperativeGestures: !big,
        locale: {
          "CooperativeGesturesHandler.WindowsHelpText": "Ctrl + roda per ampliar el mapa",
          "CooperativeGesturesHandler.MacHelpText": "⌘ + desplaçament per ampliar el mapa",
          "CooperativeGesturesHandler.MobileHelpText": "Mou el mapa amb dos dits",
          "NavigationControl.ZoomIn": "Amplia", "NavigationControl.ZoomOut": "Redueix",
          "AttributionControl.ToggleAttribution": "Crèdits del mapa",
        },
      });
      m.touchZoomRotate.disableRotation();
      m.addControl(new gl.NavigationControl({ showCompass: false }), "top-right");
      m.addControl(new gl.AttributionControl({ compact: true, customAttribution: "Rutes: OSRM · FOSSGIS · CartoCiudad CC-BY 4.0 ign.es" }), "bottom-right");
      m.on("load", () => {
        if (!alive) return;
        window.clearTimeout(timer);
        // Els crèdits comencen plegats (la «i» els desplega): en un mapa petit taparien la ruta.
        box.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
        m.addSource("trip", { type: "geojson", data: geo.roads });
        m.addSource("places", { type: "geojson", data: geo.places });
        const line = { "line-cap": "round", "line-join": "round" } as const;
        // La ruta va per sota dels noms de les poblacions. L'anada, en lila; la
        // tornada, en groc i per sota: on comparteixen carretera, mana l'anada.
        for (const back of [true, false]) {
          const id = back ? "-back" : "", color = back ? "#f2c94c" : "#b3a1ff";
          const mine = ["==", ["get", "back"], back] as ExpressionSpecification;
          m.addLayer({ id: "trip-edge" + id, type: "line", source: "trip", filter: ["all", ["get", "road"], mine] as FilterSpecification, layout: line, paint: { "line-color": "#12101f", "line-width": 8 } }, "road-ref");
          m.addLayer({ id: "trip-road" + id, type: "line", source: "trip", filter: ["all", ["get", "road"], mine] as FilterSpecification, layout: line, paint: { "line-color": color, "line-width": 4 } }, "road-ref");
          m.addLayer({ id: "trip-guess" + id, type: "line", source: "trip", filter: ["all", ["!", ["get", "road"]], mine] as FilterSpecification, layout: line, paint: { "line-color": color, "line-width": 3, "line-dasharray": [0.5, 2.2] } }, "road-ref");
        }
        // L'actuació, en el lila dels bolos i més gran; els llocs amb icona,
        // prou grans perquè s'hi vegi.
        for (const name of Object.keys(PIN_ICONS) as (keyof typeof PIN_ICONS)[]) m.addImage(name, pinIcon(name), { pixelRatio: 2 });
        m.addLayer({ id: "pins", type: "circle", source: "places", filter: ["!", ["get", "gig"]] as FilterSpecification, layout: { "circle-sort-key": ["case", ["get", "gig"], 2, ["has", "extra"], 0, 1] }, paint: { "circle-radius": ["case", ["get", "gig"], 12, ["has", "icon"], 10, 5], "circle-color": ["case", ["get", "gig"], GIG_LILAC, ["has", "extra"], "#f0b45c", "#151a24"], "circle-stroke-color": "#fff", "circle-stroke-width": 2.5 } });
        m.addLayer({ id: "pin-icons", type: "symbol", source: "places", filter: ["all", ["has", "icon"], ["!", ["get", "gig"]]] as FilterSpecification, layout: { "icon-image": ["get", "icon"], "icon-size": ["case", ["get", "gig"], 0.66, 0.56], "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["case", ["get", "gig"], 2, 1] } });
        // L'actuació, en capes a sobre de les altres: amb el mapa allunyat, si els
        // punts es tapen, mana ella; en apropar-s'hi, es veuen tots.
        m.addLayer({ id: "pins-gig", type: "circle", source: "places", filter: ["get", "gig"] as FilterSpecification, layout: { "circle-sort-key": ["case", ["get", "gig"], 2, ["has", "extra"], 0, 1] }, paint: { "circle-radius": ["case", ["get", "gig"], 12, ["has", "icon"], 10, 5], "circle-color": ["case", ["get", "gig"], GIG_LILAC, ["has", "extra"], "#f0b45c", "#151a24"], "circle-stroke-color": "#fff", "circle-stroke-width": 2.5 } });
        m.addLayer({ id: "pin-icons-gig", type: "symbol", source: "places", filter: ["all", ["has", "icon"], ["get", "gig"]] as FilterSpecification, layout: { "icon-image": ["get", "icon"], "icon-size": ["case", ["get", "gig"], 0.66, 0.56], "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["case", ["get", "gig"], 2, 1] } });
        // L'última capa és la que té preferència: els noms del fons li fan lloc.
        m.addLayer({
          id: "pin-names", type: "symbol", source: "places",
          layout: {
            "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": ["case", ["get", "gig"], 14, ["has", "extra"], 11.5, 12.5], "text-max-width": 9,
            // Cap a dins del mapa, perquè no es tallin a la vora.
            // Els pins grans (amb icona) volen el nom una mica més lluny.
            "text-variable-anchor-offset": ["case",
              ["all", ["get", "east"], ["has", "icon"]], anchors(true, 1.5), ["get", "east"], anchors(true, 0.9),
              ["has", "icon"], anchors(false, 1.5), anchors(false, 0.9)],
            "text-justify": "auto",
            "symbol-sort-key": ["case", ["get", "gig"], 0, 1],
          },
          paint: { "text-color": "#fff", "text-halo-color": "#2a1f57", "text-halo-width": 2 },
        });
        // Lletra invisible a sobre de cada punt, perquè cap nom no s'hi posi a sota.
        m.addLayer({ id: "pin-room", type: "symbol", source: "places", layout: { "text-field": "O", "text-font": ["Noto Sans Bold"], "text-size": ["case", ["has", "icon"], 26, 17], "text-padding": 0, "text-allow-overlap": true }, paint: { "text-opacity": 0 } });
        // Clic a un punt: una bombolla per obrir-lo amb l'app de navegació.
        const navApp = readNavAppCookie(), navLabel = NAV_APP_OPTIONS.find((o) => o.value === navApp)?.label || "Google Maps";
        const known = [...(spot ? [spot] : []), ...extras];
        const pinLayers = ["pins", "pins-gig", "pin-icons", "pin-icons-gig", "pin-room"];
        m.on("click", (ev) => {
          const f = m.queryRenderedFeatures(ev.point, { layers: pinLayers })[0];
          if (!f || f.geometry.type !== "Point") return;
          const [lon, lat] = f.geometry.coordinates as [number, number];
          const label = String(f.properties?.label || "");
          const same = known.find((k) => Math.abs(k.at[0] - lon) < 1e-4 && Math.abs(k.at[1] - lat) < 1e-4);
          const href = mapsHrefFor(navApp, same?.query || `${lat},${lon}`);
          const box = document.createElement("div"); box.className = "trip-map-pop";
          const name = document.createElement("div"); name.className = "trip-map-pop-name"; name.textContent = label;
          const go = document.createElement("a"); go.className = "trip-map-place-go"; go.href = href; go.target = "_blank"; go.rel = "noreferrer"; go.textContent = "Obre amb " + navLabel;
          box.append(name, go);
          new gl.Popup({ offset: 16, closeButton: true, maxWidth: "240px", className: "trip-map-popup" }).setLngLat([lon, lat]).setDOMContent(box).addTo(m);
        });
        for (const l of pinLayers) {
          m.on("mouseenter", l, () => { m.getCanvas().style.cursor = "pointer"; });
          m.on("mouseleave", l, () => { m.getCanvas().style.cursor = ""; });
        }
        setState("ready");
      });
    }).catch((err) => { console.error("TripMap:", err); fail(); });
    return () => { alive = false; window.clearTimeout(timer); map?.remove(); live.current = null; };
    // "lines" només canvia en tornar a demanar els traçats.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, spot, extras]);

  // Ampliat: tanca amb Esc, i la pàgina de sota no es mou mentre és obert.
  useEffect(() => {
    if (!big) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose?.(); };
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); document.body.style.overflow = was; };
  }, [big, onClose]);

  // La llista del mapa ampliat: l'actuació i els altres llocs del full de ruta.
  // I els punts de trobada (d'on surten els vehicles), amb la seva icona.
  const meets: Legend[] = geo.places.features
    .filter((f) => !f.properties.gig && !(f.properties as { extra?: boolean }).extra)
    .map((f) => ({ at: f.geometry.coordinates as [number, number], label: f.properties.label, kind: "meet" as const }));
  const placeList: Legend[] = [...(spot ? [spot] : []), ...extras, ...meets];
  const navApp = typeof document === "undefined" ? "google" : readNavAppCookie();
  const navLabel = NAV_APP_OPTIONS.find((o) => o.value === navApp)?.label || "Google Maps";

  if (state === "failed") return <TripSketch lines={lines} trips={trips} concerts={concerts} />;
  return (
    <div className={"trip-map-box trip-map-live" + (big ? " big" : "") + (state === "ready" ? " ready" : "")} role="group" aria-label={"Mapa del viatge: " + geo.labels.join(", ")}>
      <div ref={box} className="trip-map-canvas"></div>
      <div className="trip-map-wait">Dibuixant el mapa…</div>
      {big
        ? <button type="button" className="trip-map-toggle" title="Tanca" aria-label="Tanca el mapa ampliat" onClick={onClose}><Icon name="x" /></button>
        : <button type="button" className="trip-map-toggle" title="Amplia el mapa" aria-label="Amplia el mapa" onClick={() => setEnlarged(true)}><Icon name="expand" /></button>}
      {big && placeList.length > 0 && (
        <ul className="trip-map-places" aria-label="Llocs del full de ruta">
          {placeList.map((p, i) => {
            const on = picked?.i === i;
            return (
              <li key={p.label + i}>
                <button type="button" className={"trip-map-place" + (on ? " on" : "")} aria-pressed={on}
                  title={on ? "Torna-hi a clicar per obrir-lo amb l'app de navegació" : "Apropa el mapa a aquest lloc"}
                  onClick={() => {
                    if (!on) {
                      // Uns 2 km al voltant del lloc: prou a prop per veure'l, i encara s'hi veu el barri.
                      const [lon, lat] = p.at, dy = 1 / 111.32, dx = dy / Math.cos((lat * Math.PI) / 180);
                      live.current?.fitBounds([[lon - dx, lat - dy], [lon + dx, lat + dy]], { padding: 30, duration: 900 });
                      setPicked({ i, offer: false });
                    }
                    else setPicked({ i, offer: true });
                  }}>
                  <PlaceDot p={p} />
                  <span className="trip-map-place-name">{p.label}</span>
                </button>
                {on && picked.offer && (
                  <a className="trip-map-place-go" href={mapsHrefFor(navApp, p.query || `${p.at[1]},${p.at[0]}`)} target="_blank" rel="noreferrer">
                    Obre amb {navLabel} <Icon name="link" size={13} />
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {/* Ampliat: una finestra gran al centre de la pantalla, no pantalla completa. */}
      {enlarged && createPortal(
        <div className="trip-map-modal" onClick={(e) => { if (e.target === e.currentTarget) setEnlarged(false); }}>
          <div className="trip-map-modal-box" role="dialog" aria-modal="true" aria-label="Mapa ampliat">
            <TripMap lines={lines} trips={trips} concerts={concerts} spot={spot} extras={extras} big onClose={() => setEnlarged(false)} />
          </div>
        </div>, document.body)}
    </div>
  );
}

// Cada lloc de la llista del mapa ampliat, tal com surt al mapa: l'actuació
// (lila, amb la icona), els llocs del full de ruta (taronja; amb icona, grans;
// sense, la rodoneta petita) i els punts de trobada (un punt amb fletxes que
// hi apunten).
type Legend = MapSpot & { kind?: "meet" };
function PlaceDot({ p }: { p: Legend }) {
  if (p.kind === "meet") return (
    <span className="trip-map-place-dot meet" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
        <path d="M12 2v5M9.5 4.5 12 7l2.5-2.5M12 22v-5M9.5 19.5 12 17l2.5 2.5M2 12h5M4.5 9.5 7 12l-2.5 2.5M22 12h-5M19.5 9.5 17 12l2.5 2.5" />
      </svg>
    </span>
  );
  if (!p.icon) return <span className="trip-map-place-dot small" aria-hidden="true"><span /></span>;
  if (p.icon === "parking") return <span className="trip-map-place-dot" aria-hidden="true"><b>P</b></span>;
  return (
    <span className={"trip-map-place-dot" + (p.icon === "gig" ? " gig" : "")} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d={PIN_ICONS[p.icon]} /></svg>
    </span>
  );
}
