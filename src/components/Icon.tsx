// Icones de línia (SVG) de tota l'app. Mai emojis a la interfície: cada
// sistema els dibuixa a la seva manera. La mida segueix la del text (em) i el
// color, el del text (currentColor).
const PATHS = {
  user: <><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>,
  wheel: <><circle cx="12" cy="12" r="9.5" /><circle cx="12" cy="12" r="2.5" /><path d="M2.700 10.500l6.900 .700" /><path d="M21.300 10.500l-6.900 .700" /><path d="M12 14.500v7" /></>,
  van: <><path d="M2 17V7a1 1 0 0 1 1-1h11l5 5h2a1 1 0 0 1 1 1v5h-3" /><path d="M9 17h6" /><path d="M2 17h1" /><path d="M14 6v5h5" /><path d="M8 6v5H2" /><circle cx="6" cy="17.5" r="2.5" /><circle cx="17" cy="17.5" r="2.5" /></>,
  car: <><path d="M4 17H2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4h-2" /><path d="M4 11l2-5a2 2 0 0 1 1.9-1.3h8.2A2 2 0 0 1 18 6l2 5" /><path d="M9 17h6" /><circle cx="6.5" cy="17" r="2.5" /><circle cx="17.5" cy="17" r="2.5" /></>,
  bus: <><rect x="4" y="3" width="16" height="15" rx="2" /><path d="M4 11h16" /><path d="M12 3v8" /><path d="M7 18v3" /><path d="M17 18v3" /><path d="M8 14.5h.01" /><path d="M16 14.5h.01" /></>,
  train: <><rect x="5" y="3" width="14" height="14" rx="4" /><path d="M5 11h14" /><path d="M9 7h6" /><path d="M8.5 14h.01" /><path d="M15.5 14h.01" /><path d="M8 17l-3 4" /><path d="M16 17l3 4" /><path d="M7 20h10" /></>,
  plane: <path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.500 1.500L13 8 4.800 6.200c-.5-.1-.9.1-1.100.5l-.3.5c-.2.5-.1 1 .3 1.300L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.500 5.300c.3.4.8.5 1.300.3l.5-.2c.4-.3.6-.7.5-1.200z" />,
  ship: <><path d="M2 20c1.300 1 2.500 1 3.800 0s2.500-1 3.800 0 2.500 1 3.800 0 2.500-1 3.800 0 2.500 1 3.800 0" /><path d="M4.500 17L3 12l9-3 9 3-1.500 5" /><path d="M6 11V6h12v5" /><path d="M12 2v4" /></>,
  compass: <><circle cx="12" cy="12" r="10" /><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" /></>,
  pencil: <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />,
  mail: <><rect x="2.500" y="4.500" width="19" height="15" rx="2" /><path d="M3 6.500l9 6.500 9-6.500" /></>,
  whatsapp: <path d="M3 21l1.700-4.900A9 9 0 1 1 8 19.400z" />,
  moon: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />,
  sun: <><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2.500" /><path d="M12 19.500V22" /><path d="M4.900 4.900l1.800 1.800" /><path d="M17.300 17.300l1.800 1.800" /><path d="M2 12h2.500" /><path d="M19.500 12H22" /><path d="M4.900 19.100l1.800-1.800" /><path d="M17.300 6.700l1.800-1.800" /></>,
  sleep: <><path d="M13 4h7l-7 8h7" /><path d="M4 13h5l-5 6h5" /></>,
  check: <polyline points="20 6 9 17 4 12" />,
  exclamation: <><path d="M12 4v10" /><path d="M12 19.5h.01" /></>,
  expand: <><path d="M15 3h6v6" /><path d="M9 21H3v-6" /><path d="M21 3l-7 7" /><path d="M3 21l7-7" /></>,
  clock: <><circle cx="12" cy="12" r="9.5" /><path d="M12 7v5l3 2" /></>,
  road: <><path d="M5 21 9 3" /><path d="M19 21 15 3" /><path d="M12 5v2" /><path d="M12 11v2" /><path d="M12 17v2" /></>,
  trash: <><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M10 11v6" /><path d="M14 11v6" /></>,
  x: <><path d="M18 6 6 18" /><path d="M6 6l12 12" /></>,
  lock: <><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M16 13H8" /><path d="M16 17H8" /></>,
  calendar: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4" /><path d="M8 2v4" /><path d="M3 10h18" /></>,
  hand: <><path d="M18 11V6a2 2 0 0 0-4 0v5" /><path d="M14 10V4a2 2 0 0 0-4 0v6" /><path d="M10 10.500V6a2 2 0 0 0-4 0v8" /><path d="M18 8a2 2 0 0 1 4 0v6a8 8 0 0 1-8 8h-2c-2.800 0-4.500-.9-6-2.300l-3.600-3.600a2 2 0 0 1 2.800-2.800L7 15" /></>,
  headphones: <><path d="M3 18v-6a9 9 0 0 1 18 0v6" /><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3z" /><path d="M3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" /></>,
  search: <><circle cx="11" cy="11" r="8" /><path d="M21 21l-4.350-4.350" /></>,
  sliders: <><path d="M4 21v-7" /><path d="M4 10V3" /><path d="M12 21v-9" /><path d="M12 8V3" /><path d="M20 21v-5" /><path d="M20 12V3" /><path d="M1 14h6" /><path d="M9 8h6" /><path d="M17 16h6" /></>,
  play: <polygon points="6 4 20 12 6 20 6 4" fill="currentColor" />,
  pause: <><rect x="6" y="4" width="4" height="16" fill="currentColor" /><rect x="14" y="4" width="4" height="16" fill="currentColor" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7.540.540l3-3a5 5 0 0 0-7.070-7.070l-1.720 1.710" /><path d="M14 11a5 5 0 0 0-7.540-.540l-3 3a5 5 0 0 0 7.070 7.070l1.710-1.710" /></>,
  music: <><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></>,
  sparkles: <><path d="M12 3l1.900 5.600a2 2 0 0 0 1.300 1.300L21 12l-5.800 2.100a2 2 0 0 0-1.300 1.300L12 21l-1.900-5.600a2 2 0 0 0-1.300-1.300L3 12l5.800-2.100a2 2 0 0 0 1.300-1.300z" /><path d="M19 3v4" /><path d="M21 5h-4" /></>,
  camera: <><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></>,
  home: <path d="M3 10.500 12 3l9 7.500V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  building: <><rect x="5" y="2" width="14" height="20" rx="2" /><path d="M9 22v-4h6v4" /><path d="M9 6h.01" /><path d="M15 6h.01" /><path d="M9 10h.01" /><path d="M15 10h.01" /><path d="M9 14h.01" /><path d="M15 14h.01" /></>,
  alert: <><path d="M10.290 3.860L1.820 18a2 2 0 0 0 1.710 3h16.940a2 2 0 0 0 1.710-3L13.710 3.860a2 2 0 0 0-3.420 0z" /><path d="M12 9v4" /><path d="M12 17h.01" /></>,
  barrier: <><rect x="2" y="6" width="20" height="8" rx="1" /><path d="M17 14v7" /><path d="M7 14v7" /><path d="M17 3v3" /><path d="M7 3v3" /><path d="M10 14L2.300 6.300" /><path d="M14 6l7.700 7.700" /><path d="M8 6l8 8" /></>,
  map: <><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21 3 6" /><path d="M9 3v15" /><path d="M15 6v15" /></>,
  pin: <><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></>,
  film: <><rect x="2" y="2" width="20" height="20" rx="2" /><path d="M7 2v20" /><path d="M17 2v20" /><path d="M2 12h20" /><path d="M2 7h5" /><path d="M2 17h5" /><path d="M17 17h5" /><path d="M17 7h5" /></>,
  image: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.500" cy="8.500" r="1.500" /><path d="M21 15l-5-5L5 21" /></>,
  paperclip: <path d="M21.440 11.050l-9.190 9.190a6 6 0 0 1-8.490-8.490l9.190-9.190a4 4 0 0 1 5.660 5.660l-9.200 9.190a2 2 0 0 1-2.830-2.830l8.490-8.480" />,
  receipt: <><path d="M4 2v20l2.500-1.500L9 22l3-1.500L15 22l2.500-1.500L20 22V2l-2.500 1.500L15 2l-3 1.500L9 2 6.500 3.500z" /><path d="M8 9h8" /><path d="M8 14h8" /></>,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M7 10l5 5 5-5" /><path d="M12 15V3" /></>,
  upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M17 8l-5-5-5 5" /><path d="M12 3v12" /></>,
  mic: <><path d="M12 1a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v1a7 7 0 0 1-14 0v-1" /><path d="M12 18v4" /><path d="M8 22h8" /></>,
  drum: <><ellipse cx="12" cy="10" rx="9" ry="4" /><path d="M3 10v7c0 2.200 4 4 9 4s9-1.800 9-4v-7" /><path d="M8 13.600v7" /><path d="M16 13.600v7" /><path d="M3 2l8 7" /><path d="M21 2l-8 7" /></>,
  users: <><circle cx="9" cy="7.500" r="4" /><path d="M1.500 21a7.500 7.500 0 0 1 15 0" /><path d="M16 3.800a4 4 0 0 1 0 7.400" /><path d="M19 14.200a7.500 7.500 0 0 1 3.500 6.800" /></>,
  eye: <><path d="M1.500 12S5.500 4.500 12 4.500 22.500 12 22.500 12 18.500 19.500 12 19.500 1.500 12 1.500 12z" /><circle cx="12" cy="12" r="3" /></>,
  utensils: <><path d="M3 2v7c0 1.100 0.900 2 2 2h4a2 2 0 0 0 2-2V2" /><path d="M7 2v20" /><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.100 0.900 2 2 2h3Zm0 0v7" /></>,
  refresh: <><path d="M21 3v6h-6" /><path d="M20.500 9A9 9 0 1 0 21 13.500" /></>,
  external: <><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><path d="M15 3h6v6" /><path d="M10 14L21 3" /></>,
  edit: <><path d="M12 20h9" /><path d="M16.500 3.500a2.120 2.120 0 0 1 3 3L7 19l-4 1 1-4z" /></>,
  // Ajuda, cercador i menú del perfil (capçalera).
  help: <><circle cx="12" cy="12" r="10" /><path d="M9.100 9a3 3 0 0 1 5.800 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></>,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></>,
  back: <><path d="M19 12H5" /><path d="M12 19l-7-7 7-7" /></>,
  prev: <path d="M15 18l-6-6 6-6" />,
  next: <path d="M9 18l6-6-6-6" />,
  enter: <><path d="M9 10l-5 5 5 5" /><path d="M20 4v7a4 4 0 0 1-4 4H4" /></>,
  loader: <path d="M21 12a9 9 0 1 1-6.200-8.560" />,
  swap: <><path d="M16 3l4 4-4 4" /><path d="M20 7H4" /><path d="M8 21l-4-4 4-4" /><path d="M4 17h16" /></>,
  key: <><circle cx="7.500" cy="15.500" r="5.500" /><path d="M21 2l-9.600 9.600" /><path d="M15.500 7.500l3 3L22 7l-3-3" /></>,
} as const;

export type IconName = keyof typeof PATHS;

export default function Icon({ name, size = "1.15em", className }: { name: IconName; size?: number | string; className?: string }) {
  return (
    <svg className={"ico" + (className ? " " + className : "")} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>
  );
}
