// Els àudios de les cançons han de ser MP3: un WAV ocupa unes deu vegades més. Els d'un altre
// format que ja hi eren es continuen sentint.

export const ONLY_MP3 = "Els àudios han de ser MP3";

const SOUND = /\.(mp3|wav|wave|m4a|m4b|aac|ogg|oga|opus|flac|aiff?|wma|amr|caf|mp4|mov|webm|mid|midi)$/i;

/** Si és un àudio (o un vídeo fet servir com a pista), pel tipus o pel nom. */
export const isSound = (f: { name: string; type: string }) => /^(audio|video)\//.test(f.type) || SOUND.test(f.name);
/** Si es presenta com un MP3. Alguns mòbils no en diuen el tipus: llavors compta el nom. */
export const isMp3 = (f: { name: string; type: string }) => /\.mp3$/i.test(f.name) && /^(audio\/(mpeg|mp3|x-mp3|x-mpeg|mpeg3|x-mpeg-3)|application\/octet-stream)?$/.test(f.type);
/** Si ho és de debò, pels primers bytes: canviar el nom d'un WAV no n'hi ha prou. */
export const mp3Bytes = (b: Uint8Array) => (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2);

/** Per què no es pot pujar, o res si es pot. */
export function audioProblem(f: { name: string; type: string }, bytes?: Uint8Array): string {
  if (!isSound(f)) return "";
  return isMp3(f) && (!bytes || mp3Bytes(bytes)) ? "" : ONLY_MP3;
}
