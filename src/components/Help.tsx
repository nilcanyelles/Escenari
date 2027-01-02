"use client";

import { OPEN_PICKER } from "@/components/shell/GroupPicker";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { DOUBLE_TAP } from "@/components/event/useDoubleTapEdit";
import Icon from "@/components/Icon";
import { HELP_SECTIONS, OPEN_PROFILE_MENU, searchTasks, taskVisible, type HelpAccess, type HelpSection, type HelpTask } from "@/lib/help";
import { goTo } from "@/lib/use-url-param";
import { GUIDE_KEY, placeIn, sameScreen, toAgency } from "@/lib/paths";
import { goGroup } from "@/lib/band-cookie";

// L'ajuda d'Escenari: el botó «?» de la capçalera (cercar una tasca i llegir-ne
// els passos) i la guia que l'ensenya a la pantalla, pas a pas, rodejant el que
// cal prémer o omplir. El catàleg de tasques només es descarrega en obrir
// l'ajuda o en començar una guia: no pesa a cap altra pantalla. Res d'això
// crida el servidor. Portat de l'ajuda d'ACTO (docs/ayuda-guiada.md, LLM Manager).

const KEY = GUIDE_KEY;
const EVENT = "escenari:guia";
// La capçalera del mòbil i la de l'escriptori porten cadascuna el seu botó «?»,
// però hi ha una sola finestra d'ajuda (HelpDialog): els botons l'obren amb aquest avís.
const OPEN = "escenari:ajuda";

let catalogue: Promise<HelpTask[]> | null = null;
/** Les tasques, descarregades un sol cop. */
export function loadTasks(): Promise<HelpTask[]> {
  catalogue ??= import("@/lib/help-tasks").then((m) => m.TASKS);
  return catalogue;
}

const SECTION_ORDER = Object.keys(HELP_SECTIONS) as HelpSection[];

/** Comença la guia d'una tasca: l'apunta (sobreviu en canviar de pantalla) i porta on comença. */
export function startGuide(t: HelpTask, router: ReturnType<typeof useRouter>, guided = true): void {
  if (guided) sessionStorage.setItem(KEY, JSON.stringify({ id: t.id, step: 0 }));
  // Les tasques del compte comencen al menú de l'avatar, que és a dalt de totes
  // les pantalles: si ja s'hi veu, no cal canviar de pantalla, i «Només
  // porta-m'hi» obre el menú.
  const menu = t.steps[0]?.help === "perfil-menu" && [...document.querySelectorAll('[data-help="perfil-menu"]')].some((el) => el.getClientRects().length > 0);
  // Amb un paràmetre (?tab=…, una pestanya de la pantalla), cal anar-hi encara que ja siguis a la
  // pantalla; goTo ho diu a la pantalla si ja és a l'adreça exacta.
  if (!menu) {
    if (t.route.includes("?") || toAgency(t.route)) goTo(router, t.route);
    // Les d'Esdeveniments comencen a la Llista, encara que es miri el Calendari.
    else if (location.pathname !== t.route || new URLSearchParams(location.search).has("vista")) router.push(t.route);
  }
  if (menu && !guided) window.dispatchEvent(new Event(OPEN_PROFILE_MENU));
  window.dispatchEvent(new Event(EVENT));
}

const inField = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

// ---------------------------------------------------------------- el botó «?»

export function HelpButton() {
  return (
    <button type="button" className="head-icon-btn" onClick={() => window.dispatchEvent(new Event(OPEN))} title="Ajuda: com es fa (F1)" aria-keyshortcuts="F1" data-help="ajuda-boto">
      <Icon name="help" size={18} />
      <span className="sr-only">Ajuda: com es fa</span>
    </button>
  );
}

/** La finestra de l'ajuda, una sola per pantalla: l'obren els botons «?», F1 i «?» fora d'un camp. */
export function HelpDialog({ access }: { access: HelpAccess }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [tasks, setTasks] = useState<HelpTask[] | null>(null);
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<HelpTask | null>(null);
  const [sel, setSel] = useState(0);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      field.current?.focus();
      void loadTasks().then(setTasks);
    }
    if (!open && d.open) d.close();
  }, [open]);

  // F1, o «?» fora d'un camp.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "F1" || (e.key === "?" && !inField(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    const show = () => setOpen(true);
    document.addEventListener("keydown", key);
    window.addEventListener(OPEN, show);
    return () => {
      document.removeEventListener("keydown", key);
      window.removeEventListener(OPEN, show);
    };
  }, []);

  const visible = useMemo(() => (tasks ?? []).filter((t) => taskVisible(t, access)), [tasks, access]);
  const q = text.trim();
  const found = useMemo(() => (q ? searchTasks(visible, q).slice(0, 12) : visible), [visible, q]);
  // Si el que millor casa amb el que s'escriu és d'un altre rol, es diu (no només es callen les del seu).
  const other = useMemo(() => {
    const best = q && tasks ? searchTasks(tasks, q)[0] : undefined;
    // Algunes tasques són a les dues vistes amb el mateix títol (editar el perfil,
    // crear un grup…): si la d'aquesta vista hi és, no cal dir que ho fa un altre rol.
    return best && !taskVisible(best, access) && !visible.some((v) => v.title === best.title) ? best : null;
  }, [tasks, q, access, visible]);
  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const close = () => {
    setOpen(false);
    setText("");
    setChosen(null);
  };
  const go = (t: HelpTask, guided: boolean) => {
    close();
    startGuide(t, router, guided);
  };

  // Sense text, agrupades per secció; amb text, per com hi casen.
  const groups = useMemo(() => {
    if (q) return [{ section: null as HelpSection | null, tasks: found }];
    const by = new Map<HelpSection, HelpTask[]>();
    for (const t of found) by.set(t.section, [...(by.get(t.section) ?? []), t]);
    return SECTION_ORDER.filter((s) => by.has(s)).map((s) => ({ section: s as HelpSection | null, tasks: by.get(s)! }));
  }, [q, found]);
  const order = groups.flatMap((g) => g.tasks);

  return (
    <>
      <dialog ref={dialog} className="cmdk" onClose={close} onClick={(e) => { if (e.target === dialog.current) close(); }} aria-label="Ajuda">
        {open && !chosen && (
          <div className="cmdk-body">
            <div className="cmdk-head">
              <span className="cmdk-head-icon">{tasks ? <Icon name="search" /> : <Icon name="loader" className="cmdk-spin" />}</span>
              <input
                ref={field}
                className="cmdk-input"
                type="text"
                role="combobox"
                aria-expanded="true"
                aria-controls="ajuda-llista"
                aria-autocomplete="list"
                aria-activedescendant={order[sel] ? `ajuda-${order[sel].id}` : undefined}
                aria-label="Què vols fer?"
                placeholder="Què vols fer? «crear un bolo», «convidar un músic»…"
                autoComplete="off"
                spellCheck={false}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(order.length - 1, s + 1)); }
                  else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
                  else if (e.key === "Enter" && order[sel]) { e.preventDefault(); setChosen(order[sel]); }
                }}
              />
              <button type="button" className="cmdk-close" onClick={close} aria-label="Tanca l'ajuda"><Icon name="x" /></button>
            </div>
            <div ref={list} id="ajuda-llista" role="listbox" aria-label="Tasques" className="cmdk-list">
              {other && (
                <p className="cmdk-note">
                  «{other.title}» ho fa un altre rol: el teu usuari no pot. Demana-ho a qui ho porta, o a qui gestiona l&apos;agència si creus que n&apos;hauries de poder.
                </p>
              )}
              {groups.map((g) => (
                <div key={g.section ?? "totes"}>
                  {g.section && <div className="cmdk-group">{HELP_SECTIONS[g.section]}</div>}
                  {g.tasks.map((t) => {
                    const i = order.indexOf(t);
                    return (
                      <div key={t.id} id={`ajuda-${t.id}`} role="option" aria-selected={i === sel}
                        onMouseMove={() => i !== sel && setSel(i)} onClick={() => setChosen(t)}
                        className={"cmdk-opt" + (i === sel ? " sel" : "")}>
                        <span className="cmdk-opt-text">
                          <span className="cmdk-title">{t.title}</span>
                          <span className="cmdk-detail">{t.summary}</span>
                        </span>
                        {i === sel && <span className="cmdk-enter" aria-hidden="true"><Icon name="enter" /></span>}
                      </div>
                    );
                  })}
                </div>
              ))}
              {tasks && q && found.length === 0 && !other && (
                <p className="cmdk-msg">
                  No trobo cap tasca amb «{q}». Prova amb altres paraules («bolo», «grup», «factura»…) o pregunta-ho a la teva IA connectada: té aquesta mateixa ajuda.
                </p>
              )}
            </div>
            <p className="cmdk-foot">Només surten les tasques que pot fer el teu usuari. Tria&apos;n una per veure&apos;n els passos; «Ensenya-m&apos;ho» t&apos;hi porta i te&apos;ls assenyala.</p>
          </div>
        )}
        {open && chosen && (
          <div className="cmdk-body">
            <div className="cmdk-head cmdk-head-task">
              <button type="button" className="cmdk-close" onClick={() => setChosen(null)} aria-label="Torna a la llista"><Icon name="back" /></button>
              <h2 className="cmdk-task-title">{chosen.title}</h2>
              <button type="button" className="cmdk-close" onClick={close} aria-label="Tanca l'ajuda"><Icon name="x" /></button>
            </div>
            <div className="cmdk-task">
              <p className="cmdk-task-summary">{chosen.summary}</p>
              {chosen.steps.length > 0 && (
                <ol className="cmdk-steps">
                  {chosen.steps.map((p, i) => (
                    <li key={i}><span className="cmdk-step-n">{i + 1}</span><span>{p.text}</span></li>
                  ))}
                </ol>
              )}
            </div>
            <div className="cmdk-actions">
              <button type="button" className="btn-outline" onClick={() => go(chosen, false)}>Només porta-m&apos;hi</button>
              {chosen.steps.some((p) => p.help) && (
                <button type="button" className="btn-primary" onClick={() => go(chosen, true)} autoFocus>
                  <Icon name="pin" /> Ensenya-m&apos;ho pas a pas
                </button>
              )}
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}

// ---------------------------------------------------------------- la guia

type GuideState = { task: HelpTask; step: number };

/** El primer element visible amb aquest `data-help`. */
function findElement(key: string | undefined): HTMLElement | null {
  if (!key) return null;
  for (const el of document.querySelectorAll<HTMLElement>(`[data-help="${CSS.escape(key)}"]`)) if (el.getClientRects().length) return el;
  return null;
}

/**
 * La guia d'una tasca, oberta a qualsevol pantalla: un requadre amb el pas i
 * un marc al voltant del que cal prémer o omplir. En prémer el que s'assenyala
 * passa al pas següent; si el pas ja no és a la pantalla i el següent sí (s'ha
 * obert una altra pàgina o una finestra), també. Segueix en canviar de
 * pantalla (sessionStorage) i comença sola amb `?ajuda=<tasca>` a l'adreça
 * (l'enllaç que dona la IA).
 */
export function HelpGuide() {
  const path = usePathname();
  const router = useRouter();
  const [state, setState] = useState<GuideState | null>(null);
  const [frame, setFrame] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const [lost, setLost] = useState(false);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const stateRef = useRef<GuideState | null>(null);
  stateRef.current = state;

  const save = useCallback((e: GuideState | null) => {
    if (e) sessionStorage.setItem(KEY, JSON.stringify({ id: e.task.id, step: e.step }));
    else sessionStorage.removeItem(KEY);
    setState(e);
    setLost(false);
  }, []);

  // En obrir una pantalla (o quan ho demana el botó «?»): hi ha una guia en marxa o demanada a l'adreça?
  const read = useCallback(() => {
    const url = new URL(location.href);
    const asked = url.searchParams.get("ajuda");
    if (asked) {
      sessionStorage.setItem(KEY, JSON.stringify({ id: asked, step: 0 }));
      url.searchParams.delete("ajuda");
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    }
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return setState(null);
    let g: { id?: unknown; step?: unknown };
    try { g = JSON.parse(raw); } catch { return save(null); }
    void loadTasks().then((tasks) => {
      const task = tasks.find((t) => t.id === g.id);
      if (!task || !task.steps.length) return save(null);
      const step = Math.min(Math.max(0, Number(g.step) || 0), task.steps.length - 1);
      setState((e) => (e && e.task.id === task.id && e.step === step ? e : { task, step }));
    });
  }, [save]);

  useEffect(() => {
    setHost(document.body);
    read();
    window.addEventListener(EVENT, read);
    return () => window.removeEventListener(EVENT, read);
  }, [read]);
  useEffect(() => read(), [path, read]);

  // Cada quart de segon: on és el que s'assenyala, si s'ha passat al pas següent i on pintar
  // (dins la finestra oberta, si n'hi ha, per quedar-hi per sobre i que es pugui prémer).
  useEffect(() => {
    if (!state) { setFrame(null); return; }
    let seen = false;
    let since = Date.now();
    let before: HTMLElement | null = null;
    const look = () => {
      const e = stateRef.current;
      if (!e) return;
      const dialogs = document.querySelectorAll<HTMLDialogElement>("dialog[open]");
      const inside = dialogs.length ? dialogs[dialogs.length - 1] : document.body;
      setHost((c) => (c === inside ? c : inside));
      const steps = e.task.steps;
      const el = findElement(steps[e.step].help);
      // Un pas que ja no hi és (o és la pestanya on ja ets) cedeix al següent si es veu.
      const done = !el || el.getAttribute("aria-current") === "page" || el.classList.contains("active");
      if (steps[e.step].help && done && e.step + 1 < steps.length && findElement(steps[e.step + 1].help)) {
        save({ task: e.task, step: e.step + 1 });
        return;
      }
      if (el && !seen) {
        seen = true;
        const r = el.getBoundingClientRect();
        if (r.top < 70 || r.bottom > innerHeight - 180) el.scrollIntoView({ block: "center", behavior: "smooth" });
      }
      if (el !== before) { before = el; since = Date.now(); }
      setLost(!!steps[e.step].help && !el && Date.now() - since > 1500);
      if (!el) return setFrame(null);
      const r = el.getBoundingClientRect();
      const m = { top: Math.round(r.top - 4), left: Math.round(r.left - 4), width: Math.round(r.width + 8), height: Math.round(r.height + 8) };
      setFrame((x) => (x && x.top === m.top && x.left === m.left && x.width === m.width && x.height === m.height ? x : m));
    };
    look();
    const t = setInterval(look, 250);
    addEventListener("scroll", look, true);
    addEventListener("resize", look);
    return () => {
      clearInterval(t);
      removeEventListener("scroll", look, true);
      removeEventListener("resize", look);
    };
  }, [state, save]);

  // Prémer el que s'assenyala (un botó, un enllaç, una fila) o triar en un desplegable porta al pas següent.
  useEffect(() => {
    if (!state) return;
    const advance = (ev: Event) => {
      const e = stateRef.current;
      if (!e) return;
      const el = findElement(e.task.steps[e.step].help);
      const target = ev.target instanceof Element ? ev.target : null;
      if (!el || !target || !el.contains(target)) return;
      const pressable =
        ev.type === "change"
          ? target.matches("select, input[type=checkbox], input[type=radio], input[type=file]")
          : !!target.closest("a, button, [role=option], [role=button], [role=tab], tr, summary, label");
      if (!pressable) return;
      if (e.step + 1 < e.task.steps.length) setTimeout(() => save({ task: e.task, step: e.step + 1 }), 0);
      else setTimeout(() => save(null), 0);
    };
    // El mateix, si el que cal és tocar dos cops un bloc.
    const twice = (ev: Event) => {
      const e = stateRef.current, el = e && findElement(e.task.steps[e.step].help), on = ev.target instanceof Element ? ev.target : null;
      if (!e || !el || !on || !(on.contains(el) || el.contains(on))) return;
      setTimeout(() => save(e.step + 1 < e.task.steps.length ? { task: e.task, step: e.step + 1 } : null), 0);
    };
    document.addEventListener("click", advance, true);
    document.addEventListener(DOUBLE_TAP, twice, true);
    document.addEventListener("change", advance, true);
    return () => {
      document.removeEventListener("click", advance, true);
      document.removeEventListener(DOUBLE_TAP, twice, true);
      document.removeEventListener("change", advance, true);
    };
  }, [state, save]);

  if (!state || !host) return null;
  const { task, step } = state;
  const p = task.steps[step];
  const last = step === task.steps.length - 1;
  const agency = toAgency(p.route ?? task.route), target = p.route ?? task.route.split("?")[0], all = document.querySelector<HTMLElement>(".gpick[data-all]");
  // El que marca la capçalera (la cerca, el «?», el menú del compte) és a totes
  // les pantalles que la tenen: no és «una altra pantalla» si la capçalera es veu.
  // Si el que falta és una opció del menú del compte, és que el menú és tancat.
  const headerMark = !!p.help && (p.help.startsWith("perfil-menu") || p.help === "cerca-obrir" || p.help === "ajuda-boto");
  const headerHere = lost && headerMark && [...document.querySelectorAll('[data-help="perfil-menu"]')].some((el) => el.getClientRects().length > 0);
  // Amb «Tots els grups» triat, el que és d'un grup no hi és: primer s'ha de triar a dalt, i la guia segueix sola. El
  // que és de l'agència, en canvi, només hi és amb «Tots els grups».
  const pickGroup = lost && !headerMark && !agency && !!placeIn(target) && !!all?.querySelector("button.gpick-logo");
  const elsewhere = lost && !pickGroup && (headerMark ? !headerHere : (!!agency && !all) || !sameScreen(path, target, all?.dataset.all !== "agencia"));
  const menuClosed = lost && headerHere && !!p.help?.startsWith("perfil-menu-");

  return createPortal(
    <div className="no-print">
      {frame && <div aria-hidden="true" className="guide-frame" style={{ top: frame.top, left: frame.left, width: frame.width, height: frame.height }} />}
      <div role="dialog" aria-label={`Guia: ${task.title}`} className="guide-panel">
        <div className="guide-panel-head">
          <div className="guide-panel-titles">
            <p className="guide-panel-step">Guia · pas {step + 1} de {task.steps.length}</p>
            <p className="guide-panel-task">{task.title}</p>
          </div>
          <button type="button" className="cmdk-close" onClick={() => save(null)} aria-label="Tanca la guia"><Icon name="x" /></button>
        </div>
        <p className="guide-panel-text" aria-live="polite">{p.text}</p>
        {lost && (
          <p className="guide-panel-lost">
            {pickGroup ? "Primer tria el grup: toca'n el logo, a dalt de tot. La guia seguirà sola."
              : elsewhere ? "Això és en una altra pantalla." : menuClosed ? "El menú del teu compte s'ha tancat." : "No ho veig a la pantalla: potser és en una altra pestanya, més avall, o el teu usuari no ho té."}
          </p>
        )}
        <div className="guide-panel-actions">
          {elsewhere && <button type="button" className="btn-outline" onClick={() => (agency ? goGroup("", agency) : router.push(target))}>Vés-hi</button>}
          {pickGroup && <button type="button" className="btn-outline" onClick={() => window.dispatchEvent(new Event(OPEN_PICKER))}>Tria el grup</button>}
          {menuClosed && <button type="button" className="btn-outline" onClick={() => window.dispatchEvent(new Event(OPEN_PROFILE_MENU))}>Obre el menú</button>}
          <span style={{ marginLeft: "auto" }} />
          {step > 0 && (
            <button type="button" className="btn-outline" onClick={() => save({ task, step: step - 1 })}><Icon name="prev" /> Anterior</button>
          )}
          <button type="button" className="btn-primary" onClick={() => save(last ? null : { task, step: step + 1 })}>
            {last ? "Fet" : "Següent"} {!last && <Icon name="next" />}
          </button>
        </div>
      </div>
    </div>,
    host,
  );
}
