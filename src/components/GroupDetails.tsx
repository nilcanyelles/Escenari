"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import type { Band } from "@/lib/types";
import { uploadBandImageAction, removeBandCoverAction, saveBandAppearanceAction } from "@/app/(app)/grup/actions";
import { saveBandAboutAction } from "@/app/(app)/grup/settings-actions";
import { fitLogo } from "@/lib/logo-fit";
import BandColors from "@/components/BandColors";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import { GROUP_TABS, GroupLogo, useLogo } from "@/components/GroupHome";

function parsePos(p: string): { x: number; y: number } {
  const m = (p || "").match(/([\d.]+)%\s+([\d.]+)%/);
  return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]) } : { x: 50, y: 50 };
}

// «Dades del grup», a la configuració: la mateixa capçalera que l'Inici, i cada cosa es
// canvia allà on es veu: la portada (s'arrossega per triar què en surt), el logo, el nom i
// les etiquetes. A sota, en fitxes, els colors i, per a qui gestiona el
// grup, la descripció i l'any en actiu. Les xarxes tenen la seva pàgina (/grup/xarxes).
export default function GroupDetails({ band, about }: { band: Band; about: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(band.name);
  const [color1, setColor1] = useState(band.color1 || "#8b7bff");
  const [color2, setColor2] = useState(band.color2 || "#e86bd0");
  const [tags, setTags] = useState<string[]>(band.tags || []);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  // Treure la portada: preguntant-ho, perquè la foto s'esborra del tot.
  const [coverOut, setCoverOut] = useState<"" | "ask" | "busy" | "done">("");
  const [coverError, setCoverError] = useState("");
  const [bio, setBio] = useState(band.bio || "");
  const [since, setSince] = useState(band.activeSince || "");
  const [saving, setSaving] = useState(false);
  const [kept, setKept] = useState(false); // s'acaba de desar
  const [error, setError] = useState("");
  const [logoAspect, setLogoAspect] = useState(band.logoAspect || "1:1");
  const [coverPos, setCoverPos] = useState(band.coverPos || "50% 50%");
  // Què hi ha per desar: el que hi ha ara, comparat amb l'últim desat.
  const now = { name, color1, color2, tags: tags.map((t) => t.trim()).filter(Boolean), bio, since, coverPos };
  const [base, setBase] = useState(now), dirty = JSON.stringify(now) !== JSON.stringify(base);
  const newTag = useRef(false); // l'etiqueta que s'acaba d'afegir, per escriure-hi directament
  const logoInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  // Mida real de la portada: per saber quant "sobra" i, per tant, quant es
  // pot desplaçar en arrossegar.
  const [coverNat, setCoverNat] = useState<{ w: number; h: number } | null>(null);
  const coverDrag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);

  const logo = useLogo({ ...band, color1, color2, logo: logoPreview || band.logo, logoAspect });
  const coverSrc = coverPreview || (coverOut === "done" ? "" : band.coverUrl) || "";
  useEffect(() => {
    if (!coverSrc) { setCoverNat(null); return; }
    const img = new Image();
    img.onload = () => setCoverNat({ w: img.naturalWidth, h: img.naturalHeight });
    img.src = coverSrc;
  }, [coverSrc]);

  async function upload(kind: "logo" | "cover", file: File) {
    setUploading(kind);
    // El logo (mai la portada, que sol ser una foto de veritat) es prepara sol: sense
    // el fons pla ni el marge buit, i amb la forma que té el dibuix.
    const fit = kind === "logo" ? await fitLogo(file).catch(() => null) : { file, aspect: "" };
    if (!fit) { alert("Aquesta imatge no es pot obrir. Prova-ho amb una altra."); setUploading(null); return; }
    const finalFile = fit.file;
    const fd = new FormData();
    fd.set("bandId", band.id);
    fd.set("kind", kind);
    fd.set("file", finalFile);
    if (kind === "logo") fd.set("logoAspect", fit.aspect);
    const res = await uploadBandImageAction(fd);
    if (!res.ok) alert(res.error);
    else {
      const preview = URL.createObjectURL(finalFile);
      if (kind === "logo") { setLogoPreview(preview); setLogoAspect(fit.aspect); } else { setCoverPreview(preview); setCoverPos("50% 50%"); setCoverOut(""); }
    }
    router.refresh();
    setUploading(null);
  }

  async function removeCover() {
    setCoverOut("busy");
    const res = await removeBandCoverAction(band.id).catch(() => ({ ok: false, error: "" }));
    if (!res.ok) { setCoverError(res.error || "No s'ha pogut eliminar. Torna-ho a provar."); setCoverOut("ask"); return; }
    setCoverPreview(null);
    setCoverPos("50% 50%");
    setBase((b) => ({ ...b, coverPos: "50% 50%" }));
    setCoverOut("done");
    router.refresh();
  }

  async function save() {
    setSaving(true); setError("");
    try {
      if (about) {
        const res = await saveBandAboutAction(band.id, { bio, activeSince: since });
        if (!res.ok) { setError(res.error || "No s'ha pogut desar."); setSaving(false); return; }
      }
      await saveBandAppearanceAction(band.id, { name, color1, color2, tags: now.tags, coverPos });
      setBase(now); setKept(true);
      router.refresh();
    } catch {
      setError("No s'ha pogut desar. Torna-ho a provar.");
    }
    setSaving(false);
  }

  // Arrossegar la portada mou el punt focal (background-position): X%
  // desplaça la imatge X% del que sobra, així que moure el dit cap a la
  // dreta porta el punt focal cap a l'esquerra.
  function onCoverPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!coverSrc) return;
    const p = parsePos(coverPos);
    coverDrag.current = { x: e.clientX, y: e.clientY, px: p.x, py: p.y, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onCoverPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = coverDrag.current;
    if (!d || !coverRef.current || !coverNat) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    const r = coverRef.current.getBoundingClientRect();
    const scale = Math.max(r.width / coverNat.w, r.height / coverNat.h);
    const overX = coverNat.w * scale - r.width, overY = coverNat.h * scale - r.height;
    const nx = overX > 1 ? Math.min(100, Math.max(0, d.px - (dx / overX) * 100)) : 50;
    const ny = overY > 1 ? Math.min(100, Math.max(0, d.py - (dy / overY) * 100)) : 50;
    setCoverPos(`${Math.round(nx)}% ${Math.round(ny)}%`);
  }
  function onCoverPointerUp() { coverDrag.current = null; }

  const card = (n: number) => ({ "--hue": n }) as CSSProperties;
  return (
    <div className="gd">
      <section className={"gd-hero" + (coverSrc ? " gr-photo-on" : "")} style={{ "--c1": color1, "--c2": color2 } as CSSProperties} aria-label="Com es veu a l'Inici">
        <div
          ref={coverRef} className={"gd-cover" + (coverSrc ? " draggable" : "")} style={coverSrc ? { backgroundImage: `url(${coverSrc})`, backgroundPosition: coverPos } : undefined}
          onPointerDown={onCoverPointerDown} onPointerMove={onCoverPointerMove} onPointerUp={onCoverPointerUp} onPointerCancel={onCoverPointerUp}
        />
        {coverSrc && <span className="gd-hint"><Icon name="hand" size={14} />Arrossega la foto</span>}
        <div className="gd-tools">
          {coverSrc && <button type="button" data-help="grup-portada-treu" disabled={!!uploading} aria-label="Elimina la foto de fons" title="Elimina la foto de fons" onClick={() => { setCoverError(""); setCoverOut("ask"); }}><Icon name="trash" size={18} /></button>}
          <button type="button" className={coverSrc ? undefined : "wide"} data-help="grup-portada" disabled={!!uploading} aria-label={coverSrc ? "Canvia la portada" : "Puja una portada"} title={coverSrc ? "Canvia la portada" : undefined} onClick={() => coverInput.current?.click()}>
            {uploading === "cover" ? "Pujant…" : <><Icon name="camera" size={18} />{!coverSrc && "Portada"}</>}
          </button>
        </div>
        <div className="gd-id">
          <button type="button" className="gd-logo" data-help="grup-logo" disabled={!!uploading} aria-label="Canvia el logo" title="Canvia el logo" onClick={() => logoInput.current?.click()}>
            <GroupLogo logo={logo} /><i>{uploading === "logo" ? "…" : <Icon name="camera" size={17} />}</i>
          </button>
          {/* El text de sota (data-v) fa que la capsa creixi amb el nom. */}
          <label className="gr-name gd-grow" data-v={name || "Nom del grup"}>
            <textarea rows={1} aria-label="Nom del grup" placeholder="Nom del grup" value={name} onChange={(e) => setName(e.target.value.replace(/\n/g, " "))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} />
          </label>
          <div className="gr-tags">
            {tags.map((t, i) => (
              <span key={i} className="gr-tag gd-tag">
                <label className="gd-grow" data-v={t || "Etiqueta"}><input type="text" aria-label="Etiqueta" placeholder="Etiqueta" maxLength={40} value={t} ref={(el) => { if (el && newTag.current && i === tags.length - 1) { newTag.current = false; el.focus(); } }}
                  onChange={(e) => setTags((prev) => prev.map((x, xi) => (xi === i ? e.target.value : x)))} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>
                <button type="button" aria-label={`Elimina l'etiqueta ${t}`} title="Elimina" onClick={() => setTags((prev) => prev.filter((_, xi) => xi !== i))}><Icon name="x" size={13} /></button>
              </span>
            ))}
            <button type="button" className="gr-tag gd-add" onClick={() => { newTag.current = true; setTags((prev) => prev.concat([""])); }}><Icon name="plus" size={13} />Etiqueta</button>
          </div>
        </div>
        <input ref={coverInput} type="file" hidden accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload("cover", f); e.target.value = ""; }} />
        <input ref={logoInput} type="file" hidden accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload("logo", f); e.target.value = ""; }} />
      </section>

      <div className="gd-cards">
        <section className="gr-card gd-about" style={card(GROUP_TABS.dades.hue)}>
          <div className="gr-card-head"><span className="gr-ic"><Icon name="palette" size={18} /></span><h2>Colors</h2></div>
          <BandColors colors={[color1, color2]} logo={logoPreview || band.logo || undefined} onChange={([a, b]) => { setColor1(a); setColor2(b); }} />
        </section>
        {about && (
          <section className="gr-card gd-about" style={card(GROUP_TABS.valors.hue)}>
            <div className="gr-card-head">
              <span className="gr-ic"><Icon name="file" size={18} /></span><h2>Qui sou</h2>
              <label className="gd-since">Des de <input className="field-input" type="text" inputMode="numeric" maxLength={4} aria-label="En actiu des de l'any" value={since} placeholder="Any" onChange={(e) => setSince(e.target.value.replace(/\D/g, ""))} /></label>
            </div>
            <textarea className="field-input gc-bio" rows={4} maxLength={2000} aria-label="Descripció" value={bio} placeholder="Qui sou i què toqueu, en quatre línies" onChange={(e) => setBio(e.target.value)} />
          </section>
        )}
      </div>

      <div className="gd-foot">
        {error && <p className="gs-error" role="alert">{error}</p>}
        <button type="button" className={"btn-save" + (kept && !dirty && !saving ? " done" : "")} disabled={saving || !dirty || !name.trim()} data-help="grup-aparenca-desa" onClick={save}>{kept && !dirty && !saving && <Icon name="check" size={15} />}{saving ? "Desant…" : dirty ? "Desa" : "Desat"}</button>
      </div>
      {(coverOut === "ask" || coverOut === "busy") && (
        <ConfirmDialog
          title="Vols eliminar la foto de fons?"
          message={<>
            La foto s&apos;esborrarà del tot i l&apos;inici del grup sortirà amb els colors del grup.
            {coverError && <div className="fin-neg" role="alert" style={{ fontSize: 13, marginTop: 8 }}>{coverError}</div>}
          </>}
          confirmLabel="Elimina la foto" busy={coverOut === "busy"}
          onCancel={() => setCoverOut("")} onConfirm={removeCover}
        />
      )}
    </div>
  );
}
