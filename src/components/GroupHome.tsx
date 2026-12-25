"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import Icon, { type IconName } from "@/components/Icon";
import { InstagramIcon, YoutubeIcon, TiktokIcon, SpotifyIcon } from "@/components/SocialIcons";
import { logoPlate, logoRatio, type LogoPlate } from "@/lib/logo";
import { bandColor, bandPhotoDataUri, instrumentsFor, personPhotoDataUriColored } from "@/lib/tags";
import { FOLLOWERS_KEY, PLATFORM_META, SOCIAL_PLATFORMS, formatCompact, formatHeroNumber, formatNumber, isTracked } from "@/lib/social-history";
import { normalize } from "@/lib/text";
import type { Band, SocialPlatform, SocialStats } from "@/lib/types";

// La primera pantalla de la pestanya Grup: la capçalera de cartell (portada de
// banda a banda i el logo gran al mig), una fitxa per secció i les xarxes. En
// obrir una secció, la capçalera es queda en una línia amb les icones de totes.

export type GroupTab = "inici" | "equip" | "cancons" | "documents" | "contactes" | "permisos";
export const GROUP_TABS: Record<GroupTab, { label: string; icon: IconName; hue: number }> = {
  inici: { label: "Inici", icon: "home", hue: 330 },
  equip: { label: "Equip", icon: "users", hue: 290 },
  cancons: { label: "Cançons", icon: "music", hue: 155 },
  documents: { label: "Documents", icon: "file", hue: 75 },
  contactes: { label: "Contactes", icon: "phone", hue: 230 },
  permisos: { label: "Permisos", icon: "lock", hue: 10 },
};
const hue = (h: number) => ({ "--hue": h }) as CSSProperties;

// ---------- Logo ----------
const known = new Map<string, LogoPlate>(); // el que ja s'ha mirat, per no fer pampallugues

// Quina placa li cal al logo (vegeu logoPlate). Fins que no s'ha mirat, res.
function useLogoPlate(src?: string): LogoPlate | undefined {
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!src || known.has(src)) return;
    const img = new Image();
    const done = (p: LogoPlate) => { known.set(src, p); redraw((x) => x + 1); };
    img.onload = () => {
      try {
        const c = document.createElement("canvas"), n = 64;
        c.width = c.height = n;
        const g = c.getContext("2d", { willReadFrequently: true })!;
        g.drawImage(img, 0, 0, n, n);
        done(logoPlate(g.getImageData(0, 0, n, n).data));
      } catch { done("clara"); } // el navegador no el deixa mirar
    };
    img.onerror = () => done("clara");
    img.src = src;
    return () => { img.onload = img.onerror = null; };
  }, [src]);
  return src ? known.get(src) : "plena"; // sense logo, el dibuix de l'app ja porta fons
}

// Fins que no se sap la placa, no surt: un logo blanc no s'ha de veure en blanc.
function GroupLogo({ band, plate }: { band: Band; plate?: LogoPlate }) {
  const ratio = logoRatio(band.logoAspect);
  return (
    <span className={"gr-logo " + (plate || "mirant") + (ratio > 2 ? " wide" : "")} style={{ "--r": band.logo ? ratio : 1 } as CSSProperties}>
      <img src={band.logo || bandPhotoDataUri(band)} alt="" />
    </span>
  );
}

// ---------- Capçalera ----------
type HeadProps = { band: Band; onShare: () => void; sharing: boolean; onEdit?: () => void };

function HeadButtons({ onShare, sharing, onEdit }: Omit<HeadProps, "band">) {
  return (
    <div className="gr-btns">
      <button type="button" className="gr-btn" disabled={sharing} onClick={onShare} aria-label="Comparteix la pàgina pública del grup" title="Pàgina pública del grup, per compartir amb qui vulguis">
        <Icon name="share" size={17} /><span>{sharing ? "Obrint…" : "Comparteix"}</span>
      </button>
      {onEdit && <button type="button" className="gr-btn" onClick={onEdit} aria-label="Edita el grup" title="Edita el nom, el logo i la portada"><Icon name="pencil" size={16} /><span>Edita el grup</span></button>}
    </div>
  );
}

export function GroupHero({ band, ...buttons }: HeadProps) {
  const c1 = band.color1 || "#8b7bff", c2 = band.color2 || "#3b3358", plate = useLogoPlate(band.logo);
  return (
    <header className="gr-hero">
      {band.coverUrl
        ? <div className="gr-cover" style={{ backgroundImage: `url(${band.coverUrl})`, backgroundPosition: band.coverPos || "50% 50%" }} />
        : (
          // Sense foto: els colors del grup, apagats, i el logo gran al fons.
          <div className="gr-cover plain" style={{ "--c1": c1, "--c2": c2 } as CSSProperties}>
            {band.logo && plate && plate !== "plena" && <i style={{ WebkitMaskImage: `url(${band.logo})`, maskImage: `url(${band.logo})` }} />}
          </div>
        )}
      <HeadButtons {...buttons} />
      <div className="gr-id">
        <GroupLogo band={band} plate={plate} />
        <h1 className="gr-name">{band.name}</h1>
        {(band.tags || []).length > 0 && <div className="gr-tags">{band.tags.map((t) => <span key={t} className="gr-tag">{t}</span>)}</div>}
      </div>
    </header>
  );
}

// Dins d'una secció: el logo, el nom i les icones de totes les seccions. Al
// mòbil, en baixar per la llista, es queden a dalt només les icones.
export function GroupBar({ band, tabs, tab, onOpen, ...buttons }: HeadProps & { tabs: GroupTab[]; tab: GroupTab; onOpen: (t: GroupTab) => void }) {
  const ref = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), plate = useLogoPlate(band.logo);
  useEffect(() => {
    const bar = ref.current, head = document.querySelector<HTMLElement>(".mobile-head");
    if (!bar) return;
    const place = () => bar.style.setProperty("--stick", (head?.offsetHeight || 0) - (top.current?.offsetHeight || 0) - 14 + "px");
    place();
    const ro = new ResizeObserver(place);
    if (head) ro.observe(head);
    ro.observe(bar);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="gr-bar" ref={ref}>
      <div className="gr-bar-id" ref={top}>
        <GroupLogo band={band} plate={plate} />
        <h1 className="gr-name">{band.name}</h1>
        <HeadButtons {...buttons} />
      </div>
      <nav className="gr-nav" aria-label="Seccions del grup">
        {tabs.map((t) => (
          <button key={t} type="button" className={t === tab ? "on" : undefined} style={hue(GROUP_TABS[t].hue)} aria-current={t === tab ? "page" : undefined} onClick={() => onOpen(t)}>
            <Icon name={GROUP_TABS[t].icon} size={18} /><span>{GROUP_TABS[t].label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

// ---------- Fitxes ----------
// Una secció, amb el seu resum: el text curt surt al mòbil i les pastilles i
// les línies, a l'escriptori.
export type SectionCard = { tab: GroupTab; short: string; pills: string[]; rows: { t: string; s?: string }[]; empty?: string };

function CardHead({ tab, short, pills, children }: { tab: GroupTab; short: string; pills: string[]; children?: ReactNode }) {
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

const SHOWN = 8; // les cares que surten a la fitxa d'Equip
const NET_HUE: Record<SocialPlatform, number> = { instagram: 0, tiktok: 200, spotify: 150, youtube: 27 };
const NET_ICON: Record<SocialPlatform, ReactNode> = { instagram: <InstagramIcon />, tiktok: <TiktokIcon />, spotify: <SpotifyIcon />, youtube: <YoutubeIcon /> };
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const signed = (n: number) => (n > 0 ? "+" : "−") + formatNumber(Math.abs(n));

export function GroupCards({ band, photosByName, backups, pending, cards, onOpen, invite, socialPrev, socialsHref }: {
  band: Band;
  photosByName: Record<string, string>;
  backups: number;
  pending: number; // candidatures de suplent per respondre
  cards: SectionCard[];
  onOpen: (t: GroupTab) => void;
  invite?: { copied: boolean; run: () => void };
  socialPrev: Partial<SocialStats>;
  socialsHref?: string; // la pàgina de xarxes, només per a qui les pot gestionar
}) {
  const c1 = band.color1 || bandColor(band.id).color, c2 = band.color2 || bandColor(band.id + "x").color;
  const people = band.members.slice(0, SHOWN), more = band.members.length - people.length;
  const team = [...(band.members.length ? [count(band.members.length, "músic", "músics")] : []), ...(band.crew.length ? [`${band.crew.length} crew`] : []), ...(backups ? [count(backups, "suplent", "suplents")] : [])];

  const stats: SocialStats = band.socialStats || {};
  const nets = SOCIAL_PLATFORMS.filter((p) => isTracked(p, band.socialTracking, band.socialLinks));
  const delta = (k?: keyof SocialStats) => (k && stats[k] != null && socialPrev[k] != null ? stats[k]! - socialPrev[k]! : 0);
  const followers = nets.reduce((n, p) => n + ((FOLLOWERS_KEY[p] && stats[FOLLOWERS_KEY[p]!]) || 0), 0);
  const month = nets.reduce((n, p) => n + delta(FOLLOWERS_KEY[p]), 0);

  return (
    <div className="gr-home">
      <div className="gr-main">
        <section className="gr-card" style={hue(GROUP_TABS.equip.hue)}>
          <button type="button" className="gr-hit" aria-label="Obre Equip" onClick={() => onOpen("equip")} />
          <CardHead tab="equip" short={team.join(" · ") || "Encara no hi ha ningú"} pills={team}>
            <span className="gr-grow" />
            {pending > 0 && <span className="gr-pill desk" style={hue(75)}>{count(pending, "candidatura", "candidatures")}</span>}
            {invite && (
              <button type="button" className="gr-btn" onClick={invite.run} aria-label="Convida algú al grup" title="Copia l'enllaç per unir-se al grup">
                <Icon name={invite.copied ? "check" : "userplus"} size={17} /><span>{invite.copied ? "Copiat" : "Convida"}</span>
              </button>
            )}
          </CardHead>
          {(people.length > 0 || pending > 0) && (
            <div className="gr-people">
              {people.map((p) => {
                const photo = photosByName[normalize(p.name)];
                return (
                  <span key={p.name} className="gr-person">
                    <img src={photo ? `/api/file/${photo}` : personPhotoDataUriColored(p.name, c1, c2)} alt="" />
                    <b>{p.name}</b><small>{instrumentsFor(p)[0] || "Músic"}</small>
                  </span>
                );
              })}
              {more > 0 && <span className="gr-person"><i>+{more}</i></span>}
              {pending > 0 && <span className="gr-pill phone" style={hue(75)}>{count(pending, "candidatura", "candidatures")}</span>}
            </div>
          )}
        </section>

        <div className="gr-tiles">
          {cards.map((c) => (
            <section key={c.tab} className="gr-card" style={hue(GROUP_TABS[c.tab].hue)}>
              <button type="button" className="gr-hit" aria-label={"Obre " + GROUP_TABS[c.tab].label} onClick={() => onOpen(c.tab)} />
              <CardHead tab={c.tab} short={c.short} pills={c.pills} />
              <div className="gr-rows">
                {c.rows.map((r, i) => <div key={i}><b>{r.t}</b>{r.s && <span>{r.s}</span>}</div>)}
                {c.rows.length === 0 && c.empty && <div><span>{c.empty}</span></div>}
              </div>
            </section>
          ))}
        </div>
      </div>

      <section className="gr-nets">
        <div className="concerts-section-divider">
          <span>Xarxes socials</span>
          {followers > 0 && <span className="gr-pill" style={hue(330)} title={formatNumber(followers)}>{formatHeroNumber(followers)} seguidors</span>}
          {month !== 0 && <span className="gr-pill" style={hue(month > 0 ? 155 : 25)}>{signed(month)} aquest mes</span>}
        </div>
        {nets.length === 0 && (socialsHref
          ? <Link href={socialsHref} className="gr-card gr-net-none" style={hue(330)}><span className="gr-ic"><Icon name="link" size={18} /></span>Connecta les xarxes del grup</Link>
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
    </div>
  );
}
