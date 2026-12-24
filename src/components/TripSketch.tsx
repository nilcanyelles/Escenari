"use client";

import { useMemo } from "react";
import { MAP_REGIONS, type MapRegionKey } from "@/lib/map-regions";
import { arrivalPoint, hasOwnGoal, meetingPoint, modeMeta, placeLabel, type Trip, type TripConcert } from "@/lib/trips";
import type { TripLine } from "@/lib/trips-data";

const W = 400, H = 236, PAD = 34;
const REGIONS = (Object.keys(MAP_REGIONS) as MapRegionKey[]).filter((k) => k !== "paisos_catalans" && k !== "espanya");

type Pin = { key: string; x: number; y: number; label: string; end: boolean };

// Nom curt d'un lloc, perquè hi càpiga al mapa.
export function shortPlace(label: string): string {
  const short = label.split(",")[0].trim();
  return short.length > 24 ? short.slice(0, 23) + "…" : short;
}

// Croquis dels viatges sense cap mapa de fons: el que surt si el de TripMap no
// es pot carregar (sense connexió amb el servei, o un navegador sense WebGL).
export default function TripSketch({ lines, trips, concerts }: { lines: TripLine[]; trips: Trip[]; concerts: TripConcert[] }) {
  const view = useMemo(() => {
    const all = lines.flatMap((l) => l.line);
    const lons = all.map((p) => p[0]), lats = all.map((p) => p[1]);
    const midLon = (Math.min(...lons) + Math.max(...lons)) / 2, midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const cos = Math.cos((midLat * Math.PI) / 180);
    // Un viatge molt curt no s'amplia més enllà d'uns 6 km d'ample.
    const scale = Math.min(
      (W - PAD * 2) / Math.max((Math.max(...lons) - Math.min(...lons)) * cos, 0.05),
      (H - PAD * 2) / Math.max(Math.max(...lats) - Math.min(...lats), 0.025),
    );
    const at = ([lon, lat]: [number, number]): [number, number] => [W / 2 + (lon - midLon) * cos * scale, H / 2 - (lat - midLat) * scale];
    const path = (pts: [number, number][]) => pts.map((p, i) => (i ? "L" : "M") + at(p).map((n) => n.toFixed(1)).join(" ")).join("");
    const halfLon = W / 2 / cos / scale, halfLat = H / 2 / scale;
    const land = REGIONS.filter((k) => {
      const b = MAP_REGIONS[k].bbox;
      return b[0] < midLon + halfLon && b[2] > midLon - halfLon && b[1] < midLat + halfLat && b[3] > midLat - halfLat;
    }).map((k) => ({ key: k, d: MAP_REGIONS[k].rings.map((r) => path(r) + "Z").join("") }));

    const pins: Pin[] = [];
    const pin = (lat: number, lon: number, label: string, end: boolean) => {
      const [x, y] = at([lon, lat]);
      const same = pins.find((p) => Math.hypot(p.x - x, p.y - y) < 5);
      if (!same) pins.push({ key: `${x},${y}`, x, y, label, end });
      else if (end && !same.end) { same.end = true; same.label = label; }
    };
    const paths = lines.flatMap((l) => {
      const t = trips.find((v) => v.id === l.tripId), x = t?.transports.find((v) => v.id === l.transportId);
      if (!t || !x) return [];
      pin(l.from.lat, l.from.lon, placeLabel(meetingPoint(t, x, concerts)), !!t.fromConcertId);
      pin(l.to.lat, l.to.lon, placeLabel(arrivalPoint(t, x, concerts)), !!t.toConcertId && !hasOwnGoal(x));
      return [{ key: l.tripId + l.transportId, d: path(l.line), road: l.road, name: modeMeta(x.mode).label }];
    });
    // Els noms van cap a dins del mapa i, si dos es trepitgen, el segon baixa.
    const placed: { x1: number; x2: number; y: number }[] = [];
    const labels = [...pins].sort((a, b) => Number(b.end) - Number(a.end)).map((p) => {
      const text = shortPlace(p.label);
      const left = p.x > W / 2, w = text.length * 7.8;
      const x = left ? p.x - 11 : p.x + 11, x1 = left ? x - w : x;
      let y = p.y + 4;
      while (placed.some((o) => Math.abs(o.y - y) < 15 && o.x1 < x1 + w && o.x2 > x1)) y += 15;
      placed.push({ x1, x2: x1 + w, y });
      return { ...p, text, left, lx: x, ly: y };
    });
    return { land, paths, labels };
  }, [lines, trips, concerts]);

  return (
    <div className="trip-map-box">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={"Mapa del viatge: " + view.labels.map((p) => p.label).join(", ")}>
        {view.land.map((r) => <path key={r.key} d={r.d} className="trip-map-land" />)}
        {view.paths.map((p) => <path key={p.key} d={p.d} className={"trip-map-line" + (p.road ? "" : " guess")}><title>{p.name}</title></path>)}
        {view.labels.map((p) => <circle key={p.key} cx={p.x} cy={p.y} r={p.end ? 6.5 : 5} className={"trip-map-pin" + (p.end ? " end" : "")} />)}
        {view.labels.map((p) => <text key={p.key} x={p.lx} y={p.ly} textAnchor={p.left ? "end" : "start"} className={"trip-map-label" + (p.end ? " end" : "")}>{p.text}</text>)}
      </svg>
    </div>
  );
}
