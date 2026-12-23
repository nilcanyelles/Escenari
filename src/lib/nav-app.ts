// App de navegació preferida per obrir les ubicacions del full de ruta.
// Es guarda al perfil (profiles.nav_app) i, perquè els components client
// que en depenen (RouteSheetPreviewDoc, que es fa servir des de molts
// llocs de l'app) no hagin d'anar-la a buscar amb una consulta pròpia,
// també en una cookie llegible pel navegador — es posa a l'instant de
// desar-la des de /artista/perfil (vegeu standalone-actions.ts).
export type NavApp = "google" | "waze" | "apple";
export const NAV_APP_COOKIE = "escenari_nav_app";
export const NAV_APP_OPTIONS: { value: NavApp; label: string }[] = [
  { value: "google", label: "Google Maps" },
  { value: "waze", label: "Waze" },
  { value: "apple", label: "Apple Maps" },
];

export function isNavApp(v: string | undefined | null): v is NavApp {
  return v === "google" || v === "waze" || v === "apple";
}

// placeId: l'identificador de Google, si el lloc ve d'un enllaç seu.
export type MapPoint = { lat?: number | null; lon?: number | null; placeId?: string };

// Enllaç per obrir una ubicació amb l'app triada. "at": el punt exacte, si se
// sap; amb només el text, un nom repetit marcaria uns quants llocs.
export function mapsHrefFor(navApp: string | undefined, query: string, at?: MapPoint | null): string {
  const point = at && typeof at.lat === "number" && typeof at.lon === "number" ? `${at.lat},${at.lon}` : "";
  const q = encodeURIComponent(query);
  if (point && navApp === "waze") return `https://waze.com/ul?ll=${point}&navigate=yes`;
  if (point && navApp === "apple") return `https://maps.apple.com/?ll=${point}&q=${q || point}`;
  if (point && at?.placeId) return `https://www.google.com/maps/search/?api=1&query=${q || encodeURIComponent(point)}&query_place_id=${encodeURIComponent(at.placeId)}`;
  if (point) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(point)}`;
  if (navApp === "waze") return `https://waze.com/ul?q=${q}&navigate=yes`;
  if (navApp === "apple") return `https://maps.apple.com/?q=${q}`;
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}

// Només des del client (document.cookie no existeix al servidor).
export function readNavAppCookie(): NavApp {
  if (typeof document === "undefined") return "google";
  const m = document.cookie.match(/(?:^|;\s*)escenari_nav_app=([^;]+)/);
  const v = m ? decodeURIComponent(m[1]) : "";
  return isNavApp(v) ? v : "google";
}
