// Regles pures del connector de ChatGPT / Claude: límits, la porta del
// "confirm", les claus d'idempotència, l'encaix de noms de persones i les
// dates. Sense cap import a propòsit: scripts/test-mcp.mjs el carrega tal
// qual amb Node.

export const MCP_PATH = "/api/mcp";
export const SITE_RESOURCE_METADATA_PATH = "/.well-known/oauth-protected-resource";
export const MCP_RESOURCE_METADATA_PATH = `${SITE_RESOURCE_METADATA_PATH}${MCP_PATH}`;

// Lectures i previsualitzacions per hora, i canvis confirmats per dia (UTC),
// per usuari. No depenen del pla: només frenen un abús o un bucle d'un
// assistent. Cada crida ja és una consulta a la base de dades.
export const READS_PER_HOUR = 200;
export const WRITES_PER_DAY = 200;

// Un missatge pensat perquè l'assistent el passi a l'usuari tal qual.
export class ToolMessage extends Error {}

export type McpClient = "chatgpt" | "claude" | "gemini" | "other";

export function classifyClient(userAgent: string | null | undefined): McpClient {
  const ua = userAgent ?? "";
  if (/openai|chatgpt/i.test(ua)) return "chatgpt";
  if (/claude|anthropic/i.test(ua)) return "claude";
  if (/gemini|google/i.test(ua)) return "gemini";
  return "other";
}

// On envia el 401 cada client a buscar les metadades OAuth: ChatGPT i Claude,
// al document de tot el lloc (recurs = l'origen), la configuració que
// CareerMode té provada amb tots dos; la resta, al de l'endpoint mateix
// (recurs = …/api/mcp, RFC 9728 §3.1), perquè Gemini CLI refusa metadades on
// el recurs no és la URL exacta que li han donat. Tots dos anomenen el
// mateix Clerk, així que el token serveix igual.
export function usesSiteResource(userAgent: string | null | undefined): boolean {
  const c = classifyClient(userAgent);
  return c === "chatgpt" || c === "claude";
}

export function dayStartUtc(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function hourAgo(now: Date): Date {
  return new Date(now.getTime() - 60 * 60 * 1000);
}

export function readAllowed(readsLastHour: number): boolean {
  return readsLastHour < READS_PER_HOUR;
}

export function writeAllowed(writesToday: number): boolean {
  return writesToday < WRITES_PER_DAY;
}

// confirm=false → sempre previsualització. confirm=true → es desa només si no
// queda res per resoldre (noms sense trobar o ambigus, errors).
export function commitGate(input: { confirm: boolean; unresolved: number; ambiguous: number; errors: number }): "preview" | "blocked" | "commit" {
  if (!input.confirm) return "preview";
  return input.unresolved > 0 || input.ambiguous > 0 || input.errors > 0 ? "blocked" : "commit";
}

export function cleanIdempotencyKey(key: unknown): string | null {
  if (typeof key !== "string") return null;
  const k = key.trim().slice(0, 200);
  return k || null;
}

// Què fer amb una clau ja vista: tornar el resultat desat, esperar (encara
// s'executa) o refusar-la (és d'una altra acció).
export function idempotencyDecision(
  existing: { tool: string; result: unknown } | null,
  tool: string,
): "proceed" | "replay" | "in_progress" | "conflict" {
  if (!existing) return "proceed";
  if (existing.tool !== tool) return "conflict";
  return existing.result == null ? "in_progress" : "replay";
}

// ── Noms de persones ────────────────────────────────────────────────────────

// Sense accents, minúscules, sense puntuació, espais simples ("Pep  Solé." → "pep sole").
export function normalizeName(s: string): string {
  return (s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type NameMatch =
  | { status: "ok"; name: string }
  | { status: "ambiguous"; candidates: string[] }
  | { status: "none"; candidates: string[] };

// El nom de la llista que correspon a `query`: idèntic (sense accents ni
// majúscules); si no, l'únic on cada paraula de la consulta comença alguna
// paraula del nom ("pep" → "Pep Solé", "j. puig" → "Jordi Puig"). Més d'un →
// ambigu; cap → no trobat, amb els que comparteixen alguna paraula.
export function matchName(query: string, names: string[]): NameMatch {
  const q = normalizeName(query);
  if (!q) return { status: "none", candidates: [] };
  const exact = names.filter((n) => normalizeName(n) === q);
  if (exact.length === 1) return { status: "ok", name: exact[0] };
  if (exact.length > 1) return { status: "ambiguous", candidates: exact };
  const qWords = q.split(" ");
  const prefixed = names.filter((n) => {
    const words = normalizeName(n).split(" ");
    return qWords.every((w) => words.some((x) => x.startsWith(w)));
  });
  if (prefixed.length === 1) return { status: "ok", name: prefixed[0] };
  if (prefixed.length > 1) return { status: "ambiguous", candidates: prefixed.slice(0, 8) };
  const near = names.filter((n) => {
    const words = normalizeName(n).split(" ");
    return qWords.some((w) => w.length >= 3 && words.some((x) => x.startsWith(w.slice(0, 3))));
  });
  return { status: "none", candidates: near.slice(0, 8) };
}

// ── Dates i hores ───────────────────────────────────────────────────────────

// Una data de calendari real en format AAAA-MM-DD.
export function isIsoDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isHhMm(s: unknown): s is string {
  return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

// Avui a Catalunya (Europe/Madrid), AAAA-MM-DD.
export function localToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

// Els trams del dia de l'app (lib/format.ts TIME_PERIODS) i l'hora que hi desa.
export const TIME_SLOTS: Record<string, string> = {
  "Matí": "09:00", "Migdia": "13:00", "Tarda": "17:00", "Vespre": "20:30", "Matinada": "02:00",
};

// Hora a desar a la columna "time" (aproximada) i a "exact_time": l'hora
// exacta, si n'hi ha, serveix per a totes dues; si no, la del tram; si no
// hi ha res, `fallback`.
export function eventTimes(slot: string | undefined, exact: string | undefined, fallback: string): { time: string; exactTime: string } {
  if (exact) return { time: exact, exactTime: exact };
  if (slot && TIME_SLOTS[slot]) return { time: TIME_SLOTS[slot], exactTime: "" };
  return { time: fallback, exactTime: "" };
}

// El tram d'una hora HH:MM, com timePeriodFor a lib/format.ts.
export function slotOf(time: string): string | null {
  if (!/^\d{2}:\d{2}/.test(time || "")) return null;
  const h = parseInt(time.slice(0, 2), 10);
  if (h >= 6 && h < 12) return "Matí";
  if (h >= 12 && h < 15) return "Migdia";
  if (h >= 15 && h < 19) return "Tarda";
  if (h >= 19 || h === 0) return "Vespre";
  return "Matinada";
}
