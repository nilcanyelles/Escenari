// «Documents»: les fotos, els vídeos curts i la premsa del grup, en carpetes d'un sol nivell.
// De moment només hi ha la pantalla: encara no es poden pujar ni desar (vegeu GroupDrive).

export type DriveKind = "foto" | "video" | "premsa";
export type DriveFile = {
  id: string; kind: DriveKind; name: string; size: number; // bytes
  url: string; thumb?: string; // la miniatura: l'original no es baixa fins que s'obre
  seconds?: number; // els vídeos
  folderId: string | null;
  by: string; // qui l'ha pujat
};
export type DriveFolder = { id: string; name: string };
export type DriveData = { files: DriveFile[]; folders: DriveFolder[]; usage: DriveUsage | null };

/** El que pot pesar un vídeo. Hi caben els de 15 i 30 segons en Full HD, per a les xarxes. */
export const VIDEO_MAX = 50_000_000;

// ---------- L'espai ----------
/** Bytes: els del grup, per tipus, i els de tota l'app, que són els que compten per al límit. */
export type DriveUsage = { audios: number; scores: number; other: number; all: number; limit: number };

export const usageOf = (u: DriveUsage) => u.audios + u.scores + u.other;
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
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;

// ---------- Què es veu ----------
export type DriveFilter = "tot" | DriveKind;
/** Els fitxers triats: fotos i vídeos junts, en l'ordre que venen, i la premsa a part. */
export function shown(files: DriveFile[], filter: DriveFilter, folder: string | null): { media: DriveFile[]; press: DriveFile[] } {
  const here = files.filter((f) => (!folder || f.folderId === folder) && (filter === "tot" || f.kind === filter));
  return { media: here.filter((f) => f.kind !== "premsa"), press: here.filter((f) => f.kind === "premsa") };
}
