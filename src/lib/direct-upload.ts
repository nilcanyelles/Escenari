// Directe del navegador al magatzem: pel nostre servidor no hi passa el fitxer, només el permís.
export async function sendDirect({ path, mime, pass, file, signal, onPart }: { path: string; mime: string; pass: string; file: Blob; signal?: AbortSignal; onPart: (part: number) => void }): Promise<void> {
  const { put } = await import("@vercel/blob/client");
  await put(path, file, { access: "private", token: pass, contentType: mime, abortSignal: signal, onUploadProgress: (e) => onPart(e.percentage / 100) });
}
