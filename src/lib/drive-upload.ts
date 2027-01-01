import { BAD_TYPE, isHeic, typeOf, uploadProblem, type DriveKind } from "./drive";
import type { Prepared } from "./drive-prepare";

// La cua de pujades de «Documents». Viu fora de la pantalla: es pot canviar de pestanya mentre puja.
// Van de tres en tres, cada una amb el seu progrés; si una falla, les altres continuen.

export type Job = {
  key: number; bandId: string; folderId: string | null; name: string; kind: DriveKind | null;
  state: "espera" | "puja" | "fet" | "error"; part: number; // 0–1
  preview?: string; error?: string; canRetry?: boolean; id?: string;
};
type Started = { ok: true; id: string; path: string; mime: string; pass: string } | { ok: false; error: string };
/** El que parla amb el servidor i el magatzem: a part, per poder-ho provar. */
export type Wire = {
  prepare: (file: File) => Promise<Prepared>;
  start: (i: { bandId: string; name: string; size: number; folderId: string | null; seconds?: number }) => Promise<Started>;
  send: (i: { path: string; mime: string; pass: string; file: Blob; signal: AbortSignal; onPart: (p: number) => void }) => Promise<unknown>;
  finish: (form: FormData) => Promise<{ ok: boolean; error?: string }>;
  cancel: (bandId: string, id: string) => Promise<unknown>;
  preview: (thumb: Blob) => string;
  forget: (url: string) => void;
};
const ATONCE = 3;

export function uploadQueue(wire: Wire) {
  let jobs: Job[] = [], last = 0, running = 0;
  const files = new Map<number, File>(), stops = new Map<number, AbortController>(), heard = new Set<() => void>();
  const tell = () => heard.forEach((f) => f());
  const set = (key: number, next: Partial<Job>) => { jobs = jobs.map((j) => (j.key === key ? { ...j, ...next } : j)); tell(); };
  const find = (key: number) => jobs.find((j) => j.key === key);
  function drop(keys: number[]) {
    for (const k of keys) { const p = find(k)?.preview; if (p) wire.forget(p); files.delete(k); stops.delete(k); }
    jobs = jobs.filter((j) => !keys.includes(j.key));
    tell();
  }
  async function run(key: number) {
    const stop = new AbortController(), job = find(key)!, file = files.get(key)!;
    let id = "";
    stops.set(key, stop);
    set(key, { state: "puja", part: 0, error: undefined });
    const halt = () => { if (stop.signal.aborted) throw new Error("cancel·lada"); };
    try {
      const ready = await wire.prepare(file);
      halt();
      if (ready.thumb && !job.preview) set(key, { preview: wire.preview(ready.thumb) });
      const problem = uploadProblem(ready.name, ready.file.size);
      if (problem) return set(key, { state: "error", error: problem, canRetry: false });
      const at = await wire.start({ bandId: job.bandId, folderId: job.folderId, name: ready.name, size: ready.file.size, seconds: ready.seconds });
      if (!at.ok) return set(key, { state: "error", error: at.error, canRetry: true });
      id = at.id;
      halt();
      await wire.send({ ...at, file: ready.file, signal: stop.signal, onPart: (p) => { if (!stop.signal.aborted) set(key, { part: p }); } });
      halt();
      const form = new FormData();
      form.set("bandId", job.bandId); form.set("id", id);
      if (ready.thumb) form.set("thumb", ready.thumb);
      const end = await wire.finish(form);
      if (!end.ok) throw new Error(end.error);
      set(key, { state: "fet", part: 1, id });
      files.delete(key);
    } catch (e) {
      if (id) void Promise.resolve(wire.cancel(job.bandId, id)).catch(() => {}); // allibera el lloc reservat
      if (!stop.signal.aborted) set(key, { state: "error", canRetry: true, error: id ? "No s'ha pogut pujar. Mira la connexió" : (e as Error)?.message || "No s'ha pogut pujar" });
    }
  }
  function next() {
    while (running < ATONCE) {
      const job = jobs.find((j) => j.state === "espera");
      if (!job) return;
      running++;
      void run(job.key).finally(() => { running--; next(); });
    }
  }
  return {
    jobs: () => jobs,
    listen(f: () => void) { heard.add(f); return () => { heard.delete(f); }; },
    add(bandId: string, folderId: string | null, list: File[]) {
      jobs = [...jobs, ...list.map((file): Job => {
        const key = ++last, heic = isHeic(file.name), kind = heic ? "foto" : typeOf(file.name)?.kind ?? null;
        // El que ja se sap que no anirà bé es diu de seguida. Una foto, no: encara s'ha d'encongir.
        const error = !kind ? BAD_TYPE : kind === "foto" && file.size > 0 ? "" : uploadProblem(file.name, file.size);
        files.set(key, file);
        return { key, bandId, folderId, name: file.name, kind, part: 0, state: error ? "error" : "espera", ...(error ? { error, canRetry: false } : {}) };
      })];
      tell(); next();
    },
    /** Atura una pujada, o treu de la llista una que ha fallat. */
    cancel(key: number) { stops.get(key)?.abort(); drop([key]); },
    retry(key: number) { if (find(key)?.state === "error" && files.has(key)) { set(key, { state: "espera" }); next(); } },
    /** Les que ja han sortit a la graella no cal ensenyar-les més. */
    seen(ids: string[]) { const gone = jobs.filter((j) => j.state === "fet" && ids.includes(j.id!)).map((j) => j.key); if (gone.length) drop(gone); },
    busy: () => jobs.some((j) => j.state === "espera" || j.state === "puja"),
  };
}
