"use client";

import { canLeave } from "@/lib/leave-guard";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useTransition } from "react";
import type { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import type { HelpAccess } from "@/lib/help";
import { GO_GROUP, chooseBand } from "@/lib/band-cookie";
import { hrefIn, mainTabs, tabAt, type GroupArea, type MainTab, type MyGroup } from "@/lib/my-groups";
import EventPreviewLayer from "@/components/EventPreviewLayer";
import ProfileMenu, { type ProfileMenuUser } from "@/components/ProfileMenu";
import { HelpButton, HelpDialog, HelpGuide } from "@/components/Help";
import { SearchButton, SearchDialog } from "@/components/SearchDialog";
import { SoonToast } from "@/components/Soon";
import { OwnLayer } from "@/components/PersonLayer";
import { refreshed } from "@/components/GroupCover";
import GroupSplash from "@/components/shell/GroupSplash";
import GroupPicker, { OPEN_PICKER } from "@/components/shell/GroupPicker";
import TabBar from "@/components/shell/TabBar";
import { TabSlides, slides as shared } from "@/components/shell/slides";
import { usePullRefresh } from "@/components/shell/usePullRefresh";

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
  const [changing, startTransition] = useTransition(), [opening, setOpening] = useState<{ name: string } | null>(null);
  // Selecció optimista: la cookie triga un refresh a arribar al servidor.
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [current]);
  const group = groups.find((g) => g.id === (picked ?? current)) || null;

  // Desa a l'aparell la pantalla d'obertura i la de sense cobertura (/sw.js).
  useEffect(() => { if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => {}); }, []);

  // La cerca, l'ajuda i el compte, que són fora de les dues àrees, segueixen la que hi ha oberta.
  useEffect(() => { document.cookie = `escenari_view=${area}; path=/; max-age=31536000; samesite=lax`; }, [area]);

  function choose(id: string, href?: string) {
    if (!canLeave(() => choose(id, href))) return; // hi ha canvis sense desar: ho pregunta la pantalla
    shared.now?.cancel();
    const to = groups.find((g) => g.id === id) || null;
    if (id !== (picked ?? current)) setOpening({ name: to?.name || "tots els grups" });
    setPicked(id);
    chooseBand(id);
    startTransition(() => {
      router.push(href || hrefIn(to, all, tabAt(pathname, new URLSearchParams(location.search).get("tab"))));
      router.refresh();
    });
  }
  const go = useRef(choose);
  useEffect(() => { go.current = choose; });
  useEffect(() => {
    const on = (e: Event) => { const { id, href } = (e as CustomEvent).detail; go.current(id, href); };
    window.addEventListener(GO_GROUP, on);
    return () => window.removeEventListener(GO_GROUP, on);
  }, []);

  // Passar d'una pestanya a l'altra lliscant, amb el trackpad o tocant el menú: shell/slides.ts.
  const main = useRef<HTMLElement>(null), place = useRef<{ here: MainTab | null; within: MainTab | null }>({ here: null, within: null });
  const env = useRef({ group, all, router });
  env.current = { group, all, router };
  const [slides, setSlides] = useState<TabSlides | null>(null), hasTabs = groups.length > 0;
  useEffect(() => {
    if (!hasTabs) return;
    const s = new TabSlides(main.current!.parentElement!, main.current!, {
      tabs: () => mainTabs(env.current.group, env.current.all).filter((t) => !t.soon),
      here: () => place.current.here, within: () => place.current.within,
      push: (href) => env.current.router.push(href),
    });
    shared.now = s;
    setSlides(s);
    return () => { shared.now = null; s.destroy(); };
  }, [hasTabs]);
  useEffect(() => { slides?.forget(); }, [slides, group?.id]);

  // La pestanya del costat, si és una altra ruta (Esdeveniments des del grup, o al revés), es demana
  // quan ja no hi ha res per fer, un sol cop, i no amb l'estalvi de dades ni mala cobertura: en
  // anar-hi ja hi és. Si llavors ja fa estona que es va demanar, s'actualitza per darrere.
  const asked = useRef(new Map<string, number>());
  useEffect(() => {
    const tabs = mainTabs(env.current.group, env.current.all).filter((t) => !t.soon), i = tabs.findIndex((t) => t.key === place.current.here);
    const old = asked.current.get(pathname), age = old ? Date.now() - old : 0;
    if (age > 60000 && age < 300000) env.current.router.refresh();
    asked.current.delete(pathname);
    if (i < 0 || !slides) return;
    const net = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (net?.saveData || /2g|3g/.test(net?.effectiveType || "")) return;
    const t = window.setTimeout(() => [tabs[i - 1], tabs[i + 1]].forEach((x) => {
      const path = x && new URL(x.href, location.href).pathname;
      if (!x || path === location.pathname || Date.now() - (asked.current.get(path!) || 0) < 300000) return;
      asked.current.set(path!, Date.now());
      env.current.router.prefetch(x.href, { kind: "full" as PrefetchKind });
    }), 1500);
    return () => window.clearTimeout(t);
  }, [pathname, slides, group?.id]);

  // Lliscar quan ja s'és a dalt de tot: torna a demanar la informació i deixa la pàgina com acabada d'obrir.
  const [round, setRound] = useState(0), [refreshing, startRefresh] = useTransition();
  const pull = usePullRefresh(main, {
    can: () => !!place.current.here && !shared.now?.busy, busy: refreshing,
    refresh: () => startRefresh(() => router.refresh()),
    done: () => { if (place.current.here) shared.now?.forget(place.current.here); refreshed.at = performance.now(); setRound((n) => n + 1); window.scrollTo(0, 0); },
  });

  return (
    <div className="app-shell">
      {opening && <GroupSplash name={opening.name} busy={changing} onEnd={() => setOpening(null)} />}
      <div className="main-col">
        <header className="app-head">
          <div className="app-head-row">
            <span className="app-head-logo"><img src="/logo-mark.png" alt="" draggable={false} /><b>ESCENARI</b></span>
            <div className="app-head-side">
              <GroupPicker groups={groups} group={group} all={all} onChoose={choose} />
            </div>
            {groups.length > 0 && <Suspense><TabBar group={group} all={all} slides={slides} onPlace={(here, within) => { place.current = { here, within }; }} /></Suspense>}
            <div className="head-tools">
              <SearchButton />
              <HelpButton />
              <ProfileMenu user={user} agency={all === "manager"} onSwitchGroup={groups.length > 1 ? () => window.dispatchEvent(new Event(OPEN_PICKER)) : undefined} />
            </div>
          </div>
        </header>

        {pull}
        <main className="content" ref={main}>
          <div key={pageKeyRef.current + " " + round} className="page-transition">{children}</div>
        </main>
        <EventPreviewLayer bands={groups} isArtist={area === "artist"} />
      </div>

      <Suspense><OwnLayer name={user.name} photoUrl={user.photoUrl} /></Suspense>
      <SearchDialog access={access} />
      <HelpDialog access={access} />
      <HelpGuide />
      <SoonToast />
    </div>
  );
}
