"use client";

import { useEffect, useState, type CSSProperties, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import NumberField from "@/components/NumberField";
import Sheet from "@/components/Sheet";
import { Box, KeyEdit } from "@/components/event/EventInfo";
import { holdable, type EventCtx } from "@/components/event/EventScreen";
import { acceptClaimAction, addExpenseAction, rejectClaimAction, removeExpenseAction, sendClaimAction, withdrawClaimAction } from "@/app/(app)/concerts/expense-actions";
import { calledPeople } from "@/lib/callup";
import { outOfCallup, type EventExpense, type ExpenseClaim } from "@/lib/event-screen";
import { AGENCY_COLOR, EXPENSES_COLOR, feeParts, feePercent, LEFT_COLOR, payoutColor } from "@/lib/fee-chart";
import { EXPENSE_PAYER_HINTS, EXPENSE_PAYER_LABELS, type ExpensePayer } from "@/lib/finance";
import { CURRENCIES, formatCurrency } from "@/lib/format";
import { currencyOf } from "@/lib/route-sheet";
import { numberOf, numberText } from "@/lib/number-text";
import { AGENCY_PAYOUT_NAME, withExpense, type PayoutSummary } from "@/lib/payouts";
import { normalize } from "@/lib/text";

// Balanç: què queda per repartir, en què se'n va el caixet i qui cobra què. Des
// d'aquí només s'hi apunten despeses; el caixet, la comissió i els imports de
// cadascú es canvien al formulari, mantenint premut cada apartat (només admins). Sense «Dades econòmiques», només la part
// pròpia i «He pagat jo».

type Eur = (n: number) => string; // en la moneda del bolo
const same = (a: string, b: string) => normalize(a) === normalize(b);
const PAYERS: ExpensePayer[] = ["ambdos", "agencia", "grup", "altre"];
const CLAIM = {
  pendent: { pill: "wait", icon: "clock", text: "Per acceptar" }, acceptada: { pill: "ok", icon: "check", text: "Acceptada" },
  rebutjada: { pill: "no", icon: "x", text: "Rebutjada" }, treta: { pill: "", icon: "x", text: "Treta del balanç" },
} as const;

type Draft = { title: string; amount: string; payer: ExpensePayer; third: string };
type Panel = { kind: "add" | "claim"; draft: Draft } | { kind: "accept"; claim: ExpenseClaim; draft: Draft };
const EMPTY: Draft = { title: "", amount: "", payer: "ambdos", third: "" };
// Un canvi que encara s'està desant: es veu a l'acte, fins que arriben les dades noves.
type Pending = { over: EventExpense[]; add?: EventExpense; drop?: string };

export default function EventMoney({ ctx }: { ctx: EventCtx }) {
  const { data, attendance, fail, done } = ctx, { concert: c, band, me, can, claims } = data;
  const currency = currencyOf(c), eur: Eur = (n) => formatCurrency(n, currency);
  const router = useRouter();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState("");
  const [lit, setLit] = useState(""); // la fila tocada, ressaltada al gràfic

  const slots = data.formations.find((f) => f.id === c.formationId)?.slots;
  const people = calledPeople(band, c, slots, c.formationAssignments), names = people.map((p) => p.name);

  // En desar, el gràfic i els imports canvien de seguida.
  const now = pending?.over === data.expenses ? pending : null;
  const gone = now?.drop ? data.expenses.find((x) => x.id === now.drop) : undefined;
  const expenses = [...data.expenses.filter((x) => x !== gone), ...(now?.add ? [now.add] : [])];
  let money = data.money;
  if (money && gone) money = withExpense(money, names, gone.payer, -gone.amount);
  if (money && now?.add) money = withExpense(money, names, now.add.payer, now.add.amount);

  async function run(id: string, action: () => Promise<{ error?: string }>, ok: string, undo?: () => void) {
    setBusy(id);
    const r = await action().catch(() => ({ error: "No s'ha pogut desar. Torna-ho a provar." }));
    if (r.error) { setPending(null); undo?.(); fail(r.error); } else done(ok);
    router.refresh();
    setBusy("");
  }

  function send(p: Panel, d: Draft) {
    const title = d.title.trim(), amount = numberOf(d.amount), back = () => setPanel({ ...p, draft: d });
    setPanel(null);
    if (p.kind === "claim") { void run("claim", () => sendClaimAction(c.id, { title, amount }), "Enviada. Un admin l'ha d'acceptar.", back); return; }
    const who = p.kind === "accept" ? p.claim.member : "";
    setPending({ over: data.expenses, add: { id: "nova", title, amount, payer: d.payer, third: d.third.trim(), notes: who && `Avançada per ${who}`, removable: false } });
    if (p.kind === "accept") void run(p.claim.id, () => acceptClaimAction(c.id, p.claim.id, { payer: d.payer, third: d.third }), `Despesa de ${who} acceptada.`, back);
    else void run("add", () => addExpenseAction(c.id, { title, amount, payer: d.payer, third: d.third }), "Despesa afegida.", back);
  }
  function drop(x: EventExpense) {
    setPending({ over: data.expenses, drop: x.id });
    void run(x.id, () => removeExpenseAction(c.id, x.id), `Despesa treta: ${x.title}.`);
  }

  const claimRows = (list: ExpenseClaim[]) => list.map((x) => {
    const s = CLAIM[x.status], wait = x.status === "pendent";
    return (
      <div key={x.id} className="es-row">
        <div className="t"><b>{x.title}, <span className="tn">{eur(x.amount)}</span></b><small>{x.mine ? "L'has avançada tu" : `Avançada per ${x.member}`}</small></div>
        {can.admin && wait ? <>
          <button type="button" className="es-btn yes sm" disabled={!!busy} onClick={() => setPanel({ kind: "accept", claim: x, draft: { ...EMPTY, title: x.title, amount: numberText(x.amount, 2) } })}><Icon name="check" size={16} />Accepta</button>
          <button type="button" className="es-act bad" disabled={!!busy} aria-label={`Rebutja: ${x.title}, de ${x.member}`} title="Rebutja" onClick={() => run(x.id, () => rejectClaimAction(c.id, x.id), "Despesa rebutjada.")}><Icon name="x" size={18} /></button>
        </> : <span className={"es-pill " + s.pill}><Icon name={s.icon} size={14} />{s.text}</span>}
        {x.mine && x.status !== "acceptada" && !can.admin && <button type="button" className="es-act q" disabled={!!busy} aria-label={`Treu: ${x.title}`} title="Treu-la" onClick={() => run(x.id, () => withdrawClaimAction(c.id, x.id), "Treta.")}><Icon name="trash" size={17} /></button>}
      </div>
    );
  });
  const sheet = panel && <ExpenseSheet eur={eur} sign={CURRENCIES[currency].sign} key={panel.kind} panel={panel} money={money} names={names} cents={data.cents} onClose={() => setPanel(null)} onSend={(d) => send(panel, d)} />;

  if (!money) {
    const out = !!me && !!outOfCallup(c, band, slots)[me], mine = data.mine;
    const why = mine ? "Per aquest bolo. Pot canviar si canvien les despeses." : mine === 0 ? "De moment no hi ha cap import posat."
      : !me ? "No formes part d'aquest grup." : attendance[me] === "no" ? "Has dit que no hi vas." : out ? "No hi estàs convocat." : "Encara no hi ha la teva part.";
    return (<>
      <div className="es-narrow es-stack">
        <section className="es-got"><b>La teva part</b><strong className="num tn">{eur(mine || 0)}</strong><p>{why}</p></section>
        {claims && me && (
          <Box icon="receipt" title="He pagat jo">
            <p className="es-text">Has avançat diners per al bolo? Envia-ho i un admin ho acceptarà.</p>
            {claimRows(claims)}
            <button type="button" className="es-btn main wide es-gap" data-help="despesa-pagada" disabled={!!busy} onClick={() => setPanel({ kind: "claim", draft: EMPTY })}><Icon name="plus" size={18} />Envia una despesa</button>
          </Box>
        )}
      </div>
      {sheet}
    </>);
  }

  const waiting = (claims || []).filter((x) => x.status === "pendent");
  const members = band?.members || [], isCrew = (name: string) => {
    const covers = Object.keys(c.substitutes || {}).find((n) => attendance[n] === "no" && same(c.substitutes[n], name)) || name;
    return !members.some((m) => same(m.name, covers)) && (band?.crew || []).some((m) => same(m.name, covers));
  };
  const parts = feeParts({ fee: money.amount, expenses: money.expenses, commission: money.agencyAmt, people: names.map((n) => money.payouts[n] || 0) });
  const persons = people.map((p, i) => ({ id: p.name, name: p.name + (same(p.name, me) ? " (tu)" : ""), sub: p.roles.join(", "), amount: money.payouts[p.name] || 0, color: payoutColor(i), group: isCrew(p.name) ? "Crew" : "Músics" }));
  const rows: Part[] = [
    ...(parts.expenses > 0 ? [{ id: "despeses", name: "Despeses", sub: money.expenses.grup <= 0 ? "Compartides" : money.expenses.ambdos <= 0 ? "Del grup" : "Compartides i del grup", amount: parts.expenses, color: EXPENSES_COLOR, group: "Despeses i agència" }] : []),
    { id: "agencia", name: AGENCY_PAYOUT_NAME, sub: `Comissió del ${numberText(money.agencyPct, 2, true)} %${money.expenses.agencia > 0 ? `, nets ${eur(money.agencyNet)}` : ""}`, amount: money.agencyAmt, color: AGENCY_COLOR, group: "Despeses i agència" },
    ...persons.filter((p) => p.group === "Músics"), ...persons.filter((p) => p.group === "Crew"),
    ...(parts.left > 0 ? [{ id: "falta", name: "Per repartir", sub: "Encara no és de ningú", amount: parts.left, color: LEFT_COLOR, group: "Sense repartir" }] : []),
  ];
  const pickPart = (id: string) => setLit(lit === id ? "" : id);
  const total = (group: string) => rows.reduce((t, r) => t + (r.group === group ? Math.round(r.amount * 100) : 0), 0) / 100;
  return (<>
    <div className="es-cols bal">
      <div className="es-stack es-stay">
        <div className="es-sums es-o1" {...holdable(ctx, "facturacio/caixet")}>
          <KeyEdit ctx={ctx} at="facturacio/caixet" what="el caixet" />
          <div className="es-sum main">Queda per repartir entre el grup<span className="num tn">{eur(money.bandPool)}</span><small>El caixet, menys la comissió i les despeses</small></div>
          <div className="es-sum">Caixet<span className="num tn">{eur(money.amount)}</span></div>
          <div className="es-sum">Despeses<span className="num tn">{eur(money.totalExpenses)}</span></div>
        </div>
        {waiting.length > 0 && <Box icon="receipt" title="He pagat jo" className="es-o2">{claimRows(waiting)}</Box>}
        <Box icon="pie" title="Repartiment" className="es-o3" hold={holdable(ctx, "facturacio/repartiment")} keyEdit={<KeyEdit ctx={ctx} at="facturacio/repartiment" what="el repartiment" />}>
          <Donut eur={eur} rows={rows} fee={money.amount} whole={parts.whole} lit={lit} onPick={pickPart} />
          {parts.over > 0 && <p className="es-warn" role="alert"><Icon name="alert" size={17} />La suma passa del caixet: hi ha {eur(parts.over)} de més.</p>}
        </Box>
      </div>
      <div className="es-stack">
        <Box icon="receipt" title="Despeses" end={<span className="tn">{eur(money.totalExpenses)}</span>} className="es-o5" hold={holdable(ctx, "facturacio/despeses")} keyEdit={<KeyEdit ctx={ctx} at="facturacio/despeses" what="les despeses" />}>
          {expenses.map((x) => (
            <div key={x.id} className="es-row">
              <div className="t"><b>{x.title || "Despesa"}</b><small>{x.notes && `${x.notes}. `}{x.payer === "altre" ? `La paga ${x.third || "algú altre"}, no hi compta` : `La paga: ${EXPENSE_PAYER_LABELS[x.payer].toLowerCase()}`}</small></div>
              <span className={"es-amt tn" + (x.payer === "altre" ? " off" : "")}>{eur(x.amount)}</span>
              {x.removable && <button type="button" className="es-act q" disabled={!!busy} aria-label={`Treu la despesa: ${x.title}`} title="Treu la despesa" onClick={() => drop(x)}><Icon name="trash" size={17} /></button>}
            </div>
          ))}
          {!expenses.length && <p className="es-text es-dim">Encara no hi ha cap despesa apuntada.</p>}
          <button type="button" className="es-btn main es-fab" data-help="despesa-nova" disabled={!!busy} onClick={() => setPanel({ kind: "add", draft: EMPTY })}><Icon name="plus" size={18} />Afegeix una despesa</button>
        </Box>
        <Box icon="users" title="Qui cobra què" className="es-o4" hold={holdable(ctx, "facturacio/repartiment")}>
          {rows.map((r, i) => (
            <div key={r.id} className="es-pay-w">
              {r.group !== rows[i - 1]?.group && <div className="es-gr"><span>{r.group}</span><span className="tn">{eur(total(r.group))}</span></div>}
              <button type="button" data-through="" className={"es-pay" + (lit === r.id ? " on" : "")} style={{ "--c": r.color } as CSSProperties} aria-pressed={lit === r.id} onClick={() => pickPart(r.id)}>
                <i /><b>{r.name}{r.sub && <small>{r.sub}</small>}</b><span className="amt">{eur(r.amount)}</span><span className="pc">{feePercent(r.amount, money.amount)}</span>
              </button>
            </div>
          ))}
          {!people.length && <p className="es-text es-dim es-gap">Encara no hi ha ningú convocat per repartir.</p>}
        </Box>
      </div>
    </div>
    {sheet}
  </>);
}

type Part = { id: string; name: string; sub: string; amount: number; color: string; group: string };

// El caixet sencer en un anell. En tocar-ne un tram, o la seva fila, al mig s'hi llegeix de qui és i quant.
const R = 43.5, LONG = 2 * Math.PI * R;
function Donut({ eur, rows, fee, whole, lit, onPick }: { eur: Eur; rows: Part[]; fee: number; whole: number; lit: string; onPick: (id: string) => void }) {
  const [ready, setReady] = useState(false); // en obrir-se, l'anell s'omple
  useEffect(() => { const t = window.setTimeout(() => setReady(true), 40); return () => window.clearTimeout(t); }, []);
  const on = rows.find((r) => r.id === lit);
  // Quin tram s'ha tocat: l'anell comença a dalt i va com les agulles del rellotge. S'hi
  // compta una mica de marge a banda i banda, que amb el dit costa de filar prim.
  const pick = (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.querySelector("svg")!.getBoundingClientRect(), x = e.clientX - box.left - box.width / 2, y = e.clientY - box.top - box.height / 2;
    const far = Math.hypot(x, y) / (box.width / 2);
    if (far < 0.62 || far > 1.12 || whole <= 0) { if (lit) onPick(lit); return; }
    let left = ((Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1) * whole;
    const hit = rows.find((r) => { const mine = Math.max(0, r.amount); if (left < mine) return true; left -= mine; return false; });
    if (hit) onPick(hit.id);
  };
  let from = 0;
  return (
    <div className="es-donut" role="img" data-nohint="" onClick={pick} aria-label={`El caixet, ${eur(fee)}: ${rows.filter((r) => r.amount > 0).map((r) => `${r.name} ${eur(r.amount)}`).join(", ")}`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={R} className="bg" />
        {rows.map((r) => {
          const len = whole > 0 ? (Math.max(0, r.amount) / whole) * LONG : 0, at = from;
          from += len;
          return <circle key={r.id} cx="50" cy="50" r={R} className={lit && lit !== r.id ? "dim" : ""} stroke={r.color} strokeDasharray={`${ready && len > 0 ? Math.max(0.5, len - 1.1) : 0} ${LONG}`} strokeDashoffset={-at} />;
        })}
      </svg>
      <div className="c">{on ? on.name : "Caixet"}<b className="tn">{eur(on ? on.amount : fee)}</b>{on && feePercent(on.amount, fee)}</div>
    </div>
  );
}

function ExpenseSheet({ eur, sign, panel, money, names, cents, onClose, onSend }: { eur: Eur; sign: string; panel: Panel; money: PayoutSummary | null; names: string[]; cents: boolean; onClose: () => void; onSend: (d: Draft) => void }) {
  const [d, setD] = useState(panel.draft), set = (more: Partial<Draft>) => setD((p) => ({ ...p, ...more }));
  const { kind } = panel, amount = numberOf(d.amount), ok = !!d.title.trim() && amount > 0;
  const after = money && amount > 0 ? withExpense(money, names, d.payer, amount) : null, less = money && after ? Math.round((money.bandPool - after.bandPool) * 100) / 100 : 0;
  const title = kind === "add" ? "Afegeix una despesa" : kind === "claim" ? "He pagat jo" : "Accepta la despesa";
  return (
    <Sheet alone title={title} sub={kind === "claim" ? "Un admin l'haurà d'acceptar." : undefined} onClose={onClose}>
      <form className="es-in" onSubmit={(e) => { e.preventDefault(); if (ok) onSend(d); }}>
        {kind === "accept" ? (
          <div className="es-row"><div className="t"><b>{d.title}</b><small>Avançada per {panel.claim.member}</small></div><span className="es-amt big tn">{eur(amount)}</span></div>
        ) : <>
          <label className="es-lab" htmlFor="es-exp-t">Concepte</label>
          <input id="es-exp-t" className="es-input" value={d.title} maxLength={80} autoComplete="off" placeholder="Per exemple, peatge" data-help="despesa-concepte" onChange={(e) => set({ title: e.target.value })} />
          <div className="es-quick">{["Benzina", "Peatge", "Pàrquing", "Menjar", "Material"].map((q) => <button key={q} type="button" aria-pressed={same(d.title.trim(), q)} onClick={() => set({ title: q })}>{q}</button>)}</div>
          <label className="es-lab" htmlFor="es-exp-v">Import</label>
          <div className="es-euros"><NumberField id="es-exp-v" decimals={cents ? 2 : 0} className="es-input" value={d.amount} placeholder={cents ? "0,00" : "0"} data-help="despesa-import" onChange={(_, amountText) => set({ amount: amountText })} /><span>{sign}</span></div>
        </>}
        {kind !== "claim" && <>
          <span className="es-lab">Qui la paga</span>
          <div className="es-two" role="group" aria-label="Qui la paga" data-help="despesa-qui">
            {PAYERS.map((p) => <button key={p} type="button" className="es-opt" aria-pressed={d.payer === p} onClick={() => set({ payer: p })}><span className="t"><b>{EXPENSE_PAYER_LABELS[p]}</b></span><Icon name="check" size={18} className="tick" /></button>)}
          </div>
          {d.payer === "altre" && <input className="es-input es-gap" value={d.third} maxLength={80} autoComplete="off" aria-label="Qui és (opcional)" placeholder="Qui és: promotor, sala… (opcional)" onChange={(e) => set({ third: e.target.value })} />}
          <div className="es-effect" aria-live="polite"><Icon name="pie" size={22} /><span>{after
            ? <>Quedarien <b className="tn">{eur(after.bandPool)}</b> per repartir, {less > 0 ? <span className="nw">{eur(less)} menys</span> : "igual que ara"}<small>{EXPENSE_PAYER_HINTS[d.payer]}</small></>
            : EXPENSE_PAYER_HINTS[d.payer]}</span></div>
        </>}
        <div className="es-foot"><button type="button" className="es-btn" onClick={onClose}>Cancel·la</button><button type="submit" className="es-btn main" disabled={!ok} data-help="despesa-afegeix">{kind === "add" ? "Afegeix" : kind === "claim" ? "Envia" : "Accepta"}</button></div>
      </form>
    </Sheet>
  );
}
