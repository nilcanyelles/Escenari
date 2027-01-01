"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import BackLink from "@/components/BackLink";
import Icon, { type IconName } from "@/components/Icon";
import SocialConnect from "@/components/SocialConnect";
import PeopleLine from "@/components/PeopleLine";
import { SAVE_SLOT } from "@/components/SaveInBar";
import GroupCover from "@/components/GroupCover";
import { InfoButton, type InfoRow } from "@/components/ShareBits";
import { fitOf, useDark } from "@/components/BandLogo";
import { NET_ICON } from "@/components/SocialIcons";
import { logoBounds, logoPlate, logoRatio, type LogoPlate } from "@/lib/logo";
import { bandColor, bandPhotoDataUri, instrumentsFor, splitInstruments } from "@/lib/tags";
import { FOLLOWERS_KEY, PLATFORM_META, SOCIAL_PLATFORMS, formatCompact, formatHeroNumber, formatNumber, isTracked } from "@/lib/social-history";
import { normalize } from "@/lib/text";
import type { GroupTab } from "@/lib/perms";
import type { ResourceTab } from "@/lib/my-groups";
import type { Band, SocialPlatform, SocialStats } from "@/lib/types";

// La primera pantalla de la pestanya Grup: la capçalera de cartell (portada de
// banda a banda i el logo gran al mig), una fitxa per secció i les xarxes.

/** Les pantalles de la configuració (GroupSettings); els permisos també en són una. */
export type SettingsTab = "config" | "dades" | "valors" | "diners" | "perill";
/** El que es pot obrir dins del grup: les seccions i les parts de «Documents». */
export type HomeTab = GroupTab | ResourceTab | SettingsTab;
export const GROUP_TABS: Record<HomeTab, { label: string; icon: IconName; hue: number }> = {
  inici: { label: "Inici", icon: "home", hue: 330 },
  equip: { label: "Equip", icon: "users", hue: 290 },
  cancons: { label: "Cançons", icon: "music", hue: 155 },
  recursos: { label: "Documents", icon: "file", hue: 75 },
  documents: { label: "Riders", icon: "file", hue: 75 },
  cotxes: { label: "Vehicles", icon: "van", hue: 155 },
  contactes: { label: "Contactes", icon: "phone", hue: 230 },
  config: { label: "Configuració del grup", icon: "settings", hue: 290 },
  dades: { label: "Dades del grup", icon: "image", hue: 330 },
  permisos: { label: "Membres i permisos", icon: "lock", hue: 290 },
  valors: { label: "Valors per defecte", icon: "file", hue: 230 },
  diners: { label: "Caixet i comissió", icon: "euro", hue: 155 },
  perill: { label: "Zona de perill", icon: "alert", hue: 25 },
};
/** La marca de l'ajuda «?» (src/lib/help-tasks.ts) de cada secció: a la seva targeta d'Inici i a la barra. */
export const helpMark: Record<HomeTab, string> = { config: "grup-config", dades: "grup-config-dades", valors: "grup-config-valors", diners: "grup-config-diners", perill: "grup-config-perill", recursos: "grup-tab-recursos", cotxes: "grup-tab-cotxes", inici: "grup-tab-inici", equip: "grup-tab-equip", cancons: "grup-tab-cancons", documents: "grup-tab-documents", contactes: "grup-tab-contactes", permisos: "grup-tab-permisos" };
const hue = (h: number) => ({ "--hue": h }) as CSSProperties;

// ---------- Logo ----------
type Logo = { src: string; white?: string; black?: string; plate: LogoPlate; ratio: number };
const known = new Map<string, Logo>(); // el que ja s'ha mirat, per no fer pampallugues
const within = (n: number) => Math.min(3, Math.max(1, n));

// El logo a punt per ensenyar: sobre quina placa (vegeu logoPlate) i sense el
// marge buit que porti la imatge, que el faria sortir petit. Només canvia el que
// es veu, no el fitxer. Fins que no s'ha mirat, res.
function readLogo(src: string, img: HTMLImageElement, aspect: number): Logo {
  const W = img.naturalWidth, H = img.naturalHeight, k = 256 / Math.max(W, H);
  const draw = (w: number, h: number, ...from: [number, number, number, number]) => {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, ...from, 0, 0, c.width, c.height);
    return { c, g };
  };
  const { c, g } = draw(W * k, H * k, 0, 0, W, H), px = g.getImageData(0, 0, c.width, c.height).data;
  const plate = logoPlate(px), b = logoBounds(px, c.width, c.height), w = b.w * W, h = b.h * H;
  if (plate === "plena") return { src, plate, ratio: aspect }; // amb fons propi, la forma triada a «Dades del grup»
  const out = Math.min(1, 600 / Math.max(w, h)), cut = draw(w * out, h * out, b.x * W, b.y * H, w, h);
  const whole = b.w > 0.96 && b.h > 0.96;
  return { src: whole ? src : cut.c.toDataURL("image/png"), white: fitOf(cut.c, cut.g, true), black: fitOf(cut.c, cut.g, false), plate, ratio: within(whole ? W / H : w / h) };
}
export function useLogo(band: Band): Logo | undefined {
  const src = band.logo, aspect = within(logoRatio(band.logoAspect)), key = src + " " + aspect, [, redraw] = useState(0);
  useEffect(() => {
    if (!src || known.has(key)) return;
    const img = new Image();
    const done = (l?: Logo) => { known.set(key, l || { src, plate: "clara", ratio: aspect }); redraw((x) => x + 1); };
    img.onload = () => { try { done(readLogo(src, img, aspect)); } catch { done(); } }; // si el navegador no el deixa mirar, tal com és
    img.onerror = () => done();
    img.src = src;
    return () => { img.onload = img.onerror = null; };
  }, [src, aspect, key]);
  return src ? known.get(key) : { src: bandPhotoDataUri(band), plate: "plena", ratio: 1 }; // sense logo, el dibuix de l'app
}

export function GroupLogo({ logo }: { logo?: Logo }) {
  // Amb parts negres, en mode fosc surten en blanc; amb parts blanques, en mode clar, en negre.
  const dark = useDark(), other = dark ? logo?.white : logo?.black;
  return (
    <span className={"gr-logo " + (other ? (dark ? "fosca" : "clara") : logo?.plate || "mirant") + (logo && logo.ratio > 2 ? " wide" : "")} style={{ "--r": logo?.ratio || 1 } as CSSProperties}>
      {logo && <img src={other || logo.src} alt="" />}
    </span>
  );
}

// ---------- Capçalera ----------
/** La portada d'un grup sense foto: els seus colors, apagats, i el logo gran al fons. */
export function GroupPlain({ colors: [c1, c2], logo }: { colors: [string, string]; logo?: Logo }) {
  return (
    <div className="gr-cover plain" style={{ "--c1": c1, "--c2": c2 } as CSSProperties}>
      {logo && logo.plate !== "plena" && <i style={{ WebkitMaskImage: `url(${logo.src})`, maskImage: `url(${logo.src})` }} />}
    </div>
  );
}
export function GroupHero({ band, onEdit }: { band: Band; onEdit?: () => void }) {
  const c1 = band.color1 || "#8b7bff", c2 = band.color2 || "#3b3358", logo = useLogo(band);
  return (
    <header className={"gr-hero" + (band.coverUrl ? " gr-photo-on" : "")}>
      {band.coverUrl
        ? <GroupCover src={band.coverUrl} pos={band.coverPos} />
        : <GroupPlain colors={[c1, c2]} logo={logo} />}
      <div className="gr-id">
        <GroupLogo logo={logo} />
        <h1 className="gr-name">{band.name}</h1>
        {(band.tags || []).length > 0 && <div className="gr-tags">{band.tags.map((t) => <span key={t} className="gr-tag">{t}</span>)}</div>}
      </div>
      {onEdit && <button type="button" className="gr-gear" data-help="grup-edita" onClick={onEdit} aria-label="Configuració del grup" title="Configuració del grup"><Icon name="gear" size={24} /></button>}
    </header>
  );
}

// El títol d'una secció. Les parts de «Documents» i les de la configuració el porten a la vista, amb el botó per tornar-hi.
export function GroupBar({ name, tab, back, info, onBack }: { name: string; tab: HomeTab; info?: InfoRow[]; back?: HomeTab; onBack?: () => void }) {
  if (!onBack) return <h1 className="sr-only">{GROUP_TABS[tab].label} · {name}</h1>;
  if (tab === "dades" || tab === "valors") return ( // sempre a la vista, amb el botó de desar (SaveInBar)
    <div className="gr-back saves">
      <div className="gr-back-l">
        <BackLink onClick={onBack} className="icon-only"><span className="sr-only">Torna a {GROUP_TABS[back || "inici"].label}</span></BackLink>
        <h1>{GROUP_TABS[tab].label}<span className="sr-only"> · {name}</span></h1>
        {info && <InfoButton title={GROUP_TABS[tab].label} rows={info} />}
      </div>
      <span id={SAVE_SLOT} className="gr-back-r" />
    </div>
  );
  return (
    <div className="gr-back">
      <BackLink onClick={onBack} className="icon-only"><span className="sr-only">Torna a {GROUP_TABS[back || "inici"].label}</span></BackLink>
      <h1 className="routes-title">{GROUP_TABS[tab].label}<span className="sr-only"> · {name}</span></h1>
      {info && <InfoButton title={GROUP_TABS[tab].label} rows={info} />}
    </div>
  );
}

// ---------- Fitxes ----------
// Una secció, amb el seu resum: el text curt surt al mòbil i les pastilles i
// les línies, a l'escriptori.
export type SectionCard = { tab: HomeTab; short: string; pills: string[]; rows: { t: string; s?: string }[]; empty?: string };

function CardHead({ tab, short, pills, children }: { tab: HomeTab; short: string; pills: string[]; children?: ReactNode }) {
  const m = GROUP_TABS[tab];
  return (
    <div className="gr-card-head">
      <span className="gr-ic"><Icon name={m.icon} size={18} /></span>
      <span className="gr-card-t"><h2>{m.label}</h2><small>{short}</small></span>
      {pills.map((p) => <span key={p} className="gr-pill desk">{p}</span>)}
      {children}
    </div>
  );
}

export function SectionCards({ cards, onOpen }: { cards: SectionCard[]; onOpen: (t: HomeTab) => void }) {
  return (
    <div className="gr-tiles">
      {cards.map((c) => (
        <section key={c.tab} className="gr-card" style={hue(GROUP_TABS[c.tab].hue)}>
          <button type="button" className="gr-hit" aria-label={"Obre " + GROUP_TABS[c.tab].label} data-help={helpMark[c.tab]} onClick={() => onOpen(c.tab)} />
          <CardHead tab={c.tab} short={c.short} pills={c.pills} />
          <div className="gr-rows">
            {c.rows.map((r, i) => <div key={i}><b>{r.t}</b>{r.s && <span>{r.s}</span>}</div>)}
            {c.rows.length === 0 && c.empty && <div><span>{c.empty}</span></div>}
          </div>
        </section>
      ))}
    </div>
  );
}

const NETS_HELP: InfoRow[] = [
  { icon: "users", text: "Serveix per fer el seguiment dels seguidors: quants en guanyeu o en perdeu cada mes a cada xarxa." },
  { icon: "refresh", text: "Les xifres s'actualitzen soles cada dia. Les d'Instagram sovint s'han d'escriure a mà." },
];
const NET_HUE: Record<SocialPlatform, number> = { instagram: 0, tiktok: 200, spotify: 150, youtube: 27 };
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const signed = (n: number) => (n > 0 ? "+" : "−") + formatNumber(Math.abs(n));

export function GroupCards({ first, band, photosByName, mostDone, attended, backups, pending, cards, onOpen, socialPrev, socialsHref, editsSocials }: {
  first?: ReactNode; // els esdeveniments, per sobre de tot
  band: Band;
  photosByName: Record<string, string>;
  mostDone: (name: string, does: string[]) => string[]; // el que toca més, al davant
  attended: Record<string, number>; // a quants esdeveniments ha anat cadascú (per nom normalitzat)
  backups: number;
  pending: number; // candidatures de suplent per respondre
  cards: SectionCard[];
  onOpen: (t: HomeTab) => void;
  socialPrev: Partial<SocialStats>;
  socialsHref?: string; // la pàgina amb l'evolució de cada xarxa, només per al gestor
  editsSocials?: boolean;
}) {
  const [connecting, setConnecting] = useState(false);
  const c1 = band.color1 || bandColor(band.id).color, c2 = band.color2 || bandColor(band.id + "x").color;
  // Músics i crew junts (qui és a tots dos llocs, un sol cop): primer qui ha anat a més esdeveniments; si empaten, com al grup.
  const crew = band.crew.filter((p) => !band.members.some((m) => normalize(m.name) === normalize(p.name)));
  const people = [
    ...band.members.map((p) => { const plays = mostDone(p.name, instrumentsFor(p))[0]; return { name: p.name, plays, does: plays || "Músic" }; }),
    ...crew.map((p) => ({ name: p.name, plays: undefined, does: mostDone(p.name, splitInstruments(p.role || ""))[0] || "Crew" })),
  ].map((p) => ({ ...p, photo: photosByName[normalize(p.name)] })).sort((a, b) => (attended[normalize(b.name)] || 0) - (attended[normalize(a.name)] || 0));
  const team = [...(band.members.length ? [count(band.members.length, "músic", "músics")] : []), ...(band.crew.length ? [`${band.crew.length} crew`] : []), ...(backups ? [count(backups, "suplent", "suplents")] : [])];

  const stats: SocialStats = band.socialStats || {};
  const nets = SOCIAL_PLATFORMS.filter((p) => isTracked(p, band.socialTracking, band.socialLinks));
  const delta = (k?: keyof SocialStats) => (k && stats[k] != null && socialPrev[k] != null ? stats[k]! - socialPrev[k]! : 0);
  const followers = nets.reduce((n, p) => n + ((FOLLOWERS_KEY[p] && stats[FOLLOWERS_KEY[p]!]) || 0), 0);
  const month = nets.reduce((n, p) => n + delta(FOLLOWERS_KEY[p]), 0);

  return (
    <div className="gr-home">
      {first}
      <div className="gr-main">
        <section className="gr-card" style={hue(GROUP_TABS.equip.hue)}>
          <button type="button" className="gr-hit" aria-label="Obre Equip" data-help={helpMark.equip} onClick={() => onOpen("equip")} />
          <CardHead tab="equip" short={team.join(" · ") || "Encara no hi ha ningú"} pills={team}>
            <span className="gr-grow" />
            {pending > 0 && <span className="gr-pill desk" style={hue(75)}>{count(pending, "candidatura", "candidatures")}</span>}
          </CardHead>
          {(people.length > 0 || pending > 0) && (
            <div className="gr-people">
              {people.length > 0 && <PeopleLine people={people} c1={c1} c2={c2} />}
              {pending > 0 && <span className="gr-pill phone" style={hue(75)}>{count(pending, "candidatura", "candidatures")}</span>}
            </div>
          )}
        </section>

        <SectionCards cards={cards} onOpen={onOpen} />
      </div>

      <section className="gr-nets">
        <div className="concerts-section-divider">
          <span className="gr-nets-t">Xarxes socials<InfoButton title="Xarxes socials" rows={NETS_HELP} /></span>
          {followers > 0 && <span className="gr-pill" style={hue(330)} title={formatNumber(followers)}>{formatHeroNumber(followers)} seguidors</span>}
          {month !== 0 && <span className="gr-pill" style={hue(month > 0 ? 155 : 25)}>{signed(month)} aquest mes</span>}
          {editsSocials && nets.length > 0 && (
            <button type="button" className="gr-btn sc-edit" onClick={() => setConnecting(true)} aria-label="Connecta o canvia les xarxes" title="Connecta o canvia les xarxes"><Icon name={nets.length < SOCIAL_PLATFORMS.length ? "plus" : "pencil"} size={17} /></button>
          )}
        </div>
        {nets.length === 0 && (editsSocials
          ? (
            <button type="button" className="gr-card gr-net-none sc-start" style={hue(330)} onClick={() => setConnecting(true)}>
              <span className="sc-icons" aria-hidden="true">{SOCIAL_PLATFORMS.map((p) => <span key={p} className="bento-social-icon" style={{ background: PLATFORM_META[p].gradient }}>{NET_ICON[p]}</span>)}</span>
              <span className="gr-pill"><Icon name="plus" size={15} />Connecta les xarxes</span>
            </button>
          )
          : <div className="gr-card gr-net-none" style={hue(330)}>El grup encara no té cap xarxa connectada.</div>)}
        <div className="gr-net-list">
          {nets.map((p) => {
            const [m, ...rest] = PLATFORM_META[p].metrics, v = stats[m.key], d = delta(m.key);
            const body = (
              <>
                <span className="bento-social-icon" role="img" aria-label={PLATFORM_META[p].label} style={{ background: PLATFORM_META[p].gradient }}>{NET_ICON[p]}</span>
                <span className="gr-net-t"><b>{PLATFORM_META[p].label}</b><small>{m.short}</small>{rest.map((x) => stats[x.key] != null && <small key={x.key}>{formatCompact(stats[x.key]!)} {x.short}</small>)}</span>
                <span className="gr-net-n">
                  <strong title={v != null ? formatNumber(v) : undefined}>{v != null ? formatHeroNumber(v) : "—"}</strong>
                  {d !== 0 && <em className={d > 0 ? "up" : "down"} title={signed(d) + " aquest mes"}>{signed(d)}</em>}
                </span>
              </>
            );
            return socialsHref
              ? <Link key={p} href={socialsHref} className="gr-card gr-net" style={hue(NET_HUE[p])} title="Mira'n l'evolució mes a mes">{body}</Link>
              : <div key={p} className="gr-card gr-net" style={hue(NET_HUE[p])}>{body}</div>;
          })}
        </div>
      </section>
      {connecting && <SocialConnect band={band} onClose={() => setConnecting(false)} />}
    </div>
  );
}
