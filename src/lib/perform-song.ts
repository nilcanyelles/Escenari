import type { Song } from "./songs";
import { ALL_VOICES } from "./song-instruments";

// Una cançó tal com la necessita el mode escenari.
export type PerformTrack = { id: string; name: string };
export type PerformScore = { id: string; name: string; mime: string; instrument: string };
export type PerformSong = {
  id: string; // buit si és una entrada de fora del repertori
  title: string;
  duration: string;
  key: string;
  notes: string;
  tempo: number;
  lyrics: string;
  tracks: PerformTrack[];
  scores: PerformScore[];
  instruments: string[];
};

// `entry` és el que la setlist diu d'aquella cançó: el títol, el comentari i, si s'hi han
// posat, el to i la durada.
export function toPerformSong(song: Song | undefined, entry?: { title: string; duration?: string; key?: string; notes?: string }): PerformSong {
  const files = song?.files || [];
  return {
    id: song?.id || "",
    title: entry?.title || song?.title || "",
    duration: entry?.duration || song?.duration || "",
    key: entry?.key || song?.songKey || "",
    notes: (entry ? entry.notes : song?.notes) || "",
    tempo: song?.tempo || 0,
    lyrics: song?.lyrics || "",
    tracks: files.filter((f) => f.mime.startsWith("audio")).map((f) => ({ id: f.id, name: f.name || f.instrument })),
    scores: files.filter((f) => !f.mime.startsWith("audio")).map((f) => ({ id: f.id, name: f.name, mime: f.mime, instrument: f.instrument || ALL_VOICES })),
    instruments: song?.instruments || [],
  };
}
