"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState, type CSSProperties } from "react";
import { saveAgencyInfoAction } from "@/app/(app)/agencia/actions";
import { GroupBar } from "@/components/GroupHome";
import Icon, { type IconName } from "@/components/Icon";
import NotHere from "@/components/NotHere";
import SaveInBar, { type LeaveAsk } from "@/components/SaveInBar";
import type { Agency } from "@/components/shell/GroupPicker";
import { PickLogo } from "@/components/steps/StepScreen";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { fitLogo } from "@/lib/logo-fit";
import { screenIn } from "@/lib/motion";
import { paths, placeIn } from "@/lib/paths";

const hue = (h: number) => ({ "--hue": h }) as CSSProperties;
const Go = () => <svg className="gc-go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>;

// La configuració de l'agència, com la d'un grup: una llista i, a dins, el nom i el logo. L'equip i el pla tenen pantalla pròpia.
export default function AgencySettings({ agency, owner, plan, groups: { count, cap } }: { agency: Agency; owner: boolean; plan: string; groups: { count: number; cap: number | null } }) {
  const router = useRouter(), tab = placeIn(usePathname()), leaving: LeaveAsk = useRef(null), screen = useRef<HTMLDivElement>(null), was = useRef(tab);
  useIsomorphicLayoutEffect(() => { const from = was.current; was.current = tab; if (from !== tab && from && tab && screen.current) screenIn(screen.current, tab === "config"); }, [tab]);
  const info = () => { window.history.pushState({ from: "config" }, "", paths.home("dades")); window.scrollTo(0, 0); };
  const out = () => { const go = () => { if (window.history.state?.from === "config") window.history.back(); else window.history.replaceState(null, "", paths.home("config")); }; if (leaving.current) leaving.current(go); else go(); };
  if (tab === "dades" && !owner) return <NotHere />;
  if (tab !== "config" && tab !== "dades") return null; // les d'un grup: la pàgina sap on porta
  const rows: { href: string; icon: IconName; h: number; label: string; says: string; help: string }[] = [
    { href: paths.home("equip"), icon: "users", h: 290, label: "Equip i permisos", says: "Què pot fer cadascú", help: "agencia-config-equip" },
    { href: paths.plan, icon: "receipt", h: 230, label: "Pla i subscripció", says: `${plan}, ${cap === null ? count : `${count} de ${cap}`} ${(cap ?? count) === 1 ? "grup" : "grups"}`, help: "agencia-config-pla" },
  ];
  return (
    <div ref={screen} className="glow" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="glow-blooms" aria-hidden="true"></div>
      <GroupBar key={tab} name={agency.name} tab={tab} label={tab === "dades" ? "Nom i logo" : "Configuració de l'agència"} to={tab === "dades" ? "Configuració de l'agència" : undefined} onBack={tab === "dades" ? out : () => router.push(paths.home())} />
      {tab === "dades" ? <AgencyInfo agency={agency} leaving={leaving} /> : (
        <div className="gc-page gs-list">
          {owner && <div className="gs-card gc-row" style={hue(330)}>
            <button type="button" className="gr-hit" aria-label="Obre Nom i logo" data-help="agencia-config-dades" onClick={info} />
            <span className="gr-ic"><Icon name="image" size={18} /></span><div className="gs-t"><b>Nom i logo</b><small>{agency.name || "Sense nom"}</small></div><Go />
          </div>}
          {rows.map(({ href, icon, h, label, says, help }) => (
            <div key={href} className="gs-card gc-row" style={hue(h)}>
              <Link href={href} className="gr-hit" aria-label={"Obre " + label} data-help={help} />
              <span className="gr-ic"><Icon name={icon} size={18} /></span><div className="gs-t"><b>{label}</b><small>{says}</small></div><Go />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AgencyInfo({ agency, leaving }: { agency: Agency; leaving: LeaveAsk }) {
  const router = useRouter(), [name, setName] = useState(agency.name), [kept, setKept] = useState(agency.name), [logo, setLogo] = useState<{ file: File; url: string } | null>(null), [shown, setShown] = useState(agency.logo);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), dirty = name.trim() !== kept || !!logo;
  async function save(): Promise<boolean> {
    if (busy) return false;
    if (!name.trim()) { setError("Escriu el nom de l'agència."); return false; }
    setBusy(true); setError("");
    const fd = new FormData(), sent = logo;
    fd.set("agencyName", name);
    if (sent) fd.set("agencyLogo", sent.file);
    const res = await saveAgencyInfoAction(fd).catch(() => ({ ok: false, error: "" }));
    setBusy(false);
    if (!res.ok) { setError(res.error || "No s'ha pogut desar. Torna-ho a provar."); return false; }
    setKept(name.trim());
    if (sent) { setShown(sent.url); setLogo((l) => (l === sent ? null : l)); }
    router.refresh();
    return true;
  }
  const pick = (file: File) => { setError(""); fitLogo(file).then((x) => setLogo({ file: x.file, url: URL.createObjectURL(x.file) }), () => setError("Aquesta imatge no es pot obrir. Prova-ho amb una altra.")); };
  return (
    <div className="gc-page me ag-info">
      <SaveInBar leaving={leaving} dirty={dirty} saving={busy} failed={!!error} help="agencia-desa" onSave={save} />
      <div data-help="agencia-logo"><PickLogo logo={logo?.url || shown} name={name} empty={<Icon name="building" size={52} />} onPick={pick} /></div>
      <label className="stp-name" data-help="agencia-nom"><input aria-label="Nom de l'agència" placeholder="Nom de l'agència" value={name} autoComplete="off" autoCapitalize="words" maxLength={80} onChange={(e) => { setError(""); setName(e.target.value); }} /></label>
      {error && <p className="stp-note" role="alert">{error}</p>}
    </div>
  );
}
