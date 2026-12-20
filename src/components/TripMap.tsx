"use client";

import { useEffect, useRef, useState } from "react";
import type { FilterSpecification, Map as LiveMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import TripSketch, { shortPlace } from "@/components/TripSketch";
import { DARK_MAP } from "@/lib/map-style";
import { arrivalPoint, meetingPoint, placeLabel, type Trip, type TripConcert } from "@/lib/trips";
import type { MapSpot, TripLine } from "@/lib/trips-data";

// Camí de cada vehicle i els llocs on comença i acaba. Un lloc comú a uns
// quants vehicles només hi surt un cop, i el de l'esdeveniment mana.
function tripGeo(lines: TripLine[], trips: Trip[], concerts: TripConcert[]) {
  const pins = new Map<string, { at: [number, number]; label: string; gig: boolean }>();
  const pin = (p: { lat: number; lon: number }, label: string, gig: boolean) => {
    const key = p.lat.toFixed(3) + "," + p.lon.toFixed(3), old = pins.get(key);
    if (!old || (gig && !old.gig)) pins.set(key, { at: [p.lon, p.lat], label: shortPlace(label), gig });
  };
  for (const l of lines) {
    const t = trips.find((v) => v.id === l.tripId), x = t?.transports.find((v) => v.id === l.transportId);
    if (!t || !x) continue;
    pin(l.from, placeLabel(meetingPoint(t, x, concerts)), !!t.fromConcertId);
    pin(l.to, placeLabel(arrivalPoint(t, x, concerts)), !!t.toConcertId);
  }
  const lons = lines.flatMap((l) => l.line.map((p) => p[0])), mid = (Math.min(...lons) + Math.max(...lons)) / 2;
  return {
    labels: [...pins.values()].map((p) => p.label),
    roads: { type: "FeatureCollection" as const, features: lines.map((l) => ({ type: "Feature" as const, properties: { road: l.road }, geometry: { type: "LineString" as const, coordinates: l.line } })) },
    places: { type: "FeatureCollection" as const, features: [...pins.values()].map((p) => ({ type: "Feature" as const, properties: { label: p.label, gig: p.gig, east: p.at[0] > mid }, geometry: { type: "Point" as const, coordinates: p.at } })) },
  };
}

// Mapa d'uns viatges: el camí de cada vehicle (la carretera real; puntejat si
// va per un altre mitjà o no se'n sap el traçat) sobre un mapa amb carreteres i
// poblacions. La biblioteca de mapes només es descarrega quan se n'obre un.
export default function TripMap({ lines, trips, concerts, spot, extras = [] }: {
  lines: TripLine[]; trips: Trip[]; concerts: TripConcert[];
  spot?: MapSpot | null; // sense cap traçat: on és l'esdeveniment
  extras?: MapSpot[]; // altres llocs del full de ruta: descàrrega, pàrquing, allotjament
}) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"wait" | "ready" | "failed">("wait");
  const geo = tripGeo(lines, trips, concerts);
  if (!lines.length && spot) {
    geo.labels = [spot.label];
    geo.places.features = [{ type: "Feature", properties: { label: spot.label, gig: true, east: false }, geometry: { type: "Point", coordinates: spot.at } }];
  }
  // Els altres llocs del full de ruta, amb el seu nom i un punt d'un altre color.
  const center = spot?.at[0] ?? (geo.places.features[0]?.geometry.coordinates[0] || 0);
  for (const e of extras) {
    geo.labels.push(e.label);
    geo.places.features.push({ type: "Feature", properties: { label: e.label, gig: false, extra: true, east: e.at[0] > center } as never, geometry: { type: "Point", coordinates: e.at } });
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
      const fit = lines.length ? { padding: { top: 34, bottom: 40, left: 46, right: 46 }, maxZoom: 13 } : { padding: 0, maxZoom: 18 };
      const m = map = new gl.Map({
        container: box.current, style: DARK_MAP, bounds, attributionControl: false,
        fitBoundsOptions: fit,
        dragRotate: false, pitchWithRotate: false, touchPitch: false,
        // Passar-hi el dit o la roda mou la pàgina, no el mapa.
        cooperativeGestures: true,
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
      m.addControl(new gl.AttributionControl({ compact: true, customAttribution: "Rutes: CartoCiudad CC-BY 4.0 ign.es" }), "bottom-right");
      m.on("load", () => {
        if (!alive) return;
        window.clearTimeout(timer);
        // Els crèdits comencen plegats (la «i» els desplega): en un mapa petit taparien la ruta.
        box.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
        m.addSource("trip", { type: "geojson", data: geo.roads });
        m.addSource("places", { type: "geojson", data: geo.places });
        const line = { "line-cap": "round", "line-join": "round" } as const;
        // La ruta va per sota dels noms de les poblacions.
        m.addLayer({ id: "trip-edge", type: "line", source: "trip", filter: ["get", "road"] as FilterSpecification, layout: line, paint: { "line-color": "#12101f", "line-width": 8 } }, "road-ref");
        m.addLayer({ id: "trip-road", type: "line", source: "trip", filter: ["get", "road"] as FilterSpecification, layout: line, paint: { "line-color": "#b3a1ff", "line-width": 4 } }, "road-ref");
        m.addLayer({ id: "trip-guess", type: "line", source: "trip", filter: ["!", ["get", "road"]] as FilterSpecification, layout: line, paint: { "line-color": "#b3a1ff", "line-width": 3, "line-dasharray": [0.5, 2.2] } }, "road-ref");
        m.addLayer({ id: "pins", type: "circle", source: "places", layout: { "circle-sort-key": ["case", ["get", "gig"], 2, ["has", "extra"], 0, 1] }, paint: { "circle-radius": ["case", ["get", "gig"], 7, 5], "circle-color": ["case", ["get", "gig"], "#8b6cf0", ["has", "extra"], "#f0b45c", "#151a24"], "circle-stroke-color": "#fff", "circle-stroke-width": 2.5 } });
        // L'última capa és la que té preferència: els noms del fons li fan lloc.
        m.addLayer({
          id: "pin-names", type: "symbol", source: "places",
          layout: {
            "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": ["case", ["get", "gig"], 14, ["has", "extra"], 11.5, 12.5], "text-max-width": 9,
            // Cap a dins del mapa, perquè no es tallin a la vora.
            "text-variable-anchor-offset": ["case", ["get", "east"],
              ["literal", ["right", [-0.9, 0], "top", [0, 0.9], "bottom", [0, -0.9], "left", [0.9, 0]]],
              ["literal", ["left", [0.9, 0], "top", [0, 0.9], "bottom", [0, -0.9], "right", [-0.9, 0]]]],
            "text-justify": "auto",
            "symbol-sort-key": ["case", ["get", "gig"], 0, 1],
          },
          paint: { "text-color": "#fff", "text-halo-color": "#2a1f57", "text-halo-width": 2 },
        });
        // Lletra invisible a sobre de cada punt, perquè cap nom no s'hi posi a sota.
        m.addLayer({ id: "pin-room", type: "symbol", source: "places", layout: { "text-field": "O", "text-font": ["Noto Sans Bold"], "text-size": 17, "text-padding": 0, "text-allow-overlap": true }, paint: { "text-opacity": 0 } });
        setState("ready");
      });
    }).catch((err) => { console.error("TripMap:", err); fail(); });
    return () => { alive = false; window.clearTimeout(timer); map?.remove(); };
    // "lines" només canvia en tornar a demanar els traçats.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, spot, extras]);

  if (state === "failed") return <TripSketch lines={lines} trips={trips} concerts={concerts} />;
  return (
    <div className={"trip-map-box trip-map-live" + (state === "ready" ? " ready" : "")} role="group" aria-label={"Mapa del viatge: " + geo.labels.join(", ")}>
      <div ref={box} className="trip-map-canvas"></div>
      <div className="trip-map-wait">Dibuixant el mapa…</div>
    </div>
  );
}
