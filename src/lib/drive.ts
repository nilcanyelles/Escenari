// «Documents»: el drive del grup. Fotos, vídeos curts i documents, en carpetes d'un sol nivell.
// Aquí hi ha el que comparteixen la pantalla i el servidor (vegeu GroupDrive i drive-actions).

export type DriveKind = "foto" | "video" | "document";
export type DriveFile = {
  id: string; kind: DriveKind; name: string; size: number; // bytes
  url: string; thumb?: string; // la miniatura: l'original no es baixa fins que s'obre
  seconds?: number; // els vídeos
  folderId: string | null;
  by: string; // qui l'ha pujat
  mine?: boolean; // qui mira el pot canviar i eliminar: l'ha pujat, o és admin
};
export type DriveFolder = { id: string; name: string; mine?: boolean };
export type DriveData = {
  files: DriveFile[]; folders: DriveFolder[]; usage: DriveUsage | null;
  ready?: boolean; // la taula ja hi és; si no, afegir avisa «Ben aviat»
  canAdd?: boolean;
};

// ---------- Què s'hi pot pujar ----------
/** El que pot pesar un vídeo. Hi caben els de 15 i 30 segons en Full HD, per a les xarxes. */
export const VIDEO_MAX = 50_000_000;
export const DRIVE_MAX: Record<DriveKind, number> = { foto: 15_000_000, video: VIDEO_MAX, document: 25_000_000 };
const office = "application/vnd.openxmlformats-officedocument.", open = "application/vnd.oasis.opendocument.";
// Per l'extensió, i només aquestes: cap no executa res en obrir-se.
const TYPES: Record<string, [DriveKind, string]> = {
  jpg: ["foto", "image/jpeg"], jpeg: ["foto", "image/jpeg"], png: ["foto", "image/png"], webp: ["foto", "image/webp"], gif: ["foto", "image/gif"],
  mp4: ["video", "video/mp4"], m4v: ["video", "video/mp4"], mov: ["video", "video/quicktime"], webm: ["video", "video/webm"],
  pdf: ["document", "application/pdf"], doc: ["document", "application/msword"], docx: ["document", office + "wordprocessingml.document"], odt: ["document", open + "text"],
  xls: ["document", "application/vnd.ms-excel"], xlsx: ["document", office + "spreadsheetml.sheet"], ods: ["document", open + "spreadsheet"],
  ppt: ["document", "application/vnd.ms-powerpoint"], pptx: ["document", office + "presentationml.presentation"], odp: ["document", open + "presentation"],
  // Logos per a impremta. Un SVG pot portar codi: es desa com un fitxer qualsevol, i només es descarrega.
  svg: ["document", "application/octet-stream"], ai: ["document", "application/postscript"], eps: ["document", "application/postscript"], psd: ["document", "image/vnd.adobe.photoshop"],
};
const ext = (name: string) => (/\.([a-z0-9]+)$/i.exec(name.trim())?.[1] || "").toLowerCase();
export function typeOf(name: string): { kind: DriveKind; mime: string } | null {
  const e = ext(name), t = Object.hasOwn(TYPES, e) ? TYPES[e] : null;
  return t && { kind: t[0], mime: t[1] };
}
/** Les fotos de l'iPhone: el navegador les passa a JPEG abans de pujar-les. */
export const isHeic = (name: string) => /^hei[cf]$/.test(ext(name));
/** El que accepta el selector de fitxers. Al mòbil, obre també la galeria. */
export const ACCEPT = ["image/*", "video/*", ...Object.keys(TYPES).filter((e) => TYPES[e][0] === "document").map((e) => "." + e)].join(",");
/** Els que el navegador sap ensenyar. La resta es descarreguen. */
export const opens = (name: string) => ext(name) === "pdf";
export const BAD_TYPE = "Aquest tipus de fitxer no s'hi pot pujar";
/** Per què no es pot pujar, o res si es pot. Ho miren la pantalla, en triar-lo, i el servidor. */
export function uploadProblem(name: string, size: number): string {
  const t = typeOf(name);
  if (!t) return BAD_TYPE;
  if (!Number.isSafeInteger(size) || size <= 0) return "El fitxer és buit";
  return size > DRIVE_MAX[t.kind] ? `Pesa ${megas(size)}: el màxim són ${megas(DRIVE_MAX[t.kind])}` : "";
}
/** El nom al magatzem: sense accents ni espais (els enllaços signats no els admeten). */
export function plainName(name: string): string {
  const e = ext(name), base = name.slice(0, e ? -(e.length + 1) : undefined).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return (base || "fitxer") + (e ? "." + e : "");
}
/** El nom nou d'un fitxer: l'extensió no es perd mai. */
export function renamed(old: string, next: string): string {
  const e = ext(old), base = next.trim().replace(/\s+/g, " ").slice(0, 150);
  return !base ? old : e && ext(base) !== e ? base + "." + e : base;
}

// ---------- L'espai ----------
/** Bytes: els del grup, per tipus, i els de tota l'app, que són els que compten per al límit. */
export type DriveUsage = { audios: number; scores: number; other: number; photos?: number; videos?: number; press?: number; all: number; limit: number };

export const usageOf = (u: DriveUsage) => u.audios + u.scores + u.other + (u.photos || 0) + (u.videos || 0) + (u.press || 0);
/** «good»: n'hi ha de sobres; «low»: se n'ha gastat el 80 %; «full»: no hi cap res més. */
export function spaceState(u: DriveUsage): "good" | "low" | "full" {
  const part = u.all / u.limit;
  return part >= 1 ? "full" : part >= 0.8 ? "low" : "good";
}
/** «0,4 MB», «46 MB», «1,2 GB», com ho compta Vercel (1 MB = un milió de bytes). */
export function megas(bytes: number): string {
  const gb = bytes >= 1e9, n = bytes / (gb ? 1e9 : 1e6);
  const text = (n > 0 && n < 0.1 ? 0.1 : n).toFixed(n < 10 && n > 0 ? 1 : 0).replace(".", ",").replace(/,0$/, "");
  return text + (gb ? " GB" : " MB");
}
/** «0:32», la durada d'un vídeo. */
export const clock = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;

// ---------- Què es veu ----------
/** Pot ser un logo o un cartell amb transparència: es veu sencer, sobre gris, i no retallat. */
export const isClear = (name: string) => /^(png|webp)$/.test(ext(name));
/** El que hi ha en una carpeta, o solt a Documents (null): fotos i vídeos junts, i els documents a part. */
export function inFolder(files: DriveFile[], folder: string | null): { media: DriveFile[]; docs: DriveFile[] } {
  const here = files.filter((f) => f.folderId === folder);
  return { media: here.filter((f) => f.kind !== "document"), docs: here.filter((f) => f.kind === "document") };
}
/** La portada d'una carpeta: quatre fotos si n'hi ha prou; si no, una. */
export function coverOf(files: DriveFile[], folder: string): DriveFile[] {
  const all = files.filter((f) => f.folderId === folder && f.thumb);
  return all.slice(0, all.length >= 4 ? 4 : 1);
}
