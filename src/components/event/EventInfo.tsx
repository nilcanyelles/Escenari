"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Icon, { type IconName } from "@/components/Icon";
import DeleteButton from "@/components/DeleteButton";
import PlaceDot from "@/components/PlaceDot";
import { editable, useEditAction, type EventCtx } from "@/components/event/EventScreen";
import EventNotes, { hasNotesDraft } from "@/components/event/EventNotes";
import { useEventSetlist } from "@/components/event/EventSetlist";
import { clearShareLinkCodeAction, setShareLinkCodeAction } from "@/app/(app)/concerts/share-actions";
import { eventInfo, nowAndNext, phoneLinks, untilText, type EventPlace, type PhoneLinks } from "@/lib/event-screen";
import { bareEvent } from "@/lib/event-kind";
import { canEditPart, type FormPart } from "@/lib/event-preview";
import { openMail } from "@/lib/leave-question";
import { MEALS } from "@/lib/meals";
import { mailUrl, riderText, riderWords, whatsAppUrl } from "@/lib/rider-send";
import { copyText } from "@/lib/share-out";
import type AddCare from "@/components/event/AddCare";
import { paths } from "@/lib/paths";

// Informació: els horaris, els contactes, l'hospitalitat i la resta del que se sap de
// l'esdeveniment, en aquest ordre i cada apartat només si té contingut. A qui el pot
// omplir, els que són buits hi surten com un accés discret al formulari; quan ja hi ha
// alguna cosa, els restaurants i l'allotjament s'afegeixen des d'aquí mateix. Tocant dos cops
// un apartat s'obre el formulari just on es canvia; els detalls s'escriuen aquí.

const isLink = (v: string) => /^https?:\/\/\S+$/i.test(v);
const pad = (n: number) => String(n).padStart(2, "0");

// «zone»: el que surt d'editable(), si l'apartat es pot editar tocant-lo dos cops; «keyEdit», el mateix amb el teclat.
export function Box({ icon, title, end, zone, keyEdit, className = "", children }: { icon: IconName; title: string; end?: ReactNode; zone?: object; keyEdit?: ReactNode; className?: string; children: ReactNode }) {
  return <section className={("es-box " + className).trim()} {...zone}><h2><Icon name={icon} size={19} />{title}{end && <span className="end">{end}</span>}{keyEdit}</h2>{children}</section>;
}

// L'enllaç per editar un apartat amb el teclat o un lector de pantalla: només es veu quan hi ha
// el focus. Només per a qui el pot canviar. «what»: què s'hi canvia.
export function KeyEdit({ ctx, at, what }: { ctx: EventCtx; at: FormPart; what: string }) {
  if (ctx.saved || !canEditPart(ctx.data.can, at)) return null;
  return <Link {...ctx.edit(at)} className="es-key">{`Edita: ${what}`}</Link>;
}

export function GoTo({ place }: { place: Pick<EventPlace, "label" | "name" | "href"> }) {
  const label = `Anar-hi: ${place.name || place.label}`;
  return <a className="es-act" href={place.href} target="_blank" rel="noreferrer" aria-label={label} title={label}><Icon name="pin" size={19} /></a>;
}

// Un lloc: què s'hi fa i, a sota, on és. Amb «onShow», tocar-lo l'ensenya al mapa.
export function PlaceRow({ place: p, on = false, onShow, zone }: { place: EventPlace; on?: boolean; onShow?: () => void; zone?: string }) {
  // Si del lloc només se'n sap el poble, l'adreça diu més.
  const where = p.name && !p.address.toLowerCase().includes(p.name.toLowerCase()) ? p.name : p.address || p.name;
  const text = <><PlaceDot icon={p.icon} gig={p.id === "actuacio"} color={p.color} /><span className="t"><b>{p.label}</b>{where && <small>{where}</small>}</span></>;
  return (
    <div className={"es-row" + (on ? " on" : "")} data-place={p.id} data-edit={zone}>
      {onShow ? <button type="button" className="es-spot" data-through="" aria-pressed={on} title={on ? "Torna a veure tot el mapa" : "Mostra-ho al mapa"} onClick={onShow}>{text}</button> : <div className="es-spot">{text}</div>}
      {p.href && <GoTo place={p} />}
    </div>
  );
}

function Phone({ who, phone }: { who: string; phone: PhoneLinks | null }) {
  if (!phone) return null;
  return (<>
    <a className="es-act" href={phone.tel} aria-label={`Truca a ${who}, ${phone.shown}`} title={`Truca a ${who}, ${phone.shown}`}><Icon name="phone" size={19} /></a>
    <a className="es-act wa" href={phone.wa} target="_blank" rel="noreferrer" aria-label={`WhatsApp a ${who}`} title={`WhatsApp a ${who}`}><Icon name="whatsapp" size={19} /></a>
  </>);
}

const COUNTER = {
  aprovat: { pill: "ok", text: "Acceptat", icon: "check" }, "esperant-canvis": { pill: "wait", text: "Esperant canvis", icon: "clock" }, "no-rebut": { pill: "wait", text: "No rebut", icon: "clock" },
} as const;
const RIDER = {
  aprovat: { pill: "ok", text: "Acceptat", icon: "check" }, contrarider: { pill: "wait", text: "Demanen canvis", icon: "alert" }, pendent: { pill: "wait", text: "Enviat", icon: "clock" },
} as const;
const State = ({ s }: { s?: { pill: string; text: string; icon: IconName } }) => s ? <span className={"es-pill " + s.pill}><Icon name={s.icon} size={14} />{s.text}</span> : null;

export default function EventInfo({ ctx }: { ctx: EventCtx }) {
  const { data, moments, edit, saved, fail } = ctx, { concert: c, can } = data, kind = c.kind || "bolo", bolo = kind === "bolo";
  const info = eventInfo(c, data.navApp, data.today);
  const box = (at: FormPart | FormPart[], what: string, how?: string) => ({ zone: editable(ctx, at, how), keyEdit: <KeyEdit ctx={ctx} at={Array.isArray(at) ? at[0] : at} what={what} /> });
  const fill = (text: string, where: FormPart, also = "") => !saved && canEditPart(can, where)
    ? <Link key={text} {...edit(where)} className="es-fill" data-part={(where + " " + also).trim()}><Icon name="plus" size={17} />{text}</Link> : null;
  // Afegir un restaurant o l'allotjament, sense sortir d'aquí.
  const [adding, setAdding] = useState<{ View: typeof AddCare; what: "meal" | "hotel" } | null>(null), [opening, setOpening] = useState("");
  const add = async (what: "meal" | "hotel") => {
    if (opening) return;
    setOpening(what);
    try { const m = await import("@/components/event/AddCare"); setAdding({ View: m.default, what }); } catch { fail("No s'ha pogut obrir. Torna-ho a provar."); }
    setOpening("");
  };
  const blank = bolo && !saved && canEditPart(can, "info/dades") && ![c.festaEntitat, c.venue, c.city, c.address].some((x) => (x || "").trim());
  const eats = info.meals.length > 0, sleeps = !!info.hotel, tech = !!info.counter || info.tech.length > 0;
  const songs = useEventSetlist(ctx, kind === "assaig" ? "Què s'assaja" : "Setlist");

  // Els detalls (l'ordre del dia, en una reunió) s'escriuen aquí mateix. El que s'acaba de desar es veu de seguida.
  const agenda = kind === "reunio" ? "Ordre del dia" : "Detalls", canNote = !saved && canEditPart(can, "ruta/detalls");
  const [writing, setWriting] = useState(false), [kept, setKept] = useState<{ over: typeof c; text: string } | null>(null);
  useEffect(() => { if (canNote && !ctx.away && hasNotesDraft(c.id)) setWriting(true); }, [canNote, c.id, ctx.away]);
  const notes = kept?.over === c ? kept.text : info.notes, write = () => flushSync(() => setWriting(true));
  useEditAction(ctx, "detalls", canNote ? write : null);
  const notesBox = writing && <EventNotes ctx={ctx} text={notes} what={agenda} onDone={(text) => { if (text !== undefined) setKept({ over: c, text }); setWriting(false); }} />;
  const noteZone = editable(ctx, "ruta/detalls", "detalls"), noteKey = canNote && !writing && <button type="button" className="es-key" onClick={write}>{`Edita: ${agenda}`}</button>;

  // El contacte principal, el primer; els del full de ruta, a sota.
  const main = (can.contacts || saved) && (c.contact?.name || "").trim() ? { name: c.contact!.name.trim(), role: (c.contact!.company || "").trim() || "Contacte principal", phone: phoneLinks(c.contact!.phone), email: (c.contact!.email || "").trim() } : null;
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const people = [...(main ? [main] : []), ...info.contacts.filter((x) => !main || !(same(x.name, main.name) && (!x.phone || x.phone.tel === main.phone?.tel))).map((x) => ({ ...x, email: "" }))];

  // Buida, una sola bombolla com les altres; els botons per afegir-hi més surten quan ja hi ha alguna cosa.
  const canAdd = !saved && canEditPart(can, "ruta/hospitalitat");

  // A Detalls: si es pot anunciar i l'entrada, en una línia cadascuna i, a sota, el text. Cada cosa s'edita a la seva manera.
  const news = (info.announce || info.ticket) && (
    <div className="es-news">
      {info.announce && <p className={info.announce.ok ? "ok" : undefined}><Icon name={info.announce.ok ? "megaphone" : "lock"} size={17} /><span><b>{info.announce.text}</b>{info.announce.sub && <small>{info.announce.sub}</small>}</span></p>}
      {info.ticket && <p><Icon name="ticket" size={17} /><span><b>{info.ticket === "gratuit" ? "Entrada gratuïta" : "Entrada de pagament"}</b></span></p>}
    </div>
  );
  // El que hi falta s'afegeix des d'aquí dins; si no hi ha res, un sol accés com els altres.
  const more = (text: string, at: FormPart) => !saved && canEditPart(can, at) && <div className="es-adds" data-part={at}><Link {...edit(at)} className="rs-meal-add"><span aria-hidden="true">+</span> {text}</Link></div>;
  const newsZone = box("info/anunci", "l'anunci i l'entrada");

  // Tots els apartats, en el seu ordre.
  const blocks = [
    // Un bolo acabat de crear: per on es comença.
    blank && <Link key="comenca" {...edit("info/dades")} className="es-start" data-help="bolo-comenca"><Icon name="calendar" size={20} /><span><b>Comença per aquí</b><small>El títol, el dia, el lloc i el caixet</small></span><Icon name="next" size={18} /></Link>,

    !moments.length && fill("Afegeix els horaris", "ruta/horaris"),

    people.length ? (
      <Box key="contactes" icon="phone" title="Contactes" {...box(info.contacts.length || !main ? ["ruta/contactes", ...(main ? [] : ["info/contacte" as const])] : ["info/contacte", "ruta/contactes"], "els contactes")}>
        {people.map((x, i) => (
          <div key={i} className="es-row" {...(main && !i ? editable(ctx, "info/contacte") : {})}><div className="t"><b>{x.name}</b>{x.role && <small>{x.role}</small>}</div><Phone who={x.name} phone={x.phone} />
            {x.email && <button type="button" className="es-act" aria-label={`Escriu un correu a ${x.name}`} title={x.email} onClick={() => openMail("mailto:" + x.email)}><Icon name="mail" size={19} /></button>}</div>
        ))}
      </Box>
    ) : fill("Afegeix contactes", "ruta/contactes", "info/contacte"),

    eats || sleeps || info.care.length > 0 ? (
      <Box key="menjar" icon="utensils" title="Hospitalitat" {...box("ruta/hospitalitat", "l'hospitalitat")}>
        {info.meals.map((m) => (
          <div key={m.id} className="es-row"><PlaceDot icon="meal" /><div className="t"><b>{m.name}{m.time && `, ${m.time}`}</b>{m.value && !isLink(m.value) && <small>{m.value}</small>}</div>
            {m.href && <GoTo place={{ label: m.name, name: isLink(m.value) ? "" : m.value, href: m.href }} />}</div>
        ))}
        {info.hotel && (<>
          <div className="es-row"><PlaceDot icon="hotel" /><div className="t"><b>{info.hotel.name}</b>{info.hotel.address && <small>{info.hotel.address}</small>}</div>
            {info.hotel.phone && <a className="es-act" href={info.hotel.phone.tel} aria-label={`Truca a ${info.hotel.name}, ${info.hotel.phone.shown}`} title={`Truca a ${info.hotel.name}, ${info.hotel.phone.shown}`}><Icon name="phone" size={19} /></a>}
            {info.hotel.href && <GoTo place={{ label: "Allotjament", name: info.hotel.name, href: info.hotel.href }} />}</div>
          {info.hotel.facts.length > 0 && <div className="es-facts">{info.hotel.facts.map((f) => <div key={f.label}>{f.label}<b>{f.value}</b></div>)}</div>}
        </>)}
        <Facts rows={info.care} />
        {canAdd && (!sleeps || info.meals.length < MEALS.length) && <div className="es-adds">
          {info.meals.length < MEALS.length && <button type="button" className="rs-meal-add" aria-busy={opening === "meal"} data-help="hospitalitat-restaurant" onClick={() => add("meal")}><span aria-hidden="true">+</span> Afegir restaurant</button>}
          {!sleeps && <button type="button" className="rs-meal-add" aria-busy={opening === "hotel"} data-help="hospitalitat-allotjament" onClick={() => add("hotel")}><span aria-hidden="true">+</span> Afegir allotjament</button>}
        </div>}
      </Box>
    ) : bolo && fill("Afegeix hospitalitat", "ruta/hospitalitat"),

    data.riders.length ? (
      <Box key="riders" icon="file" title={data.riders.length > 1 ? "Riders" : "Rider"} {...box("info/riders", data.riders.length > 1 ? "els riders" : "el rider")}>
        {data.riders.map((r) => (
          <div key={r.id} className="es-row es-rider"><div className="t"><b>{r.name}</b><State s={data.riderAnswer ? RIDER[data.riderAnswer] : undefined} /></div>
            <a className="es-act" href={paths.links.pdf(r.token)} target="_blank" rel="noreferrer" aria-label={`Obre el rider: ${r.name}`} title={`Obre el rider: ${r.name}`}><Icon name="file" size={19} /></a>
            <button type="button" className="es-act wa" aria-label={`Envia per WhatsApp: ${r.name}`} title="Envia per WhatsApp" onClick={() => window.open(whatsAppUrl(riderText(riderWords(false, c).message, [r])), "_blank")}><Icon name="whatsapp" size={19} /></button>
            <button type="button" className="es-act" aria-label={`Envia per correu: ${r.name}`} title="Envia per correu" onClick={() => { const w = riderWords(false, c); openMail(mailUrl(can.form ? c.contact?.email || "" : "", w.subject, riderText(w.message, [r]))); }}><Icon name="mail" size={19} /></button></div>
        ))}
      </Box>
    ) : bolo && fill("Tria el rider", "info/riders"),

    tech ? (
      <Box key="tecnica" icon="sliders" title="Detalls tècnics" {...box("ruta/tecnic", "els detalls tècnics")}>
        {info.counter && (
          <div className="es-row"><div className="t"><b>Contrarider</b>{(info.counter.notes || info.counter.file) && <small>{info.counter.notes || info.counter.file?.name}</small>}</div><State s={info.counter.status ? COUNTER[info.counter.status] : undefined} />
            {info.counter.file && <a className="es-act" href={info.counter.file.url} target="_blank" rel="noreferrer" aria-label="Obre el contrarider" title="Obre el contrarider"><Icon name="file" size={19} /></a>}</div>
        )}
        <Facts rows={info.tech} />
      </Box>
    ) : bolo && fill("Afegeix els detalls tècnics", "ruta/tecnic"),

    songs.card || ((bolo || kind === "assaig") && songs.empty),

    news || notes ? (
      <Box key="detalls" icon="list" title={agenda} zone={notes || !news ? noteZone : newsZone.zone} keyEdit={<>{news && newsZone.keyEdit}{notes && noteKey}</>}>
        {news && <div className={notes || writing ? "es-part" : undefined} {...newsZone.zone}>{news}</div>}
        {notesBox ? <div className={news ? "es-part" : undefined} data-part="ruta/detalls">{notesBox}</div>
          : notes ? <div className={news ? "es-part" : undefined} {...noteZone}><Words text={notes} /></div>
          : canNote && <div className="es-adds" data-part="ruta/detalls"><button type="button" className="rs-meal-add" data-help="esdeveniment-detalls" onClick={write}><span aria-hidden="true">+</span> Afegir detalls</button></div>}
        {bolo && !news && more("Afegir anunci i entrada", "info/anunci")}
      </Box>
    ) : notesBox ? <Box key="detalls" icon="list" title={agenda} className="es-fillbox" zone={{ "data-part": "ruta/detalls" }}>{notesBox}</Box>
      : canNote && <button key="detalls" type="button" className="es-fill" data-part="ruta/detalls info/anunci" data-help="esdeveniment-detalls" onClick={write}><Icon name="plus" size={17} />{kind === "reunio" ? "Afegeix l'ordre del dia" : "Afegeix detalls"}</button>,

    data.shareLink && <Regidor key="regidor" ctx={ctx} />,
  ].filter(Boolean);

  // Els que tenen contingut, primer; els accessos per omplir els buits, tots plegats al final.
  // Quan un s'omple, torna sol al lloc que li toca.
  const isFill = (b: ReactNode) => (b as { props?: { className?: string } }).props?.className?.startsWith("es-fill");
  const full = blocks.filter((b) => !isFill(b)), empty = blocks.filter(isFill);
  const hours = moments.length ? <Hours ctx={ctx} /> : null;
  const out = ctx.remove && <DeleteButton className="es-del" onClick={ctx.remove} help="bolo-eliminar">Eliminar {bareEvent(kind)}</DeleteButton>;
  if (!hours && !blocks.length) return <><p className="es-note">Encara no hi ha cap informació.</p>{out}</>;
  return (<>
    <div className={hours ? "es-cols info" : ""}>
      {hours}
      <div className="es-masonry">{full}{empty.length > 0 && <div className="es-stack">{empty}</div>}</div>
    </div>
    {out}
    {adding && <adding.View ctx={ctx} what={adding.what} onClose={() => setAdding(null)} />}
    {songs.editor}
  </>);
}

// Els horaris, com una línia del dia: el que ja ha passat, el que hi ha ara i quant en queda.
function Hours({ ctx }: { ctx: EventCtx }) {
  const { moments, now } = ctx, all = ctx.live?.phases || [];
  const { cur: on, live } = now === null ? { cur: -1, live: false } : nowAndNext(ctx.live, now);
  // Els viatges no surten aquí: mentre se'n fa un, cap fase és la d'ara i les d'abans ja han passat.
  const cur = live ? moments.indexOf(all[on]) : -1, passed = !live || now === null ? 0 : cur >= 0 ? cur : moments.filter((p) => p.at <= now).length;
  const at = now === null ? null : new Date(now);
  return (
    <Box icon="clock" title="Horaris" className="es-stay" end={live && at && `Són les ${pad(at.getHours())}:${pad(at.getMinutes())}`} zone={editable(ctx, "ruta/horaris")} keyEdit={<KeyEdit ctx={ctx} at="ruta/horaris" what="els horaris" />}>
      <ol className="es-line">
        {moments.map((p, i) => {
          const next = moments[i + 1], here = live && i === cur, stop = p.until || next?.at || 0;
          const done = i < passed ? 100 : here && next && now !== null ? Math.min(100, Math.round(((now - p.at) / Math.max(1, next.at - p.at)) * 100)) : 0;
          const more = here ? (stop && now !== null && stop > now ? `Ara. Queden ${untilText(stop - now)}` : "Ara")
            : live && i === 0 && cur < 0 && !passed && now !== null ? `D'aquí a ${untilText(p.at - now)}` : [p.end && `Fins a les ${p.end}`, p.notes].filter(Boolean).join(". ");
          return (
            <li key={i} className={"es-ph" + (i < passed ? " past" : "") + (here ? " cur" : "") + (p.hl ? " hl" : "")} style={{ ["--done" as string]: `${live ? done : 0}%` }} aria-current={here ? "step" : undefined}>
              <time>{p.time}</time><span className="es-bul" /><div className="es-what"><b>{p.name}</b>{more && <small>{more}</small>}</div>
            </li>
          );
        })}
      </ol>
    </Box>
  );
}

// Dades curtes, una per línia. Les que són un enllaç, amb el botó per obrir-lo.
function Facts({ rows }: { rows: { label: string; value: string }[] }) {
  if (!rows.length) return null;
  const links = rows.filter((r) => isLink(r.value)), texts = rows.filter((r) => !isLink(r.value));
  return (<>
    {links.map((r) => <div key={r.label} className="es-row"><div className="t"><b>{r.label}</b></div><a className="es-act" href={r.value} target="_blank" rel="noreferrer" aria-label={`Obre: ${r.label}`} title={`Obre: ${r.label}`}><Icon name="external" size={19} /></a></div>)}
    {texts.length > 0 && <ul className="es-list">{texts.map((r) => <li key={r.label}><span><b>{r.label}</b> {r.value}</span></li>)}</ul>}
  </>);
}

// El text lliure, amb els enllaços que hi hagi com a botó.
function Words({ text }: { text: string }) {
  return <p className="es-text">{text.split(/(https?:\/\/\S+)/i).map((t, i) => i % 2
    ? <a key={i} className="es-tag" href={t} target="_blank" rel="noreferrer" title={t}><Icon name="external" size={14} />{t.replace(/^https?:\/\/(www\.)?/i, "").split("/")[0]}</a> : t)}</p>;
}

// L'enllaç perquè l'ajuntament, el promotor o la sala hi posin el que falta:
// per a qui pot editar esdeveniments sense ser admin (que el té al formulari).
function Regidor({ ctx: { data, fail } }: { ctx: EventCtx }) {
  const router = useRouter(), link = data.shareLink!;
  const [copied, setCopied] = useState(false);
  const [busy, start] = useTransition();
  const url = () => window.location.origin + paths.links.form(link.id);
  const code = () => start(async () => {
    try { await (link.code ? clearShareLinkCodeAction(link.id) : setShareLinkCodeAction(link.id, "event")); router.refresh(); } catch { fail("No s'ha pogut canviar el codi. Torna-ho a provar."); }
  });
  return (
    <Box icon="link" title="Enllaç per al promotor">
      <p className="es-text">Perquè l&apos;ajuntament, el promotor o la sala hi posin el que falta.</p>
      {link.code && <div className="es-facts"><div>Codi d&apos;accés<b>{link.code}</b></div></div>}
      <div className="es-btns">
        <button type="button" className="es-btn lilac" onClick={async () => { await copyText(url()); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }}><Icon name={copied ? "check" : "copy"} size={17} />{copied ? "Copiat" : "Copia l'enllaç"}</button>
        <button type="button" className="es-btn" disabled={busy} onClick={code}><Icon name={link.code ? "x" : "lock"} size={17} />{link.code ? "Treu el codi" : "Posa-hi un codi"}</button>
      </div>
    </Box>
  );
}
