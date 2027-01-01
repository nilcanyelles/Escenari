import { put, get, del, list } from "@vercel/blob";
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
