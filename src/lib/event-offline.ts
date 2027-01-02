import type { EventData } from "./event-screen";
import { bandFor, concertFor } from "./money-for";
import { codeOf } from "./paths";
import { DEFAULT_PERMS } from "./perms";
import { customInstrumentList, type CustomInstrument } from "./tags";
import { EMPTY_PLACE } from "./trips";

// Els esdeveniments que s'han obert en aquest aparell, per poder-los consultar
// sense cobertura. Només es desen al navegador (IndexedDB) i només per mirar:
// ni diners, ni enllaços privats, ni telèfons de la gent del grup. S'esborren
// en tancar la sessió o si hi entra algú altre.
//
// Sense connexió, «/sw.js» ensenya la pàgina /sense-cobertura, que els
// pinta amb la mateixa pantalla de sempre.

export type SavedEvent = { id: string; at: number; who: string; data: EventData; instruments: CustomInstrument[] };
const KEEP = 30, DAYS = 60;
const NONE = { form: false, admin: false, events: false, finances: false, setlists: false, riders: false, members: false, contacts: false };

// El que se'n desa: com si qui mira no pogués editar ni veure cap diner. El contacte
// principal, només si el podia veure: el dia del bolo cal tenir-lo a mà.
export function offlineCopy(d: EventData): EventData {
  const nobody = { ...DEFAULT_PERMS, admin: false, finances: false };
  const plain = <P extends { name: string; role: string; instruments?: string[] }>(p: P) => ({ name: p.name, role: p.role, instruments: p.instruments });
  const band = d.band && bandFor(d.band, nobody);
  return {
    ...d, can: NONE, photos: {}, unavail: {}, requests: [], riders: [], setlists: [], shareLink: null, starts: [],
    money: null, mine: null, expenses: [], claims: null,
    concert: { ...concertFor(d.concert, nobody, ""), attToken: "", ...(d.can.contacts ? {} : { contact: { email: "", name: "", phone: "", company: "" } }) },
    band: band && { id: band.id, name: band.name, city: "", rate: 0, contact: "", phone: "", tags: band.tags, members: band.members.map(plain), crew: band.crew.map(plain) },
    setlist: d.setlist && { ...d.setlist, cover: undefined, token: "" },
    trips: d.trips && {
      ...d.trips, canEdit: false, places: [], vehicles: [], vehicleSeats: {}, defaultBase: EMPTY_PLACE, photos: {},
      trips: d.trips.trips.filter((t) => t.published).map((t) => ({ ...t, transports: t.transports.map((x) => ({ ...x, tickets: [] })) })),
    },
  };
}

// Quins s'esborren en desar-ne un de nou: tots, si són d'una altra persona; si
// no, els que fa més temps que no s'obren.
export function toDrop(all: Pick<SavedEvent, "id" | "at" | "who">[], who: string, now: number): string[] {
  const mine = all.filter((e) => e.who === who && now - e.at < DAYS * 86400000).sort((a, b) => b.at - a.at).slice(0, KEEP);
  return all.filter((e) => !mine.includes(e)).map((e) => e.id);
}

function store<T>(mode: IDBTransactionMode, use: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return new Promise((ok, fail) => {
    const open = indexedDB.open("escenari", 1);
    open.onupgradeneeded = () => { open.result.createObjectStore("events", { keyPath: "id" }); };
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const base = open.result, t = base.transaction("events", mode), r = use(t.objectStore("events"));
      t.oncomplete = () => { base.close(); ok(r ? r.result : undefined); };
      t.onerror = t.onabort = () => { base.close(); fail(t.error); };
    };
  });
}

export async function savedEvents(): Promise<SavedEvent[]> {
  return (await store<SavedEvent[]>("readonly", (s) => s.getAll())) || [];
}
export async function keepEvent(data: EventData): Promise<void> {
  const now = Date.now(), e: SavedEvent = { id: data.concert.id, at: now, who: data.who, data: offlineCopy(data), instruments: customInstrumentList() };
  const drop = toDrop([...(await savedEvents()).filter((x) => x.id !== e.id), e], data.who, now);
  await store("readwrite", (s) => { drop.forEach((id) => s.delete(id)); s.put(e); });
}
export async function forgetEvent(id?: string): Promise<void> {
  // D'un que ja no hi és, de vegades només se'n sap el codi de l'adreça.
  const gone = id ? (await savedEvents()).filter((e) => codeOf(e.id) === codeOf(id)) : [];
  await store("readwrite", (s) => { if (id) gone.forEach((e) => s.delete(e.id)); else s.clear(); });
}
