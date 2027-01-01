export const MONTH_ABBR = ["gen", "feb", "mar", "abr", "mai", "jun", "jul", "ago", "set", "oct", "nov", "des"];
export const MONTH_FULL = ["gener", "febrer", "març", "abril", "maig", "juny", "juliol", "agost", "setembre", "octubre", "novembre", "desembre"];
export const WEEKDAY_FULL = ["Diumenge", "Dilluns", "Dimarts", "Dimecres", "Dijous", "Divendres", "Dissabte"];
export const WEEKDAY_SHORT = ["dl", "dt", "dc", "dj", "dv", "ds", "dg"];

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}


// Etiqueta relativa curta per a un dia (Avui, Demà, Demà passat, o "d'aquí
// a X dies" a partir de 3) — pensada per a "el proper concert és...".
export function relativeDayLabel(dateStr: string, today: string): string {
  const [y1, m1, d1] = dateStr.split("-").map(Number);
  const [y2, m2, d2] = today.split("-").map(Number);
  if (!y1 || !y2) return dateStr;
  const diff = Math.round((new Date(y1, m1 - 1, d1).getTime() - new Date(y2, m2 - 1, d2).getTime()) / 86400000);
  if (diff <= 0) return "Avui";
  if (diff === 1) return "Demà";
  if (diff === 2) return "Demà passat";
  return `D'aquí a ${diff} dies`;
}

// No es guarda cap durada ni hora de fi del concert, així que se n'assumeix
// una de prudent (4h des de l'inici) abans de donar-lo per acabat del tot —
// sense això, un concert que just acaba de començar (per exemple un de
// matinada, a l'hora exacta del seu propi dia) ja es donava per "realitzat"
// en el mateix instant que començava.
const CONCERT_ASSUMED_DURATION_MS = 4 * 60 * 60 * 1000;

// Es dona per acabat del tot aquest concert? Es fa servir només per
// distingir "realitzat" de "confirmat/pendent" — mai per triar sota quin
// dia es mostra un concert (que sempre és la data guardada tal qual).
// La data guardada és la nit a la qual pertany el concert, no
// necessàriament el dia real del rellotge: una hora de matinada (00:00-
// 05:59) passa de veritat l'endemà del dia guardat (un concert guardat com
// a "6/9, 02:00" té lloc realment la matinada del 7/9).
export function isConcertOver(date: string, time: string): boolean {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return false;
  const [hh, mm] = (time || "").split(":").map(Number);
  const h = Number.isFinite(hh) ? hh : 0;
  const dayOffset = h < 6 ? 1 : 0;
  const dt = new Date(y, m - 1, d + dayOffset, h, Number.isFinite(mm) ? mm : 0);
  return dt.getTime() + CONCERT_ASSUMED_DURATION_MS <= Date.now();
}

export function today(): string {
  const d = new Date();
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}

export function addDays(dateStr: string, n: number): string {
  const p = dateStr.split("-").map(Number);
  const d = new Date(p[0], p[1] - 1, p[2] + n);
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}

// Hora aproximada del concert: la casella de la pestanya Informació general
// és una bombolla que fa cicle entre aquests 5 moments del dia en comptes
// d'un selector d'hora exacta — però per sota segueix desant una hora real
// (representativa del tram) perquè tota la resta de l'app (ICS, contractes,
// factures, ordenació...) continuï funcionant sense tocar-hi res.
export const TIME_PERIODS = ["Matí", "Migdia", "Tarda", "Vespre", "Matinada"] as const;
export const TIME_PERIOD_REPRESENTATIVE: Record<string, string> = {
  "Matí": "09:00", "Migdia": "13:00", "Tarda": "17:00", "Vespre": "20:30", "Matinada": "02:00",
};
// Article/preposició correctes en català per a cada tram ("al matí", "a la tarda"...).
const TIME_PERIOD_PHRASE: Record<string, string> = {
  "Matí": "al matí", "Migdia": "al migdia", "Tarda": "a la tarda", "Vespre": "al vespre", "Matinada": "a la matinada",
};

// Tram del dia a què pertany una hora HH:MM (o "" si no n'hi ha).
export function timePeriodFor(time: string): string | null {
  if (!/^\d{2}:\d{2}/.test(time || "")) return null;
  const h = parseInt(time.slice(0, 2), 10);
  if (h >= 6 && h < 12) return "Matí";
  if (h >= 12 && h < 15) return "Migdia";
  if (h >= 15 && h < 19) return "Tarda";
  if (h >= 19 || h === 0) return "Vespre";
  return "Matinada";
}

// Hora representativa del següent tram del cicle (Matí → Migdia → Tarda →
// Vespre → Matinada → Matí…), a partir de l'hora actual (o buida).
export function nextTimePeriodValue(time: string): string {
  const cur = timePeriodFor(time);
  const idx = cur ? TIME_PERIODS.indexOf(cur as typeof TIME_PERIODS[number]) : -1;
  const next = TIME_PERIODS[(idx + 1) % TIME_PERIODS.length];
  return TIME_PERIOD_REPRESENTATIVE[next];
}

// Text per a mostrar l'hora: el tram del dia si en sap un ("Vespre"), la
// pròpia hora si no encaixa en cap tram, o buit.
export function formatConcertTime(time: string): string {
  if (!time) return "";
  return timePeriodFor(time) || time;
}

// Frase natural ("al vespre", "a les 20:30h"...) per encaixar dins de
// textos com "el concert és ${formatConcertTimePhrase(time)}".
export function formatConcertTimePhrase(time: string): string {
  if (!time) return "";
  const period = timePeriodFor(time);
  return period ? TIME_PERIOD_PHRASE[period] : `a les ${time}h`;
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// El motiu d'una indisponibilitat, a mitja frase: «Viatge» és «viatge», però unes
// sigles es queden igual.
export function unavailText(title: string): string {
  const t = title.trim();
  return "Marcat com a no disponible" + (t ? ": " + (/^\p{Lu}(\p{Ll}|\s|$)/u.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t) : "");
}

export function monthWithPrep(monthFull: string): string {
  return /^[aeiouàéèíòóú]/i.test(monthFull) ? "d'" + monthFull : "de " + monthFull;
}

export function formatDate(dateStr: string): string {
  const p = dateStr.split("-").map(Number);
  return p[2] + " " + MONTH_ABBR[p[1] - 1] + " " + p[0];
}

// Com formatDate, però sense l'any — per a llistes de "propers" on ja se
// sobreentén (com la de Proper concert a Inici).
export function formatDateShort(dateStr: string): string {
  const p = dateStr.split("-").map(Number);
  return p[2] + " " + MONTH_ABBR[p[1] - 1];
}

export function formatDateFull(dateStr: string): string {
  const p = dateStr.split("-").map(Number);
  const dt = new Date(p[0], p[1] - 1, p[2]);
  return WEEKDAY_FULL[dt.getDay()] + ", " + p[2] + " " + monthWithPrep(MONTH_FULL[p[1] - 1]) + " de " + p[0];
}

// «Dimarts 5 de gener de 2027», a la capçalera d'un esdeveniment.
export const formatDateHead = (dateStr: string) => formatDateFull(dateStr).replace(",", "");

export function formatDateLong(dateStr: string): string {
  const p = dateStr.split("-").map(Number);
  return p[2] + " " + monthWithPrep(MONTH_FULL[p[1] - 1]) + " de " + p[0];
}

// Les monedes que pot portar un grup («Valors per defecte»). Sense dir res, euros.
export const CURRENCIES = {
  EUR: { name: "Euro", sign: "€" }, GBP: { name: "Lliura esterlina", sign: "£" }, USD: { name: "Dòlar dels EUA", sign: "$" }, CHF: { name: "Franc suís", sign: "CHF" },
  CAD: { name: "Dòlar canadenc", sign: "CA$" }, MXN: { name: "Peso mexicà", sign: "MX$" },
} as const;
export type Currency = keyof typeof CURRENCIES;
export const asCurrency = (v: unknown): Currency => (typeof v === "string" && Object.hasOwn(CURRENCIES, v) ? (v as Currency) : "EUR");

export function formatCurrency(n: number, currency?: Currency): string {
  const isInt = Number.isInteger(n);
  return new Intl.NumberFormat("ca-ES", { minimumFractionDigits: isInt ? 0 : 2, maximumFractionDigits: 2 }).format(n) + " " + CURRENCIES[asCurrency(currency)].sign;
}

export function statusColors(status: string): { bg: string; color: string } {
  if (status === "confirmat" || status === "pagada") return { bg: "oklch(0.72 0.15 155 / 0.16)", color: "oklch(var(--tag-l) 0.15 155)" };
  if (status === "pendent") return { bg: "oklch(0.78 0.15 80 / 0.16)", color: "oklch(var(--tag-l) 0.15 80)" };
  if (status === "reservat") return { bg: "oklch(0.7 0.14 230 / 0.16)", color: "oklch(var(--tag-l) 0.13 230)" };
  return { bg: "oklch(0.68 0.18 25 / 0.16)", color: "oklch(var(--tag-l) 0.18 25)" };
}

// Dies transcorreguts entre dues dates (aaaa-mm-dd).
export function daysBetween(a: string, b: string): number {
  const pa = a.split("-").map(Number), pb = b.split("-").map(Number);
  const da = new Date(pa[0], pa[1] - 1, pa[2]), dbb = new Date(pb[0], pb[1] - 1, pb[2]);
  return Math.round((dbb.getTime() - da.getTime()) / 86400000);
}

// Data abreujada amb el dia de la setmana: "Dg 27 des 2026".
export function formatDateWeekdayAbbr(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr || "");
  if (!m) return dateStr || "";
  const wd = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay();
  const w = WEEKDAY_SHORT[(wd + 6) % 7];
  return `${w.charAt(0).toUpperCase() + w.slice(1)} ${Number(m[3])} ${MONTH_ABBR[Number(m[2]) - 1]} ${m[1]}`; // WEEKDAY_SHORT comença en dilluns
}

// Data curta amb el dia de la setmana abreujat: "DT 05/01/2027".
export function formatDateWeekdayNum(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date || "");
  if (!m) return date || "";
  const wd = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay();
  return `${WEEKDAY_SHORT[(wd + 6) % 7].toUpperCase()} ${m[3]}/${m[2]}/${m[1]}`; // WEEKDAY_SHORT comença en dilluns
}
