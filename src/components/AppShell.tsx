"use client";

import Link from "next/link";
import BandLogo from "@/components/BandLogo";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { NavIcon, type NavPage } from "@/lib/nav";
import { bandPhotoDataUri } from "@/lib/tags";
import type { HelpAccess } from "@/lib/help";
import EventPreviewLayer from "@/components/EventPreviewLayer";
import ProfileMenu from "@/components/ProfileMenu";
import { HelpButton, HelpDialog, HelpGuide } from "@/components/Help";
import { SearchButton, SearchDialog } from "@/components/SearchDialog";
import { showSoon, SoonToast } from "@/components/Soon";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export type ShellUser = {
  name: string;
  roleLabel: string;
  photoUrl?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  // Només per a un gestor que també toca en algun grup: alterna entre la
  // vista de gestió i la de músic sense canviar de compte ni de correu (al
  // menú del perfil, a dalt a la dreta).
  switchView?: { href: string; label: string; mode: "manager" | "artist" };
};
export type ShellBand = { id: string; name: string; logo: string; color1: string; tags?: string[] };

const BAND_COOKIE = "escenari_band";

function setBandCookie(id: string) {
  document.cookie = `${BAND_COOKIE}=${encodeURIComponent(id)}; path=/; max-age=31536000; samesite=lax`;
}

// Icones SVG — vegeu RailIcons.tsx.
export type RailLink = { href: string; label: string; icon: React.ReactNode; userPhoto?: boolean }; // userPhoto: la foto de perfil en comptes de la icona
export type ShellAgency = { name: string; logo: string };

// Pestanya activa de dalt. Rutes i gires és una vista d'Esdeveniments
// (selector a dalt de les dues), així que hi manté marcada «Esdeveniments».
function isTabActive(pathname: string, href: string) {
  if (pathname === href || pathname.startsWith(href + "/")) return true;
  const rutes = href.replace(/concerts$/, "rutes");
  return rutes !== href && (pathname === rutes || pathname.startsWith(rutes + "/"));
}

// Una pestanya que encara no s'obre: en tocar-la, avisa i no et mou d'on ets.
const soonProps = (p: NavPage) => (p.soon ? { title: `${p.label}: ben aviat`, prefetch: false, "aria-disabled": true, onClick: (e: React.MouseEvent) => { e.preventDefault(); showSoon(p.label); } } : {});

export default function AppShell({
  todayLabel,
  pages,
  user,
  bands,
  selectedBandId,
  railLinks,
  subLinks,
  agency,
  routeBase = "",
  homeHref = "/resum",
  access,
  children,
}: {
  todayLabel: string;
  pages: NavPage[];
  user: ShellUser;
  bands?: ShellBand[];
  selectedBandId?: string;
  railLinks?: RailLink[];   // enllaços fixos a dalt de la barra (Perfil, Suplències…)
  subLinks?: RailLink[];    // enllaços just a sota de "tots els grups" (Suplències del gestor)
  agency?: ShellAgency | null; // gestor: l'agència surt on abans hi havia "Tots els grups"
  routeBase?: string;       // "" per al gestor, "/artista" per als músics
  homeHref?: string;
  // Què pot fer qui ha entrat (vista i permisos d'agència): l'ajuda «?» i el
  // cercador només n'ensenyen el que li toca. Es calcula al servidor (layout).
  access: HelpAccess;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  // La fitxa d'un esdeveniment s'obre per sobre de la pantalla on ets: la de
  // sota no s'ha de tornar a construir (ni animar) en obrir-la o tancar-la,
  // i així conserva els filtres i el lloc on eres.
  const pageKeyRef = useRef(pathname);
  if (!pathname.startsWith(routeBase + "/concerts/") || pathname.endsWith("/dia")) pageKeyRef.current = pathname;
  const [, startTransition] = useTransition();
  const topnavRef = useRef<HTMLDivElement>(null);
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({ left: 0, width: 0, ready: false });
  // Selecció optimista: la cookie triga un refresh a arribar al servidor.
  const [localBand, setLocalBand] = useState<string | null>(null);
  const activeBand = localBand ?? (selectedBandId || "");
  const activeBandObj = (bands || []).find((b) => b.id === activeBand) || null;
  const hasRail = Array.isArray(bands);

  // "Grup" només té sentit amb un grup seleccionat i fora d'Agència (la
  // intenció d'Agència és la vista general de tota l'agència, no la d'un
  // grup concret — encara que hi hagi un grup seleccionat de fons). Fora
  // d'Agència, "Agència" només surt si no hi ha cap grup seleccionat.
  const onAgenciaRoute = pathname === routeBase + "/agencia" || pathname.startsWith(routeBase + "/agencia/");
  const shownPages = pages.filter((p) => {
    if (p.key === "grup") return !!activeBand && !onAgenciaRoute;
    if (p.key === "agencia") return onAgenciaRoute || !activeBand;
    return true;
  });

  // El menú lateral de grups es pot amagar — es recorda entre pàgines
  // (localStorage, no cookie: és només una preferència visual d'aquest
  // navegador, no cal que el servidor la conegui).
  const RAIL_KEY = "escenari_rail_open";
  const [railOpen, setRailOpen] = useState(true);
  // Mòbil: el menú de grups és un panell lateral que es tanca sol en triar.
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => { setDrawerOpen(false); }, [pathname, activeBand]);
  useEffect(() => {
    if (!drawerOpen) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawerOpen(false); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [drawerOpen]);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(RAIL_KEY);
      if (saved !== null) setRailOpen(saved !== "0");
    } catch { /* localStorage no disponible */ }
  }, []);
  function toggleRail() {
    setRailOpen((v) => {
      const next = !v;
      try { window.localStorage.setItem(RAIL_KEY, next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  }

  useEffect(() => { setLocalBand(null); }, [selectedBandId]);

  useIsomorphicLayoutEffect(() => {
    function measure() {
      const nav = topnavRef.current;
      if (!nav) return;
      const active = nav.querySelector<HTMLAnchorElement>(".topnav-item.active");
      if (!active) { setIndicator((prev) => ({ ...prev, ready: false })); return; }
      setIndicator({ left: active.offsetLeft, width: active.offsetWidth, ready: true });
    }
    measure();
    const ro = new ResizeObserver(measure);
    if (topnavRef.current) ro.observe(topnavRef.current);
    return () => ro.disconnect();
  }, [pathname]);

  function selectBand(id: string) {
    setLocalBand(id);
    setBandCookie(id);
    startTransition(() => {
      if (id) {
        // Triar un grup porta directament a la seva pàgina.
        router.push(routeBase + "/grup");
        router.refresh();
      } else {
        // "Tots els grups" no té pàgina de grup: cap a l'agenda.
        if (pathname.startsWith(routeBase + "/grup")) router.push(routeBase + "/agenda");
        router.refresh();
      }
    });
  }

  // Anar a Agència també desselecciona el grup (com "tots els grups") —
  // si no, Agenda/Concerts/Estadístiques es quedaven filtrats pel grup
  // d'abans en comptes de mostrar la vista general de tota l'agència.
  function goToAgencia() {
    setLocalBand("");
    setBandCookie("");
    startTransition(() => {
      router.push(routeBase + "/agencia");
      router.refresh();
    });
  }

  // El grup triat, a dalt: el logo i el nom, que porten a la seva pàgina. A
  // Agència no hi surt, encara que en quedi un de seleccionat de fons.
  const headBand = activeBandObj && !onAgenciaRoute && (
    <Link href={routeBase + "/grup"} className={"head-band" + (activeBandObj.name.length > 18 ? " long" : "")} title={activeBandObj.name}>
      <BandLogo src={activeBandObj.logo || bandPhotoDataUri(activeBandObj)} alt="" />
      <span>{activeBandObj.name}</span>
    </Link>
  );

  // A l'escriptori, si no hi cap tot, el nom ESCENARI deixa lloc al del grup i
  // en queda només el símbol (al mòbil ho fa el CSS: no hi cap mai). Si encara
  // no n'hi ha prou, s'estrenyen les pestanyes (fit-2 i fit-3).
  const headRef = useRef<HTMLDivElement>(null);
  useIsomorphicLayoutEffect(() => {
    const head = headRef.current;
    if (!head) return;
    const fit = () => {
      if (!head.clientWidth) return;
      const parts = [...head.children] as HTMLElement[], steps = ["fit-1", "fit-2", "fit-3"];
      const full = () => {
        const css = getComputedStyle(head);
        return parts.reduce((n, el) => n + el.offsetWidth, 0) + parseFloat(css.columnGap) * (parts.length - 1) + parseFloat(css.paddingLeft) * 2 > head.clientWidth;
      };
      head.classList.remove(...steps);
      for (const s of steps) if (full()) head.classList.add(s);
    };
    fit();
    const ro = new ResizeObserver(fit);
    [head, ...head.querySelectorAll(".head-band, .topnav")].forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [activeBandObj?.name, onAgenciaRoute]);

  // A dalt a la dreta, al mòbil i a l'escriptori: el cercador, l'ajuda «?» i el
  // menú del compte. Les finestres del cercador i de l'ajuda són una de sola
  // (més avall); aquests botons només les obren.
  const headTools = (
    <div className="head-tools">
      <SearchButton />
      <HelpButton />
      <ProfileMenu user={user} view={access.view} />
    </div>
  );

  function BandRailItem({ b }: { b: ShellBand }) {
    // A Agència res del grup queda marcat com a actiu: l'única fila
    // seleccionada és la de l'agència (per si s'hi arriba sense passar per
    // goToAgencia, p. ex. escrivint la URL directament amb una cookie vella).
    const active = activeBand === b.id && !onAgenciaRoute;
    return (
      <button
        type="button"
        className={"band-rail-item" + (active ? " active" : "")}
        title={b.name}
        onClick={() => selectBand(active ? "" : b.id)}
        style={active && b.color1 ? { ["--rail-accent" as string]: b.color1 } : undefined}
      >
        <BandLogo className="band-rail-avatar" src={b.logo || bandPhotoDataUri(b)} alt="" />
        <span className="band-rail-name">{b.name}</span>
      </button>
    );
  }

  // El contingut del menú de grups: el mateix a l'escriptori (columna fixa)
  // i al mòbil (panell lateral que es desplega amb el botó de menú).
  const railBody = (
    <>
      {railLinks && railLinks.length > 0 && (
        <>
          {railLinks.map((l) => (
            <Link key={l.href} href={l.href}
              className={"band-rail-item band-rail-link" + (pathname === l.href || pathname.startsWith(l.href + "/") ? " active" : "")}>
              {l.userPhoto && user.photoUrl
                ? <img className="band-rail-avatar band-rail-user-photo" src={user.photoUrl} alt="" />
                : <span className="band-rail-avatar band-rail-avatar-all">{l.icon}</span>}
              <span className="band-rail-name">{l.label}</span>
            </Link>
          ))}
          <div className="band-rail-sep"></div>
        </>
      )}
      <div className="band-rail-title">{agency?.name ? "Agència" : "Els teus grups"}</div>
      {/* Gestor: l'agència (nom i logotip) és qui té tots els grups a dins
          — clicar-la porta a la pàgina d'Agència (pla, grups, membres); per
          tornar a "tots els grups" cal desseleccionar el grup actiu (clicar-
          lo de nou a la llista de sota). Músic: "Tots els grups". */}
      <button
        type="button"
        className={"band-rail-item band-rail-all" + (activeBand === "" || onAgenciaRoute ? " active" : "")}
        onClick={() => { if (agency) { goToAgencia(); } else { selectBand(""); } }}
        title={agency?.name ? `${agency.name} — Agència` : "Tots els grups"}
      >
        {agency?.logo ? (
          <BandLogo className="band-rail-avatar band-rail-agency-logo" src={agency.logo} alt="" />
        ) : (
          <span className="band-rail-avatar band-rail-avatar-all">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect>
              <rect x="3" y="14" width="7" height="7" rx="1.5"></rect><rect x="14" y="14" width="7" height="7" rx="1.5"></rect>
            </svg>
          </span>
        )}
        <span className="band-rail-name">{agency?.name || "Tots els grups"}</span>
      </button>
      {(subLinks || []).map((l) => (
        <Link key={l.href} href={l.href}
          className={"band-rail-item band-rail-link" + (pathname === l.href || pathname.startsWith(l.href + "/") ? " active" : "")}>
          <span className="band-rail-avatar band-rail-avatar-all">{l.icon}</span>
          <span className="band-rail-name">{l.label}</span>
        </Link>
      ))}
      <div className="band-rail-sep"></div>
      <div className="band-rail-list">
        {(bands || []).map((b) => <BandRailItem key={b.id} b={b} />)}
      </div>
    </>
  );
  const bandRail = hasRail && railOpen && <aside className="band-rail desktop-only">{railBody}</aside>;
  const bandDrawer = hasRail && drawerOpen && (
    <div className="band-drawer-overlay mobile-only" onClick={() => setDrawerOpen(false)}>
      <aside className="band-rail band-drawer" role="dialog" aria-modal="true" aria-label="Menú de grups" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="band-drawer-close" aria-label="Tanca el menú" onClick={() => setDrawerOpen(false)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
        {railBody}
      </aside>
    </div>
  );


  return (
    <div className={"app-shell" + (hasRail ? " has-rail" : "")}>
      {bandRail}
      <div className="main-col">
        <div className="mobile-head mobile-only">
        <div className="mobile-topbar">
          {hasRail && (
            <button type="button" className="mobile-menu-btn" aria-label="Obre el menú de grups" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
          )}
          <Link href={homeHref} className="brand-lockup brand-link" title="Torna a l'inici">
            <img className="brand-mark" src="/logo-mark.png" alt="" />
            <span className="brand-name">ESCENARI</span>
          </Link>
          {headBand && <><span className="page-header-sep">/</span>{headBand}</>}
          <div className="spacer"></div>
          {headTools}
        </div>
        {/* Les pestanyes, a dalt com a l'escriptori. */}
        <nav className="mobile-topnav" aria-label="Seccions">
          {shownPages.map((p) => {
            const active = isTabActive(pathname, p.href);
            return (
              <Link key={p.key} className={"topnav-item" + (active ? " active" : "")} href={p.href} aria-current={active ? "page" : undefined} {...soonProps(p)}>
                <NavIcon page={p.key} color={active ? "oklch(0.99 0.01 330)" : "var(--text-muted)"} className="nav-icon" />
                <span>{p.label}</span>
              </Link>
            );
          })}
        </nav>
        </div>
        {bandDrawer}

        <div className="page-header desktop-only" ref={headRef}>
          <div className="page-header-brand">
            {hasRail && (
              <button
                type="button" className={"rail-toggle-btn" + (railOpen ? "" : " rail-closed")}
                onClick={toggleRail} title={railOpen ? "Amaga el menú de grups" : "Mostra el menú de grups"}
                aria-label={railOpen ? "Amaga el menú de grups" : "Mostra el menú de grups"}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points={railOpen ? "15 18 9 12 15 6" : "9 18 15 12 9 6"}></polyline>
                </svg>
              </button>
            )}
            <Link href={homeHref} className="brand-lockup brand-link" title="Torna a l'inici">
              <img className="brand-mark" src="/logo-mark.png" alt="" />
              <span className="brand-name">ESCENARI</span>
            </Link>
            {agency?.logo && (
              <>
                <span className="page-header-sep">/</span>
                <Link href={routeBase + "/agencia"} title={agency.name || "Agència"} onClick={() => { setLocalBand(""); setBandCookie(""); }}>
                  <BandLogo className="brand-mark page-header-agency" src={agency.logo} alt={agency.name} />
                </Link>
              </>
            )}
            {headBand && <><span className="page-header-sep">/</span>{headBand}</>}
          </div>
          <div className="topnav" ref={topnavRef}>
            <div
              className="topnav-indicator"
              style={{
                transform: `translateX(${indicator.left}px)`,
                width: indicator.width,
                opacity: indicator.ready ? 1 : 0,
              }}
              aria-hidden="true"
            ></div>
            {shownPages.map((p) => {
              const active = isTabActive(pathname, p.href);
              return (
                <Link
                  key={p.key}
                  className={"topnav-item" + (active ? " active" : "")}
                  href={p.href}
                  title={p.label}
                  {...soonProps(p)}
                >
                  <NavIcon page={p.key} color={active ? "oklch(0.99 0.01 330)" : "var(--text-muted)"} className="nav-icon" />
                  <span>{p.label}</span>
                </Link>
              );
            })}
          </div>
          <div className="page-header-end">
            <div className="page-date">{todayLabel}</div>
            {headTools}
          </div>
        </div>

        <main className="content">
          <div key={pageKeyRef.current} className="page-transition">{children}</div>
        </main>
        <EventPreviewLayer bands={bands} isArtist={routeBase === "/artista"} />
      </div>

      {/* Una sola finestra de cada: les obren les lupes i els «?» de les dues capçaleres. */}
      <SearchDialog access={access} />
      <HelpDialog access={access} />
      <HelpGuide />
      <SoonToast />
    </div>
  );
}
