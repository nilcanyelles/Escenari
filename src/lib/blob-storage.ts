import { put, get, del, list, head, issueSignedToken, presignUrl } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { spaceKeeper } from "./blob-space";

// Emmagatzematge de fitxers fora de Postgres (Vercel Blob), privat: cada
// lectura/escriptura passa pel servidor amb el BLOB_READ_WRITE_TOKEN, mai
// s'exposa una URL directa al navegador. Així les baixades (àudios,
// partitures, imatges...) ja no consumeixen la quota de transferència de
// Neon — abans es guardaven com a bytea dins la mateixa base de dades.

// Es compta el magatzem mateix, i no les fitxes de la base de dades: hi pot haver fitxers sense fitxa.
const space = spaceKeeper(async () => {
  let bytes = 0, cursor: string | undefined;
  do {
    const page = await list({ cursor, limit: 1000 });
    for (const b of page.blobs) bytes += b.size;
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return bytes;
});

/** Per què no hi cap, o res si hi cap. S'ha de mirar abans de pujar, per poder-ho dir bé. */
export const spaceProblem = (size: number) => space.problem(size);

export async function uploadFileBlob(pathname: string, data: Buffer, contentType: string): Promise<string> {
  const problem = await space.problem(data.length);
  if (problem) throw new Error(problem);
  space.add(data.length); // abans de pujar: si n'hi ha dos alhora, el segon ja el compta
  try {
    return (await put(pathname, data, { access: "private", contentType, addRandomSuffix: false })).url;
  } catch (e) { space.forget(); throw e; }
}

export async function getFileBlob(urlOrPathname: string, rangeHeader?: string | null) {
  return get(urlOrPathname, { access: "private", headers: rangeHeader ? { range: rangeHeader } : undefined });
}

export async function deleteFileBlob(urlOrPathname: string): Promise<void> {
  await del(urlOrPathname);
  space.forget();
}

/** Esborra'n uns quants alhora. Si falla, no atura res: el que es demanava ja està fet. */
export async function deleteBlobs(urlsOrPathnames: string[]): Promise<void> {
  for (let i = 0; i < urlsOrPathnames.length; i += 100) {
    await del(urlsOrPathnames.slice(i, i + 100)).catch((e) => console.error("No s'han pogut esborrar fitxers del magatzem", e));
  }
  if (urlsOrPathnames.length) space.forget();
}

// ---- Directe del navegador al magatzem ----
// Pel nostre servidor, Vercel només hi deixa passar 4,5 MB per petició. Aquí el servidor només dona
// un permís que caduca, per a un sol fitxer: aquest camí, aquest tipus i com a molt aquesta mida.

/** El permís per pujar un fitxer. Val una hora, no en pot trepitjar cap altre ni fer res més. */
export const uploadPass = (pathname: string, mime: string, size: number): Promise<string> =>
  generateClientTokenFromReadWriteToken({ pathname, allowedContentTypes: [mime], maximumSizeInBytes: size, validUntil: Date.now() + 3600_000, addRandomSuffix: false, allowOverwrite: false });

/** La mida de debò d'un fitxer que s'acaba de pujar directe, o null si no hi és. Ja queda comptat. */
export const uploadedSize = async (pathname: string): Promise<number | null> => (await uploadedBlob(pathname))?.size ?? null;
export async function uploadedBlob(pathname: string): Promise<{ size: number; url: string } | null> {
  const b = await head(pathname).catch((e) => { if (e?.name === "BlobNotFoundError" || /does not exist/i.test(e?.message || "")) return null; throw e; });
  if (b) space.add(b.size);
  return b ? { size: b.size, url: b.url } : null;
}

/** Els primers bytes d'un fitxer, per saber què és de debò sense baixar-lo sencer. */
export async function firstBytes(pathname: string, n: number): Promise<Uint8Array> {
  const out = new Uint8Array(n), reader = (await getFileBlob(pathname, `bytes=0-${n - 1}`))?.stream?.getReader();
  for (let at = 0; reader && at < n;) {
    const { done, value } = await reader.read();
    if (done) break;
    out.set(value.subarray(0, n - at), at);
    at += value.length;
  }
  await reader?.cancel().catch(() => {});
  return out;
}

/** Una adreça per veure o baixar un fitxer, que deixa de valer al cap dels minuts que es diuen. */
export async function shortLink(pathname: string, minutes: number, download = false): Promise<string> {
  const validUntil = Date.now() + minutes * 60_000;
  const token = await issueSignedToken({ pathname, operations: ["get"], validUntil });
  const { presignedUrl } = await presignUrl(token, { operation: "get", pathname, access: "private" });
  return presignedUrl + (download ? "&download=1" : "");
}
