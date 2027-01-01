import { isHeic, typeOf } from "./drive";

// El que es fa al navegador abans de pujar una cosa a «Documents»: encongir les fotos, passar les de
// l'iPhone (HEIC) a JPEG i fer la miniatura. Així ocupen poc i obrir la graella no baixa els originals.

export type Prepared = { file: Blob; name: string; thumb?: Blob; seconds?: number };
const SIDE = 2560, MINI = 480, LIGHT = 1_500_000; // una foto que ja és lleugera es puja tal com és

/** La mida nova, sense passar del costat més llarg i sense engrandir mai. */
export function fitSide(w: number, h: number, side: number): [number, number] {
  const k = Math.min(1, side / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

function draw(from: CanvasImageSource, w: number, h: number, side: number, type: string, quality: number): Promise<Blob | null> {
  const canvas = document.createElement("canvas"), c = canvas.getContext("2d");
  [canvas.width, canvas.height] = fitSide(w, h, side);
  if (!c) return Promise.resolve(null);
  if (type === "image/jpeg") { c.fillStyle = side === MINI ? "#84848e" : "#fff"; c.fillRect(0, 0, canvas.width, canvas.height); } // el que era transparent: en gris, es veu tant un logo blanc com un de negre
  c.drawImage(from, 0, 0, canvas.width, canvas.height);
  return new Promise((done) => canvas.toBlob(done, type, quality));
}

async function photo(file: File): Promise<Prepared> {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    await img.decode().catch(() => { throw new Error(isHeic(file.name) ? "Aquest navegador no pot obrir fotos HEIC. Puja-la des del mòbil" : "No s'ha pogut obrir aquesta foto"); });
    const w = img.naturalWidth, h = img.naturalHeight, mini = await draw(img, w, h, MINI, "image/jpeg", 0.78), thumb = mini || undefined;
    const mime = typeOf(file.name)?.mime;
    if (mime === "image/gif" || (mime && file.size <= LIGHT)) return { file, name: file.name, thumb };
    if (mime === "image/png") { // amb transparència, si no pesa massa
      const png = await draw(img, w, h, SIDE, "image/png", 1);
      if (png && png.size <= 4_000_000) return { file: png.size < file.size ? png : file, name: file.name, thumb };
    }
    const small = await draw(img, w, h, SIDE, "image/jpeg", 0.85);
    if (!small) throw new Error("No s'ha pogut preparar aquesta foto");
    return { file: small, name: file.name.replace(/\.[^.]+$/, "") + ".jpg", thumb };
  } finally { URL.revokeObjectURL(url); }
}

// La durada i una imatge del principi. Si el navegador no el sap obrir (alguns MOV), es puja igualment, sense.
async function video(file: File): Promise<Prepared> {
  const url = URL.createObjectURL(file), v = document.createElement("video");
  const wait = (event: string) => new Promise<boolean>((done) => {
    const end = (ok: boolean) => () => { window.clearTimeout(t); done(ok); }, t = window.setTimeout(end(false), 6000);
    v.addEventListener(event, end(true), { once: true });
    v.addEventListener("error", end(false), { once: true });
  });
  try {
    v.muted = true; v.playsInline = true; v.preload = "auto";
    const loaded = wait("loadeddata");
    v.src = url; v.load();
    if (!(await loaded)) return { file, name: file.name };
    const seconds = Number.isFinite(v.duration) ? v.duration : undefined, there = wait("seeked");
    v.currentTime = Math.min(1, (seconds || 0) / 3);
    const thumb = (await there) && v.videoWidth ? await draw(v, v.videoWidth, v.videoHeight, MINI, "image/jpeg", 0.78) : null;
    return { file, name: file.name, thumb: thumb || undefined, seconds };
  } finally { v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); }
}

export function prepare(file: File): Promise<Prepared> {
  const kind = isHeic(file.name) ? "foto" : typeOf(file.name)?.kind;
  return kind === "foto" ? photo(file) : kind === "video" ? video(file) : Promise.resolve({ file, name: file.name });
}
