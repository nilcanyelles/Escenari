// Els àudios de les cançons, només en MP3: src/lib/audio-file.ts
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";
const { audioProblem, isSound, mp3Bytes, ONLY_MP3 } = await load("lib/audio-file.ts");
const f = (name, type = "") => ({ name, type }), b = (...x) => new Uint8Array(x), ID3 = b(0x49, 0x44, 0x33, 3), WAV = b(0x52, 0x49, 0x46, 0x46);

test("un MP3 es pot pujar, amb etiquetes o sense, i encara que el mòbil no en digui el tipus", () => {
  assert.equal(audioProblem(f("Pista.MP3", "audio/mpeg"), ID3), "");
  assert.equal(audioProblem(f("pista.mp3", ""), b(0xff, 0xfb, 0x90, 0)), "");
  assert.equal(audioProblem(f("pista.mp3", "application/octet-stream"), b(0xff, 0xf3, 0x90, 0)), "");
});
test("cap altre format", () => {
  for (const x of [f("a.wav", "audio/wav"), f("a.m4a", "audio/mp4"), f("a.ogg"), f("a.mp4", "video/mp4"), f("a.wav", "application/octet-stream"), f("a.flac")]) assert.equal(audioProblem(x), ONLY_MP3, x.name);
});
test("canviar el nom d'un WAV no serveix, ni un AAC disfressat", () => {
  assert.equal(audioProblem(f("a.mp3", "audio/mpeg"), WAV), ONLY_MP3);
  assert.equal(mp3Bytes(b(0xff, 0xf1, 0x50, 0x80)), false);
  assert.equal(audioProblem(f("a.mp3", "audio/mpeg"), b()), ONLY_MP3);
});
test("les partitures no hi tenen res a veure", () => {
  assert.equal(isSound(f("Tible.pdf", "application/pdf")), false);
  assert.equal(audioProblem(f("foto.jpg", "image/jpeg"), b(0xff, 0xd8, 0xff, 0xe0)), "");
});
