import type { ExpressionSpecification, StyleSpecification } from "maplibre-gl";

// Mapa de fons fosc amb el just per situar-se: terra, aigua, carreteres (amb
// el codi: AP-7, C-58…) i noms de poblacions, en català quan n'hi ha. Molt a
// prop, també els edificis, els carrers petits i el nom dels carrers. Les dades
// són d'OpenStreetMap, servides per OpenFreeMap (gratuït i sense clau).
const NAME: ExpressionSpecification = ["coalesce", ["get", "name:ca"], ["get", "name:latin"], ["get", "name"]];
const HALO = "#10151e";
const road = (classes: string[]): ExpressionSpecification => ["in", ["get", "class"], ["literal", classes]];
const width = (a: number, b: number): ExpressionSpecification => ["interpolate", ["exponential", 1.4], ["zoom"], 6, a, 14, b, 18, b * 4];
const towns = (id: string, classes: string[], minzoom: number, color: string, a: number, b: number) => ({
  id, type: "symbol" as const, source: "omt", "source-layer": "place", minzoom,
  filter: ["in", ["get", "class"], ["literal", classes]] as ExpressionSpecification,
  layout: {
    "text-field": NAME, "text-font": ["Noto Sans Regular"], "text-max-width": 8, "text-padding": 2,
    // Si el seu lloc ja està ocupat, el nom es mou una mica en comptes de desaparèixer.
    "text-variable-anchor": ["center", "bottom", "top", "left", "right"] as ("center" | "bottom" | "top" | "left" | "right")[], "text-radial-offset": 0.9,
    "text-size": ["interpolate", ["linear"], ["zoom"], 6, a, 13, b] as ExpressionSpecification,
    "symbol-sort-key": ["get", "rank"] as ExpressionSpecification,
  },
  paint: { "text-color": color, "text-halo-color": HALO, "text-halo-width": 1.4 },
});

export const DARK_MAP: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: { omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
  layers: [
    { id: "land", type: "background", paint: { "background-color": "#1b212c" } },
    { id: "wood", type: "fill", source: "omt", "source-layer": "landcover", filter: ["==", ["get", "class"], "wood"], paint: { "fill-color": "#1d2a2b", "fill-opacity": 0.7 } },
    { id: "urban", type: "fill", source: "omt", "source-layer": "landuse", filter: road(["residential", "suburb", "neighbourhood", "industrial", "commercial"]), paint: { "fill-color": "#29303d" } },
    { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": "#10203a" } },
    { id: "border", type: "line", source: "omt", "source-layer": "boundary", filter: ["all", ["<=", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]], paint: { "line-color": "#5a6478", "line-width": 0.8, "line-dasharray": [3, 3] } },
    { id: "building", type: "fill", source: "omt", "source-layer": "building", minzoom: 14, paint: { "fill-color": "#2f3746", "fill-opacity": 0.8 } },
    { id: "road-service", type: "line", source: "omt", "source-layer": "transportation", minzoom: 14, filter: road(["service", "track", "path"]), paint: { "line-color": "#323a49", "line-width": ["interpolate", ["linear"], ["zoom"], 14, 0.5, 18, 3] } },
    { id: "road-small", type: "line", source: "omt", "source-layer": "transportation", minzoom: 10, filter: road(["tertiary", "minor"]), paint: { "line-color": "#363e4e", "line-width": width(0.2, 2.5) } },
    { id: "road-mid", type: "line", source: "omt", "source-layer": "transportation", minzoom: 7, filter: road(["primary", "secondary"]), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#566077", "line-width": width(0.5, 4) } },
    { id: "road-main", type: "line", source: "omt", "source-layer": "transportation", filter: road(["motorway", "trunk"]), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#a3865a", "line-width": width(0.8, 5.5) } },
    { id: "road-ref", type: "symbol", source: "omt", "source-layer": "transportation_name", minzoom: 7, filter: ["all", road(["motorway", "trunk", "primary"]), ["has", "ref"], ["<=", ["length", ["get", "ref"]], 7]], layout: { "symbol-placement": "line", "symbol-spacing": 260, "text-field": ["get", "ref"], "text-font": ["Noto Sans Regular"], "text-size": 10, "text-rotation-alignment": "viewport", "text-padding": 12 }, paint: { "text-color": "#d9bf93", "text-halo-color": HALO, "text-halo-width": 1.6 } },
    { id: "street-name", type: "symbol", source: "omt", "source-layer": "transportation_name", minzoom: 15, filter: ["all", road(["minor", "tertiary", "secondary", "primary", "service"]), ["has", "name"]], layout: { "symbol-placement": "line", "text-field": NAME, "text-font": ["Noto Sans Regular"], "text-size": 11, "text-padding": 4 }, paint: { "text-color": "#9aa4b6", "text-halo-color": HALO, "text-halo-width": 1.4 } },
    towns("village", ["village"], 9.5, "#a9b2c3", 9, 12),
    towns("town", ["town"], 7, "#c6cddb", 10, 14),
    towns("city", ["city"], 4, "#e6eaf2", 12, 17),
  ],
};

// El mateix mapa en clar, per al mode clar: només en canvien els colors.
const LIGHT: Record<string, string> = {
  [HALO]: "#ffffff", "#1b212c": "#f3f1ec", "#1d2a2b": "#d9e8d3", "#29303d": "#e7e4de", "#10203a": "#b9d7ee",
  "#5a6478": "#9a93ad", "#2f3746": "#dbd7cf", "#323a49": "#ffffff", "#363e4e": "#ffffff", "#566077": "#ffffff",
  "#a3865a": "#f0b95c", "#d9bf93": "#7a5410", "#9aa4b6": "#5c6374", "#a9b2c3": "#5c6374", "#c6cddb": "#474d5e", "#e6eaf2": "#262b3a",
};
export const LIGHT_MAP: StyleSpecification = JSON.parse(
  JSON.stringify(DARK_MAP).replace(/#[0-9a-f]{6}/g, (c) => LIGHT[c] || c)
);
