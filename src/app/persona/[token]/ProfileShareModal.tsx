"use client";

import { useEffect, useRef, useState } from "react";
import { fitLogo } from "@/components/BandLogo";
import Icon from "@/components/Icon";
import Sheet from "@/components/Sheet";
import { CrewRoleSvg, crewRoleIconKey } from "@/lib/crewRoles";
import type { PersonCardData } from "@/lib/person-card";
import { drawShareCard, SHARE_H, SHARE_W } from "@/lib/share-card";
import { bandColor, instrumentIconFor } from "@/lib/tags";
import { paths } from "@/lib/paths";

const image = (src: string) => new Promise<HTMLImageElement | undefined>((done) => {
  if (!src) return done(undefined);
  const i = new Image();
  i.onload = () => done(i); i.onerror = () => done(undefined);
  i.src = src;
});
const colors = (g: { id: string; color1: string; color2: string }): [string, string] => [g.color1 || bandColor(g.id).color, g.color2 || bandColor(g.id + "x").color];

// La imatge del perfil, amb la mateixa composició que la fitxa, i l'enllaç. Només amb el que
// també veu algú de fora.
export default function ProfileShareModal({ card, onClose }: { card: PersonCardData; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), icons = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null), [failed, setFailed] = useState(false), [said, setSaid] = useState("");
  const shared = card.share!;

  useEffect(() => {
    let here = true;
    (async () => {
      const crew = [...icons.current!.querySelectorAll("svg")].map((s) => "data:image/svg+xml," + encodeURIComponent(new XMLSerializer().serializeToString(s).replaceAll("currentColor", "#fff")));
      let n = 0;
      const first = shared.does.find((d) => !d.crew);
      const [photo, art, does, logos, mark] = await Promise.all([
        image(card.photo && `/api/file/${card.photo}`), image(first ? instrumentIconFor(first.name) : ""),
        Promise.all(shared.does.map((d) => image(d.crew ? crew[n++] : instrumentIconFor(d.name)))),
        Promise.all(shared.groups.map(async (g) => image((await fitLogo(g.logo, true)) || g.logo))), image("/logo-mark.png"),
        document.fonts.load('700 40px "Space Grotesk"'), document.fonts.load("600 40px Inter"), document.fonts.load("500 40px Inter"),
      ]);
      const el = canvas.current, c = el?.getContext("2d");
      if (!here || !el || !c) return;
      const list = shared.groups.map(colors), [color1, color2] = list[0] || colors({ id: card.token, color1: "", color2: "" });
      drawShareCard(c, { name: card.name, username: card.username, card: shared, color1, color2, groupColors: list }, { photo, art, does, logos, mark });
      const slug = card.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
      el.toBlob((b) => { if (here) { if (b) setFile(new File([b], `escenari-${slug}.png`, { type: "image/png" })); else setFailed(true); } }, "image/png");
    })().catch(() => here && setFailed(true));
    return () => { here = false; };
    // La imatge es fa un sol cop, en obrir la finestra.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function tell(what: string) { setSaid(what); window.setTimeout(() => setSaid((s) => (s === what ? "" : s)), 2000); }
  function save() {
    const url = URL.createObjectURL(file!), a = document.createElement("a");
    a.href = url; a.download = file!.name; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    tell("Imatge desada");
  }
  async function copy() {
    try { await navigator.clipboard.writeText(window.location.origin + paths.links.person(card.token)); tell("Enllaç copiat"); }
    catch { tell("No s'ha pogut copiar"); }
  }
  const canShare = !!file && !!navigator.canShare?.({ files: [file] });

  return (
    <Sheet alone title="Comparteix" onClose={onClose}>
      <div className="psh">
        <canvas ref={canvas} width={SHARE_W} height={SHARE_H} role="img" aria-label={`Imatge del perfil de ${card.name}`} />
        <div className="per-row">
          {canShare && <button type="button" className="per-reach" aria-label="Comparteix la imatge" title="Comparteix la imatge" onClick={() => navigator.share({ files: [file!] }).catch(() => {})}><Icon name="share" /></button>}
          <button type="button" className="per-reach" disabled={!file} aria-label="Desa la imatge" title="Desa la imatge" onClick={save}><Icon name="download" /></button>
          <button type="button" className="per-reach" aria-label="Copia l'enllaç" title="Copia l'enllaç" onClick={copy}><Icon name={said === "Enllaç copiat" ? "check" : "link"} /></button>
        </div>
        <p role="status">{said || (failed ? "No s'ha pogut fer la imatge, però pots copiar l'enllaç." : <><Icon name="eye" />Només el que veu algú de fora</>)}</p>
        <div ref={icons} hidden>{shared.does.filter((d) => d.crew).map((d) => <span key={d.name}><CrewRoleSvg icon={crewRoleIconKey(d.name)} size={80} /></span>)}</div>
      </div>
    </Sheet>
  );
}
