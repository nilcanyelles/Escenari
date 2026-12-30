import { removeSimpleBackground } from "@/lib/image-bg-remove";
import { logoBounds, logoShape } from "@/lib/logo";

// Prepara un logo tot sol, sense preguntar res: si té un fons pla el treu, en retalla el marge
// buit i en dona la forma («amplada:alçada»). El dibuix hi surt sempre sencer: si és més alt
// que ample, o molt llarg, s'hi deixa aire transparent. Falla si la imatge no es pot obrir.
export async function fitLogo(file: File): Promise<{ file: File; aspect: string }> {
  const name = file.name.replace(/\.[a-zA-Z0-9]+$/, "") + ".png";
  const png = (c: HTMLCanvasElement) => new Promise<File>((ok, ko) => c.toBlob((b) => (b ? ok(new File([b], name, { type: "image/png" })) : ko(new Error("logo"))), "image/png"));
  const paint = async (src: File, area: (img: HTMLImageElement) => { w: number; h: number; draw: (g: CanvasRenderingContext2D) => void }) => {
    const url = URL.createObjectURL(src);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const { w, h, draw } = area(img), c = document.createElement("canvas");
      c.width = w; c.height = h;
      draw(c.getContext("2d", { willReadFrequently: true })!);
      return c;
    } finally { URL.revokeObjectURL(url); }
  };
  // Un SVG no té mida pròpia: es dibuixa gran. La resta, mai més gran del que és.
  const whole = await paint(file, (img) => {
    const W = img.naturalWidth || 1000, H = img.naturalHeight || 1000, k = (file.type === "image/svg+xml" ? 1200 : Math.min(1400, Math.max(W, H))) / Math.max(W, H);
    const w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
    return { w, h, draw: (g) => g.drawImage(img, 0, 0, w, h) };
  });
  const clean = await removeSimpleBackground(await png(whole));
  const flat = await paint(clean, (img) => ({ w: whole.width, h: whole.height, draw: (g) => g.drawImage(img, 0, 0) }));
  const b = logoBounds(flat.getContext("2d")!.getImageData(0, 0, flat.width, flat.height).data, flat.width, flat.height);
  const w = Math.max(1, Math.round(b.w * flat.width)), h = Math.max(1, Math.round(b.h * flat.height)), shape = logoShape(w, h);
  const out = document.createElement("canvas");
  out.width = shape.w; out.height = shape.h;
  out.getContext("2d")!.drawImage(flat, Math.round(b.x * flat.width), Math.round(b.y * flat.height), w, h, Math.round((shape.w - w) / 2), Math.round((shape.h - h) / 2), w, h);
  return { file: await png(out), aspect: shape.w + ":" + shape.h };
}
