"use client";

import { canLeave } from "@/lib/leave-guard";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useTransition } from "react";
import type { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import type { HelpAccess } from "@/lib/help";
import { GO_GROUP, chooseBand } from "@/lib/band-cookie";
import { hrefIn, mainTabs, tabAt, type GroupArea, type MainTab, type MyGroup, type Where } from "@/lib/my-groups";
import EventPreviewLayer from "@/components/EventPreviewLayer";
import { MeName } from "@/components/MeName";
import ProfileMenu, { type ProfileMenuUser } from "@/components/ProfileMenu";
import { HelpButton, HelpDialog, HelpGuide } from "@/components/Help";
import { SearchButton, SearchDialog } from "@/components/SearchDialog";
import { SoonToast } from "@/components/Soon";
import { OwnLayer } from "@/components/PersonLayer";
import { refreshed } from "@/components/GroupCover";
import GroupSplash from "@/components/shell/GroupSplash";
import GroupPicker, { OPEN_PICKER, type Agency } from "@/components/shell/GroupPicker";
import TabBar from "@/components/shell/TabBar";
import { TabSlides, slides as shared } from "@/components/shell/slides";
import { usePullRefresh } from "@/components/shell/usePullRefresh";
import { eventIn, isIn, paths, sameScreen } from "@/lib/paths";
import { titleOf, windowTitle } from "@/lib/titles";

// Les pantalles del compte que són de qui toca, encara que el grup obert sigui d'un que porta.
const OF_MUSICIAN = [paths.library, paths.practice, paths.availability, paths.subJobs, paths.newGroup, paths.newAgency];

// L'esquelet de l'app, igual per a tothom: a dalt, el logo del grup triat, el
// d'Escenari i la cerca, l'ajuda i el compte; les pestanyes del grup, a sota de
// tot al mòbil i sota la capçalera a l'escriptori.
export default function AppShell({ user, newGroup, groups, current, agency, area: ofGroup, access: ofAccess, children }: {
  user: ProfileMenuUser;
  newGroup: string;   // com es diu al menú la pantalla de crear un grup; "" = no li surt
  groups: MyGroup[];  // tots els seus, a l'agència i a fora
  current: string;    // el triat; "" = tots
  agency: Agency | null; // la seva agència: és el que hi ha a «Tots els grups»
  area: GroupArea;    // amb quines pantalles s'entra al grup triat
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
  const musician = OF_MUSICIAN.some((at) => isIn(pathname, at)), area: GroupArea = musician ? "artist" : ofGroup;
  // Selecció optimista: la cookie triga un refresh a arribar al servidor.
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [current]);
  const group = groups.find((g) => g.id === (picked ?? current)) || null, placed = (g: MyGroup | null): Where => g || (agency ? "agencia" : null), where = placed(group);
  // Ni en passar d'una pestanya del grup a una altra, que són la mateixa pantalla.
  const pageKeyRef = useRef(pathname);
  if (!eventIn(pathname) && !sameScreen(pageKeyRef.current, pathname, !!group)) pageKeyRef.current = pathname;
  const access: HelpAccess = musician ? { view: "artist", owner: false, createGroups: false } : ofAccess;
  // El títol de la finestra, en canviar de pestanya sense demanar res al servidor. El d'un esdeveniment ve amb ell.
  useEffect(() => { if (!eventIn(pathname)) document.title = windowTitle(titleOf(pathname, where === "agencia")); }, [pathname, where]);
  const [changing, startTransition] = useTransition(), [opening, setOpening] = useState<{ name: string } | null>(null);

  // Desa a l'aparell la pantalla d'obertura i la de sense cobertura (/sw.js).
  useEffect(() => { if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => {}); }, []);

  // La cerca mira el que toca a la pantalla que hi ha oberta.
  useEffect(() => { document.cookie = `escenari_view=${area}; path=/; max-age=31536000; samesite=lax`; }, [area]);

  function choose(id: string, href?: string) {
    if (!canLeave(() => choose(id, href))) return; // hi ha canvis sense desar: ho pregunta la pantalla
    shared.now?.cancel();
    const to = groups.find((g) => g.id === id) || null;
    if (id !== (picked ?? current)) setOpening({ name: to?.name || agency?.name || "tots els grups" });
    setPicked(id);
    chooseBand(id);
    startTransition(() => {
      router.push(href || hrefIn(placed(to), tabAt(pathname)));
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
  const env = useRef({ where, router });
  env.current = { where, router };
  const same = useRef((a: string, b: string) => sameScreen(a, b, !!env.current.where && env.current.where !== "agencia")).current;
  const [slides, setSlides] = useState<TabSlides | null>(null), hasTabs = groups.length > 0 || !!agency;
  useEffect(() => {
    if (!hasTabs) return;
    const s = new TabSlides(main.current!.parentElement!, main.current!, {
      tabs: () => mainTabs(env.current.where).filter((t) => !t.soon), same,
      here: () => place.current.here, within: () => place.current.within,
      push: (href) => env.current.router.push(href),
    });
    shared.now = s;
    setSlides(s);
    return () => { shared.now = null; s.destroy(); };
  }, [hasTabs, same]);
  useEffect(() => { slides?.forget(); }, [slides, group?.id]);

  // La pestanya del costat, si és una altra ruta (Esdeveniments des del grup, o al revés), es demana
  // quan ja no hi ha res per fer, un sol cop, i no amb l'estalvi de dades ni mala cobertura: en
  // anar-hi ja hi és. Si llavors ja fa estona que es va demanar, s'actualitza per darrere.
  const asked = useRef(new Map<string, number>());
  useEffect(() => {
    const tabs = mainTabs(env.current.where).filter((t) => !t.soon), i = tabs.findIndex((t) => t.key === place.current.here);
    const was = [...asked.current].find(([p]) => same(p, pathname)), age = was ? Date.now() - was[1] : 0;
    if (age > 60000 && age < 300000) env.current.router.refresh();
    if (was) asked.current.delete(was[0]);
    if (i < 0 || !slides) return;
    const net = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (net?.saveData || /2g|3g/.test(net?.effectiveType || "")) return;
    const t = window.setTimeout(() => [tabs[i - 1], tabs[i + 1]].forEach((x) => {
      const path = x && new URL(x.href, location.href).pathname;
      if (!x || same(path!, location.pathname) || [...asked.current].some(([p, t]) => same(p, path!) && Date.now() - t < 300000)) return;
      asked.current.set(path!, Date.now());
      env.current.router.prefetch(x.href, { kind: "full" as PrefetchKind });
    }), 1500);
    return () => window.clearTimeout(t);
  }, [pathname, slides, same, group?.id]);

  // Lliscar quan ja s'és a dalt de tot: torna a demanar la informació i deixa la pàgina com acabada d'obrir.
  const [round, setRound] = useState(0), [refreshing, startRefresh] = useTransition();
  const pull = usePullRefresh(main, {
    can: () => !!place.current.here && !shared.now?.busy, busy: refreshing,
    refresh: () => startRefresh(() => router.refresh()),
    done: () => { if (place.current.here) shared.now?.forget(place.current.here); refreshed.at = performance.now(); setRound((n) => n + 1); window.scrollTo(0, 0); },
  });

  return (
    <MeName.Provider value={user.name}>
    <div className="app-shell">
      {opening && <GroupSplash name={opening.name} busy={changing} onEnd={() => setOpening(null)} />}
      <div className="main-col">
        <header className="app-head">
          <div className="app-head-row">
            <span className="app-head-logo"><img src="/logo-mark.png" alt="" draggable={false} /><b>ESCENARI</b></span>
            <div className="app-head-side">
              <GroupPicker groups={groups} group={group} agency={agency} onChoose={choose} />
            </div>
            {hasTabs && <Suspense><TabBar where={where} slides={slides} onPlace={(here, within) => { place.current = { here, within }; }} /></Suspense>}
            <div className="head-tools">
              <SearchButton />
              <HelpButton />
              <ProfileMenu user={user} agency={!!agency} newGroup={newGroup} onSwitchGroup={groups.length > (agency ? 0 : 1) ? () => window.dispatchEvent(new Event(OPEN_PICKER)) : undefined} />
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
      <SearchDialog access={access} newGroup={!!newGroup} />
      <HelpDialog access={access} />
      <HelpGuide />
      <SoonToast />
    </div>
    </MeName.Provider>
  );
}
