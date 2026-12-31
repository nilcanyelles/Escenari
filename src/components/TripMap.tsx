"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/Icon";
import PlaceDot, { PIN_ICONS, PIN_TEXT } from "@/components/PlaceDot";
import type { ExpressionSpecification, FilterSpecification, Map as LiveMap, LngLat } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import TripSketch, { shortPlace } from "@/components/TripSketch";
import { around, cameraFor, evenInsets, fitAround, flyMinZoom, HOME_MS, IDLE_MS, insetsAbove, PHONE_ZOOM, planMove, smooth, straightPath, type Camera, type Insets, type LonLat, type Rect } from "@/lib/map-camera";
import { DARK_MAP, LIGHT_MAP } from "@/lib/map-style";
import { mapsHrefFor, NAV_APP_OPTIONS, readNavAppCookie } from "@/lib/nav-app";
import { arrivalPoint, hasOwnGoal, isReturn, meetingPoint, placeLabel, type Trip, type TripConcert } from "@/lib/trips";
import type { MapSpot, TripLine } from "@/lib/trips-data";
import { LLOC_COLORS, type LlocColor } from "@/lib/route-sheet";

// Camí de cada vehicle i els llocs on comença i acaba. Un lloc comú a uns
// quants vehicles només hi surt un cop, i el de l'esdeveniment mana. Si se sap
// on és l'actuació (spot), només aquell punt és l'esdeveniment: un viatge que
// acaba al pàrquing hi acaba, i l'actuació surt a part, al seu lloc. Un final
// que és un dels llocs del full de ruta (extras) surt com aquell lloc.
function tripGeo(lines: TripLine[], trips: Trip[], concerts: TripConcert[], spot?: MapSpot | null, extras: MapSpot[] = []) {
  const pins = new Map<string, { at: [number, number]; label: string; gig: boolean; icon?: string; color?: LlocColor; extra?: boolean; stop?: boolean }>();
  const keyOf = (lon: number, lat: number) => lat.toFixed(3) + "," + lon.toFixed(3);
  const spotKey = spot ? keyOf(spot.at[0], spot.at[1]) : "";
  const taken = new Set(extras.map((e) => keyOf(e.at[0], e.at[1])));
  const pin = (p: { lat: number; lon: number }, label: string, gig: boolean, meet = false) => {
    const key = keyOf(p.lon, p.lat), old = pins.get(key);
    if (spot) gig = key === spotKey;
    if (!gig && taken.has(key)) return;
    // El punt de trobada, amb les fletxes que hi apunten.
    if (!old || (gig && !old.gig)) pins.set(key, { at: [p.lon, p.lat], label: shortPlace(label), gig, ...(meet && !gig ? { icon: "meet" } : {}) });
    else if (meet && !old.gig && !old.icon) old.icon = "meet";
  };
  for (const l of lines) {
    const t = trips.find((v) => v.id === l.tripId), x = t?.transports.find((v) => v.id === l.transportId);
    if (!t || !x) continue;
    pin(l.from, placeLabel(meetingPoint(t, x, concerts)), !!t.fromConcertId, true);
    pin(l.to, placeLabel(arrivalPoint(t, x, concerts)), !!t.toConcertId && !hasOwnGoal(x));
  }
  // Les parades del camí: un punt petit, com els altres llocs del full de ruta.
  const seen = new Set<string>();
  for (const l of lines) {
    const t = trips.find((v) => v.id === l.tripId), x = t?.transports.find((v) => v.id === l.transportId);
    if (!x || seen.has(x.id)) continue;
    seen.add(x.id);
    for (const st of x.stops || []) {
      if (typeof st.place.lat !== "number" || typeof st.place.lon !== "number") continue;
      // Si s'hi para a menjar, ja hi surt com a restaurant.
      if (extras.some((e) => Math.abs(e.at[0] - st.place.lon!) < 1e-4 && Math.abs(e.at[1] - st.place.lat!) < 1e-4)) continue;
      const key = keyOf(st.place.lon, st.place.lat);
      if (!pins.has(key)) pins.set(key, { at: [st.place.lon, st.place.lat], label: shortPlace(placeLabel(st.place) || "Parada"), gig: false, extra: true, stop: true });
    }
  }
  if (spot && lines.length && !pins.has(spotKey)) pins.set(spotKey, { at: spot.at, label: spot.label, gig: true });
  // Un sol esdeveniment al mapa: el seu punt és l'actuació.
  const gigs = [...pins.values()].filter((p) => p.gig);
  if (gigs.length === 1) {
    const ids = new Set(lines.flatMap((l) => { const t = trips.find((v) => v.id === l.tripId); return [t?.fromConcertId, t?.toConcertId].filter(Boolean); }));
    const own = ids.size === 1 ? concerts.find((c) => ids.has(c.id))?.gig : undefined;
    Object.assign(gigs[0], { label: spot?.label || own?.name || "Actuació", icon: spot?.icon || (own && own.icon !== "dot" ? own.icon : "gig"), color: spot ? spot.color : own?.color });
  }
  const lons = lines.flatMap((l) => l.line.map((p) => p[0])), mid = (Math.min(...lons) + Math.max(...lons)) / 2;
  // Cada viatge, d'un color: l'anada en lila, la tornada en groc i els altres
  // (d'un bolo a un altre, a l'allotjament...) amb els colors següents. On
  // comparteixen carretera mana l'anada, després els del mig i a sota la tornada.
  const tripIds = [...new Set(lines.map((l) => l.tripId))];
  const kindOf = (id: string) => { const t = trips.find((v) => v.id === id); return !t ? 1 : isReturn(t) ? 0 : t.fromConcertId ? 1 : 2; };
  const OTHER = ["#5ad1c3", "#ff8fb1", "#ff9f5a", "#6cb6ff", "#9be15d"];
  const colorOf = new Map<string, string>();
  let other = 0, firstOut = true, firstBack = true;
  for (const id of tripIds) {
    const k = kindOf(id);
    if (k === 2 && firstOut) { colorOf.set(id, OUT_COLOR); firstOut = false; }
    else if (k === 0 && firstBack) { colorOf.set(id, BACK_COLOR); firstBack = false; }
    else colorOf.set(id, OTHER[other++ % OTHER.length]);
  }
  const look = (id: string) => ({ color: colorOf.get(id) || OUT_COLOR, rank: kindOf(id) });
  return {
    labels: [...pins.values()].map((p) => p.label),
    roads: { type: "FeatureCollection" as const, features: lines.map((l) => ({ type: "Feature" as const, properties: { road: l.road, ...look(l.tripId) }, geometry: { type: "LineString" as const, coordinates: l.line } })) },
    places: { type: "FeatureCollection" as const, features: [...pins.values()].map((p) => ({ type: "Feature" as const, properties: { label: p.label, gig: p.gig, east: p.at[0] > mid, ...(p.icon ? { icon: p.icon } : {}), ...tint(p.color), ...(p.extra ? { extra: true } : {}), ...(p.stop ? { stop: true } : {}) }, geometry: { type: "Point" as const, coordinates: p.at } })) },
  };
}

const OUT_COLOR = "#b3a1ff", BACK_COLOR = "#f2c94c"; // la primera anada i la primera tornada
const tint = (c?: LlocColor) => (c ? { color: LLOC_COLORS[c].hex } : {}); // el color triat per a un lloc
const GIG_LILAC = "#a490ff"; // oklch(0.72 0.16 290), el color dels bolos

const onPhone = () => window.matchMedia("(max-width: 640px)").matches;
const PLACE_EDGE = evenInsets(30); // l'aire al voltant d'un lloc triat

const PIN_INK = "#1a1433";
function pinIcon(name: keyof typeof PIN_ICONS): ImageData {
  const c = document.createElement("canvas"); c.width = c.height = 48;
  const g = c.getContext("2d")!;
  g.scale(2, 2);
  if (PIN_TEXT[name]) {
    // El pàrquing, una P com la dels senyals; els lavabos, WC.
    g.fillStyle = PIN_INK; g.font = "800 " + (name === "wc" ? 13 : 19) + "px system-ui, -apple-system, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(PIN_TEXT[name]!, 12, 13);
  } else if (name === "meet") {
    // El punt de trobada: només fletxes blanques que hi apunten, sense cercle,
    // amb una vora fosca perquè es vegin sobre qualsevol part del mapa.
    const arrows = new Path2D(PIN_ICONS.meet);
    g.lineCap = "round"; g.lineJoin = "round";
    g.strokeStyle = PIN_INK; g.fillStyle = PIN_INK; g.lineWidth = 4.6; g.stroke(arrows);
    g.beginPath(); g.arc(12, 12, 3.4, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#fff"; g.fillStyle = "#fff"; g.lineWidth = 2; g.stroke(arrows);
    g.beginPath(); g.arc(12, 12, 2.2, 0, Math.PI * 2); g.fill();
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
export type MapHandle = { show: (at: LonLat) => boolean; home: () => void };
export default function TripMap({ lines, trips, concerts, spot, extras = [], big = false, onClose, handle, onAway }: {
  lines: TripLine[]; trips: Trip[]; concerts: TripConcert[];
  spot?: MapSpot | null; // on és l'actuació (sense cap traçat, l'únic punt)
  extras?: MapSpot[]; // altres llocs del full de ruta: descàrrega, pàrquing, allotjament, restaurants
  big?: boolean; onClose?: () => void; // el mateix mapa, ampliat en una finestra al centre
  handle?: Ref<MapHandle>; // per apropar-lo a un lloc des de fora («show» diu si ha pogut)
  onAway?: () => void; // ja no s'hi està mirant: ha tornat a tota la ruta, o l'han mogut
}) {
  const [enlarged, setEnlarged] = useState(false);
  const live = useRef<LiveMap | null>(null);
  const lib = useRef<{ LngLat: typeof LngLat } | null>(null); // la biblioteca de mapes, un cop descarregada
  const root = useRef<HTMLDivElement>(null);
  // Com es veu tota la ruta amb la mida i els panells d'ara, i si és el que s'hi veu.
  const home = useRef<(() => { camera: Camera; insets: Insets }) | null>(null);
  const atHome = useRef(true);
  const aim = useRef<LonLat | null>(null); // el lloc de la llegenda que s'hi veu centrat, mentre ningú no mogui el mapa
  const idle = useRef<number | undefined>(undefined);
  const away = useRef(onAway);
  away.current = onAway;
  // Ampliat: el lloc triat de la llista, on s'ha apropat el mapa.
  const [picked, setPicked] = useState<number | null>(null);
  // La llegenda del mapa ampliat es pot amagar; cada cop que s'obre el mapa, surt oberta.
  const [legendOpen, setLegendOpen] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"wait" | "ready" | "failed">("wait");
  const geo = tripGeo(lines, trips, concerts, spot, extras);
  if (!lines.length && spot) {
    geo.labels = [spot.label];
    geo.places.features = [{ type: "Feature", properties: { label: spot.label, gig: true, east: false, ...(spot.icon ? { icon: spot.icon } : {}), ...tint(spot.color) }, geometry: { type: "Point", coordinates: spot.at } }];
  }
  // Els altres llocs del full de ruta, amb el seu nom i un punt d'un altre color.
  const center = spot?.at[0] ?? (geo.places.features[0]?.geometry.coordinates[0] || 0);
  for (const e of extras) {
    geo.labels.push(e.label);
    geo.places.features.push({ type: "Feature", properties: { label: e.label, gig: false, extra: true, east: e.at[0] > center, ...(e.icon ? { icon: e.icon } : {}), ...tint(e.color) } as never, geometry: { type: "Point", coordinates: e.at } });
  }

  function goHome(ms: number) {
    const to = home.current?.();
    if (!to || !live.current) return;
    atHome.current = true;
    aim.current = null;
    setPicked(null);
    away.current?.();
    const view = { ...to.camera, padding: to.insets };
    if (ms) live.current.flyTo({ ...view, duration: ms }); else live.current.jumpTo(view);
  }

  // El que hi ha a sobre del mapa: la llegenda, i els botons.
  function covers(): { size: { width: number; height: number }; panels: Rect[]; buttons: Rect[] } {
    const b = root.current?.getBoundingClientRect();
    const rects = (sel: string): Rect[] => [...(root.current?.querySelectorAll(sel) || [])].map((e) => e.getBoundingClientRect())
      .map((r) => ({ left: r.left - b!.left, top: r.top - b!.top, right: r.right - b!.left, bottom: r.bottom - b!.top }));
    return { size: { width: box.current?.clientWidth || 0, height: box.current?.clientHeight || 0 }, panels: rects(".trip-map-places"), buttons: rects(".trip-map-toggle, .trip-map-keys, .trip-map-legend-show, .maplibregl-ctrl-attrib-button") };
  }

  // Com es veu un lloc de prop. Al mòbil, amb la llegenda desplegada, al mig de la
  // zona que queda per sobre.
  function placeView(at: LonLat) {
    const { size, panels, buttons } = covers(), phone = onPhone(), above = phone ? insetsAbove(size, PLACE_EDGE, panels) : null;
    const to = above ? { camera: cameraFor(around(at), size, above, 18), insets: above }
      : fitAround({ pins: [at], path: around(at), size, edge: PLACE_EDGE, panels, buttons, maxZoom: 18 });
    if (phone) to.camera = { center: at, zoom: PHONE_ZOOM };
    return { size, panels, to };
  }

  // A un lloc de la llegenda, en un sol moviment seguit. Si el lloc ja es veu (des
  // de tota la ruta, sempre) o si amb el zoom d'ara ja hi caben on s'és i on es va,
  // hi va dret; si no, s'allunya just el que cal perquè hi càpiguen, sencers i
  // arran de la vora. Si ja s'estava movent, surt d'on és.
  function goTo(i: number, at: LonLat) {
    const m = live.current;
    if (!m) return;
    const { size, panels, to } = placeView(at);
    m.stop();
    const c = m.getCenter(), here: Camera = { center: [c.lng, c.lat], zoom: m.getZoom() }, p = m.project(at);
    const seen = p.x > 0 && p.y > 0 && p.x < size.width && p.y < size.height && !panels.some((b) => p.x > b.left && p.x < b.right && p.y > b.top && p.y < b.bottom);
    const { straight, top, ms } = planMove(here, at, to, size, seen);
    atHome.current = false;
    aim.current = at;
    setPicked(i);
    const view = { ...to.camera, padding: to.insets, duration: ms, easing: smooth };
    if (!straight) { m.flyTo({ ...view, minZoom: flyMinZoom(here.zoom, top) }); return; }
    // La biblioteca porta el zoom i el temps; el centre de cada moment el posem nosaltres.
    const path = straightPath(here, to.camera), Point = lib.current?.LngLat;
    if (path && Point) {
      m.transformCameraUpdate = ({ zoom }) => ({ center: new Point(...path(zoom)) });
      m.once("moveend", () => { m.transformCameraUpdate = null; });
    }
    m.easeTo(view);
  }

  // El mapa petit, quan fa estona que ningú no el toca, torna a tota la ruta.
  // Ampliat no; en tancar-lo, el compte comença de nou.
  const waiting = !big && !enlarged;
  const rest = useRef(() => {});
  rest.current = () => {
    window.clearTimeout(idle.current);
    if (!waiting) return;
    idle.current = window.setTimeout(() => {
      if (live.current?.isMoving()) rest.current();
      else if (!atHome.current) goHome(HOME_MS);
    }, IDLE_MS);
  };
  useEffect(() => { rest.current(); return () => window.clearTimeout(idle.current); }, [waiting]);
  useImperativeHandle(handle, () => ({
    show: (at) => { if (state !== "ready" || !live.current) return false; goTo(-1, at); rest.current(); return true; },
    home: () => goHome(HOME_MS),
  }));

  // En amagar o mostrar la llegenda, tota la ruta es torna a encaixar. Al mòbil, el
  // lloc triat també; i si s'ha mogut el mapa, el que hi ha al centre puja o baixa.
  useEffect(() => {
    if (atHome.current) { goHome(HOME_MS / 2); return; }
    const m = live.current;
    if (!m || !onPhone()) return;
    if (aim.current && picked !== null) { goTo(picked, aim.current); return; }
    const { size, panels } = covers(), padding = insetsAbove(size, PLACE_EDGE, panels);
    m.stop();
    if (padding) m.easeTo({ center: m.getCenter(), padding, duration: HOME_MS / 2, easing: smooth });
  }, [legendOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let map: LiveMap | null = null, alive = true;
    const fail = () => { if (alive) setState("failed"); };
    // Si en 12 segons no hi ha mapa de fons, val més el croquis que esperar.
    const timer = window.setTimeout(fail, 12000);
    import("maplibre-gl").then(({ default: gl }) => {
      if (!alive || !box.current) return;
      lib.current = gl;
      const path: LonLat[] = lines.flatMap((l) => l.line), pins = geo.places.features.map((f) => f.geometry.coordinates as LonLat);
      // Sense viatge: els llocs del full de ruta, tan de prop com es pugui sense passar
      // dels carrers del voltant, també si només n'hi ha un; i si encara no se'n sap cap
      // lloc, tot Catalunya.
      if (!lines.length && !spot && !extras.length) path.push([0.15, 40.5], [3.35, 42.87]);
      const route = lines.length > 0 || extras.length > 0;
      const maxZoom = lines.length ? 14 : 15; // uns quants carrers, no més a prop
      home.current = () => {
        const { size, panels, buttons } = covers(), pad = big ? 90 : 0;
        // Al mòbil, la ruta omple tota la zona lliure, amb el marge just perquè
        // els punts hi surtin sencers.
        if (route && onPhone()) return fitAround({ pins, path, size, edge: { top: 24, bottom: 24, left: 28, right: 28 }, panels, buttons, maxZoom });
        // A l'ordinador, ampliat, més marge perquè els noms no quedin tallats a la vora.
        const insets = route ? { top: 34 + pad, bottom: 40 + pad, left: 46 + pad, right: 46 + pad } : evenInsets(pad);
        // I cap punt a sota d'«Anada» i «Tornada» ni dels botons.
        return fitAround({ pins, path, size, edge: insets, panels: [], buttons, maxZoom });
      };
      atHome.current = true;
      const light = document.documentElement.dataset.theme === "light";
      const m = map = live.current = new gl.Map({
        container: box.current, style: light ? LIGHT_MAP : DARK_MAP, ...home.current().camera, attributionControl: false,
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
      goHome(0);
      // El mapa pot néixer abans de tenir la mida de debò (o canviar-ne): mentre
      // s'hi vegi tota la ruta, es torna a encaixar.
      m.on("resize", () => { if (atHome.current) goHome(0); });
      // Tocar-lo atura el moviment que hi hagi i torna a començar l'espera.
      const touched = () => { if (m.isMoving()) aim.current = null; m.stop(); rest.current(); };
      for (const type of ["pointerdown", "touchstart", "wheel"] as const) m.getCanvasContainer().addEventListener(type, touched, { passive: true, capture: true });
      m.on("move", (ev) => { if ((ev as { originalEvent?: Event }).originalEvent) { atHome.current = false; aim.current = null; setPicked(null); away.current?.(); rest.current(); } });
      // Sense botons de més i menys: el zoom es fa amb els dits o amb el ratolí.
      m.addControl(new gl.AttributionControl({ compact: true, customAttribution: "Rutes: OSRM · FOSSGIS · CartoCiudad CC-BY 4.0 ign.es" }), big ? "top-right" : "bottom-left");
      m.on("load", () => {
        if (!alive) return;
        window.clearTimeout(timer);
        // Els crèdits comencen plegats (la «i» els desplega): en un mapa petit taparien la ruta.
        box.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
        m.addSource("trip", { type: "geojson", data: geo.roads });
        m.addSource("places", { type: "geojson", data: geo.places });
        const line = { "line-cap": "round", "line-join": "round" } as const;
        // La ruta va per sota dels noms de les poblacions. Cada viatge amb el
        // seu color; on comparteixen carretera, el de més rang (l'anada) a sobre.
        const color = ["get", "color"] as ExpressionSpecification;
        const sorted = { ...line, "line-sort-key": ["get", "rank"] as ExpressionSpecification };
        m.addLayer({ id: "trip-edge", type: "line", source: "trip", filter: ["get", "road"] as FilterSpecification, layout: sorted, paint: { "line-color": light ? "#ffffff" : "#12101f", "line-width": 8 } }, "road-ref");
        m.addLayer({ id: "trip-road", type: "line", source: "trip", filter: ["get", "road"] as FilterSpecification, layout: sorted, paint: { "line-color": color, "line-width": 4 } }, "road-ref");
        m.addLayer({ id: "trip-guess", type: "line", source: "trip", filter: ["!", ["get", "road"]] as FilterSpecification, layout: sorted, paint: { "line-color": color, "line-width": 3, "line-dasharray": [0.5, 2.2] } }, "road-ref");
        // L'actuació, en el lila dels bolos i més gran; els llocs amb icona,
        // prou grans perquè s'hi vegi.
        for (const name of Object.keys(PIN_ICONS) as (keyof typeof PIN_ICONS)[]) m.addImage(name, pinIcon(name), { pixelRatio: 2 });
        m.addLayer({ id: "pins", type: "circle", source: "places", filter: ["!", ["get", "gig"]] as FilterSpecification, layout: { "circle-sort-key": ["case", ["get", "gig"], 2, ["has", "extra"], 0, 1] }, paint: { "circle-radius": ["case", ["get", "gig"], 12, ["==", ["get", "icon"], "meet"], 0, ["has", "icon"], 10, 5], "circle-color": ["case", ["has", "color"], ["get", "color"], ["get", "gig"], GIG_LILAC, ["has", "extra"], "#f0b45c", "#151a24"], "circle-stroke-color": "#fff", "circle-stroke-width": ["case", ["==", ["get", "icon"], "meet"], 0, 2.5] } });
        m.addLayer({ id: "pin-icons", type: "symbol", source: "places", filter: ["all", ["has", "icon"], ["!", ["get", "gig"]]] as FilterSpecification, layout: { "icon-image": ["get", "icon"], "icon-size": ["case", ["get", "gig"], 0.66, ["==", ["get", "icon"], "meet"], 0.8, 0.56], "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["case", ["get", "gig"], 2, 1] } });
        // L'actuació, en capes a sobre de les altres: amb el mapa allunyat, si els
        // punts es tapen, mana ella; en apropar-s'hi, es veuen tots.
        m.addLayer({ id: "pins-gig", type: "circle", source: "places", filter: ["get", "gig"] as FilterSpecification, layout: { "circle-sort-key": ["case", ["get", "gig"], 2, ["has", "extra"], 0, 1] }, paint: { "circle-radius": ["case", ["get", "gig"], 12, ["==", ["get", "icon"], "meet"], 0, ["has", "icon"], 10, 5], "circle-color": ["case", ["has", "color"], ["get", "color"], ["get", "gig"], GIG_LILAC, ["has", "extra"], "#f0b45c", "#151a24"], "circle-stroke-color": "#fff", "circle-stroke-width": ["case", ["==", ["get", "icon"], "meet"], 0, 2.5] } });
        m.addLayer({ id: "pin-icons-gig", type: "symbol", source: "places", filter: ["all", ["has", "icon"], ["get", "gig"]] as FilterSpecification, layout: { "icon-image": ["get", "icon"], "icon-size": ["case", ["get", "gig"], 0.66, ["==", ["get", "icon"], "meet"], 0.8, 0.56], "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["case", ["get", "gig"], 2, 1] } });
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
          paint: light ? { "text-color": "#2a1f57", "text-halo-color": "#fff", "text-halo-width": 2 } : { "text-color": "#fff", "text-halo-color": "#2a1f57", "text-halo-width": 2 },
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
          const href = mapsHrefFor(navApp, same?.query || label, !same || same.exact || !same.query ? { lat, lon, placeId: same?.placeId } : null);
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
  // I les parades del camí.
  const stopsList: Legend[] = geo.places.features
    .filter((f) => (f.properties as { stop?: boolean }).stop)
    .map((f) => ({ at: f.geometry.coordinates as [number, number], label: f.properties.label, kind: "stop" as const }));
  const placeList: Legend[] = [...(spot ? [spot] : []), ...extras, ...meets, ...stopsList];
  // Què vol dir cada color de línia, a la cantonada: la primera anada, lila; la primera tornada, groga.
  const colors = new Set(geo.roads.features.map((f) => f.properties.color));
  const lineKeys = [{ color: OUT_COLOR, label: "Anada" }, { color: BACK_COLOR, label: "Tornada" }].filter((k) => colors.has(k.color));
  const navApp = typeof document === "undefined" ? "google" : readNavAppCookie();
  const navLabel = NAV_APP_OPTIONS.find((o) => o.value === navApp)?.label || "Google Maps";

  if (state === "failed" && !lines.length) return <div className="trip-map-box trip-map-wait">No s&apos;ha pogut carregar el mapa.</div>;
  if (state === "failed") return <TripSketch lines={lines} trips={trips} concerts={concerts} />;
  return (
    <div ref={root} className={"trip-map-box trip-map-live" + (big ? " big" : "") + (state === "ready" ? " ready" : "")} role="group" aria-label={"Mapa del viatge: " + geo.labels.join(", ")}>
      <div ref={box} className="trip-map-canvas"></div>
      <div className="trip-map-wait">Dibuixant el mapa…</div>
      {big
        ? <button type="button" className="trip-map-toggle" title="Tanca" aria-label="Tanca el mapa ampliat" onClick={onClose}><Icon name="x" /></button>
        : <button type="button" className="trip-map-toggle" title="Amplia el mapa" aria-label="Amplia el mapa" onClick={() => setEnlarged(true)}><Icon name="expand" /></button>}
      {lineKeys.length > 0 && (
        <ul className="trip-map-keys" aria-label="Colors de la ruta">
          {lineKeys.map((k) => <li key={k.label}><span className="trip-map-line-swatch" style={{ background: k.color }} aria-hidden="true" />{k.label}</li>)}
        </ul>
      )}
      {big && placeList.length > 0 && !legendOpen && (
        <button type="button" className="trip-map-legend-show" aria-expanded={false} onClick={() => setLegendOpen(true)}>
          Llegenda <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6" /></svg>
        </button>
      )}
      {big && placeList.length > 0 && legendOpen && (
        <ul className="trip-map-places" id="trip-map-legend" aria-label="Llegenda del mapa">
          <li className="trip-map-legend-head">
            <button type="button" className="trip-map-legend-hide" aria-expanded={true} aria-controls="trip-map-legend" aria-label="Amaga la llegenda" title="Amaga la llegenda" onClick={() => setLegendOpen(false)}>
              Llegenda <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
            </button>
          </li>
          {placeList.map((p, i) => {
            const on = picked === i;
            return (
              <li key={p.label + i}>
                <button type="button" className={"trip-map-place" + (on ? " on" : "")} aria-pressed={on} title={on ? "Torna a veure tota la ruta" : "Apropa el mapa a aquest lloc"}
                  onClick={() => (on ? goHome(HOME_MS) : goTo(i, p.at))}>
                  {p.kind === "stop" ? <span className="trip-map-place-dot small stop" aria-hidden="true"><span /></span> : <PlaceDot icon={p.kind === "meet" ? "meet" : p.icon} gig={!!p.gig} color={p.color} />}
                  <span className="trip-map-place-name">{p.label}</span>
                </button>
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
type Legend = MapSpot & { kind?: "meet" | "stop" };
