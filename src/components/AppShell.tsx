"use client";

import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useTransition } from "react";
import type { HelpAccess } from "@/lib/help";
import { chooseBand } from "@/lib/band-cookie";
import { hrefIn, mainTabs, tabAt, tabBeside, type GroupArea, type MyGroup } from "@/lib/my-groups";
import EventPreviewLayer from "@/components/EventPreviewLayer";
import ProfileMenu, { type ProfileMenuUser } from "@/components/ProfileMenu";
import { HelpButton, HelpDialog, HelpGuide } from "@/components/Help";
import { SearchButton, SearchDialog } from "@/components/SearchDialog";
import { SoonToast } from "@/components/Soon";
import { useSwipeTabs } from "@/components/event/useSwipeTabs";
import GroupPicker, { OPEN_PICKER } from "@/components/shell/GroupPicker";
import TabBar from "@/components/shell/TabBar";

// L'esquelet de l'app, igual per a tothom: a dalt, el logo del grup triat, el
// d'Escenari i la cerca, l'ajuda i el compte; les pestanyes del grup, a sota de
// tot al mòbil i sota la capçalera a l'escriptori.
export default function AppShell({ user, groups, current, all, area, access, children }: {
  user: ProfileMenuUser;
  groups: MyGroup[];  // tots els seus, a l'agència i a fora
  current: string;    // el triat; "" = tots
  all: GroupArea;     // amb quines pantalles veu «Tots els grups»
  area: GroupArea;    // l'àrea de la pantalla que hi ha oberta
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
  if (!/^(\/artista)?\/concerts\//.test(pathname)) pageKeyRef.current = pathname;
  const [, startTransition] = useTransition();
  // Selecció optimista: la cookie triga un refresh a arribar al servidor.
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [current]);
  const group = groups.find((g) => g.id === (picked ?? current)) || null;

  // Desa a l'aparell la pantalla d'obertura i la de sense cobertura (/sw.js).
  useEffect(() => { if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => {}); }, []);

  // La cerca, l'ajuda i el compte, que són fora de les dues àrees, segueixen la que hi ha oberta.
  useEffect(() => { document.cookie = `escenari_view=${area}; path=/; max-age=31536000; samesite=lax`; }, [area]);

  function choose(id: string) {
    const to = groups.find((g) => g.id === id) || null;
    setPicked(id);
    chooseBand(id);
    startTransition(() => {
      router.push(hrefIn(to, all, tabAt(pathname, new URLSearchParams(location.search).get("tab"))));
      router.refresh();
    });
  }

  // Lliscar amb el dit de costat passa a la pestanya del costat, en l'ordre de la barra.
  const main = useRef<HTMLElement>(null), arrived = useRef<(() => void) | null>(null);
  const beside = (by: 1 | -1) => (groups.length ? tabBeside(mainTabs(group, all), location.pathname, new URLSearchParams(location.search).get("tab"), by) : undefined);
  useEffect(() => { arrived.current?.(); arrived.current = null; }, [pathname]);
  useSwipeTabs(main, (by) => !!beside(by), (by) => {
    const to = beside(by);
    if (!to) return;
    const url = new URL(to.href, location.href);
    // Dins del grup ja hi és tot carregat (com a TabBar).
    if (url.pathname === location.pathname) { window.history.pushState(null, "", to.href); window.scrollTo(0, 0); return; }
    return new Promise<void>((done) => { arrived.current = done; window.setTimeout(done, 5000); router.push(to.href); });
  }, "all");

  return (
    <div className="app-shell">
      <div className="main-col">
        <header className="app-head">
          <div className="app-head-row">
            <span className="app-head-logo"><img src="/logo-mark.png" alt="" draggable={false} /><b>ESCENARI</b></span>
            <div className="app-head-side">
              <GroupPicker groups={groups} group={group} all={all} onChoose={choose} />
            </div>
            {groups.length > 0 && <Suspense><TabBar group={group} all={all} /></Suspense>}
            <div className="head-tools">
              <SearchButton />
              <HelpButton />
              <ProfileMenu user={user} agency={all === "manager"} onSwitchGroup={groups.length > 1 ? () => window.dispatchEvent(new Event(OPEN_PICKER)) : undefined} />
            </div>
          </div>
        </header>

        <main className="content" ref={main}>
          <div key={pageKeyRef.current} className="page-transition">{children}</div>
        </main>
        <EventPreviewLayer bands={groups} isArtist={area === "artist"} />
      </div>

      <SearchDialog access={access} />
      <HelpDialog access={access} />
      <HelpGuide />
      <SoonToast />
    </div>
  );
}
