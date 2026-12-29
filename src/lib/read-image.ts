/** Llegeix una imatge i la redimensiona (256 px màx.) perquè el dataURL que va a la base de dades sigui petit. */
export function readImage(file: File | undefined, set: (dataUrl: string) => void, max = 256) {
  if (!file) return;
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    set(canvas.toDataURL("image/png"));
    URL.revokeObjectURL(url);
  };
  img.src = url;
}
