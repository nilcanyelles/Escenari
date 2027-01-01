"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Band } from "@/lib/types";
import { uploadBandImageAction, removeBandCoverAction, saveBandAppearanceAction } from "@/app/(app)/grup/actions";
import { saveBandAboutAction } from "@/app/(app)/grup/settings-actions";
import { fitLogo } from "@/lib/logo-fit";
import BandColors from "@/components/BandColors";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import GroupCoverEdit from "@/components/GroupCoverEdit";
import { GroupLogo, GroupPlain, useLogo } from "@/components/GroupHome";
import SaveInBar, { type LeaveAsk } from "@/components/SaveInBar";

// «Dades del grup», a la configuració: la mateixa capçalera que l'Inici, amb la foto oberta, i
// cada cosa es canvia allà on es veu: la portada (amb «Enquadra» es tria què en surt), el logo,
// el nom i les etiquetes. A sota, els colors i, per a qui gestiona el grup, la descripció i
// l'any en actiu. Les xarxes tenen la seva pàgina (/grup/xarxes).
export default function GroupDetails({ band, about, leaving }: { band: Band; about: boolean; leaving: LeaveAsk }) {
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
  const [error, setError] = useState("");
  const [logoAspect, setLogoAspect] = useState(band.logoAspect || "1:1");
  const [coverPos, setCoverPos] = useState(band.coverPos || "50% 50%");
  // Què hi ha per desar: el que hi ha ara, comparat amb l'últim desat.
  const now = { name, color1, color2, tags: tags.map((t) => t.trim()).filter(Boolean), bio, since, coverPos };
  const [base, setBase] = useState(now), dirty = JSON.stringify(now) !== JSON.stringify(base);
  const newTag = useRef(false); // l'etiqueta que s'acaba d'afegir, per escriure-hi directament
  const logoInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const [frame, setFrame] = useState(false), [canFrame, setCanFrame] = useState(false);

  const logo = useLogo({ ...band, color1, color2, logo: logoPreview || band.logo, logoAspect });
  const coverSrc = coverPreview || (coverOut === "done" ? "" : band.coverUrl) || "";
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
      if (kind === "logo") { setLogoPreview(preview); setLogoAspect(fit.aspect); } else { setCoverPreview(preview); setCoverPos("50% 50%"); setBase((b) => ({ ...b, coverPos: "50% 50%" })); setCoverOut(""); }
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

  async function save(): Promise<boolean> {
    if (saving) return false;
    if (!name.trim()) { setError("Posa-hi un nom."); return false; }
    let ok = false;
    setSaving(true); setError("");
    try {
      if (about) {
        const res = await saveBandAboutAction(band.id, { bio, activeSince: since });
        if (!res.ok) { setError(res.error || "No s'ha pogut desar."); setSaving(false); return false; }
      }
      await saveBandAppearanceAction(band.id, { name, color1, color2, tags: now.tags, coverPos });
      setBase(now); ok = true;
      router.refresh();
    } catch {
      setError("No s'ha pogut desar. Torna-ho a provar.");
    }
    setSaving(false);
    return ok;
  }

  const head = (<>
        <div className={"gd-tools" + (frame ? " framing" : "")}>
          {coverSrc && <button type="button" data-help="grup-portada-treu" disabled={!!uploading} aria-label="Elimina la foto de fons" title="Elimina la foto de fons" onClick={() => { setCoverError(""); setCoverOut("ask"); }}><Icon name="trash" size={18} /></button>}
          <button type="button" className={coverSrc ? undefined : "wide"} data-help="grup-portada" disabled={!!uploading} aria-label={coverSrc ? "Canvia la portada" : "Puja una portada"} title={coverSrc ? "Canvia la portada" : undefined} onClick={() => coverInput.current?.click()}>
            {uploading === "cover" ? "Pujant…" : <><Icon name="camera" size={18} />{!coverSrc && "Portada"}</>}
          </button>
          {coverSrc && canFrame && <button type="button" className={"wide" + (frame ? " on" : "")} aria-pressed={frame} title={frame ? undefined : "Tria quin tros de la foto surt a l'Inici"} onClick={() => setFrame(!frame)}><Icon name={frame ? "check" : "crop"} size={18} />{frame ? "Fet" : "Enquadra"}</button>}
        </div>
        <div className="gr-id gd-id">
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
  </>);
  return (
    <div className="gd">
      {coverSrc
        ? <GroupCoverEdit src={coverSrc} pos={coverPos} frame={frame} onPos={setCoverPos} onCan={setCanFrame}>{head}</GroupCoverEdit>
        : <header className="gr-hero gd-hero"><GroupPlain colors={[color1, color2]} logo={logo} />{head}</header>}
      <input ref={coverInput} type="file" hidden accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFrame(false); upload("cover", f); } e.target.value = ""; }} />
      <input ref={logoInput} type="file" hidden accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload("logo", f); e.target.value = ""; }} />

      <div className="gd-body">
        {error && <p className="gs-error" role="alert">{error}</p>}
        <section>
          <h2>Colors</h2>
          <BandColors colors={[color1, color2]} logo={logoPreview || band.logo || undefined} onChange={([a, b]) => { setColor1(a); setColor2(b); }} />
        </section>
        {about && (<>
          <section>
            <h2>Qui sou</h2>
            <textarea className="field-input gc-bio" rows={4} maxLength={2000} aria-label="Qui sou" value={bio} placeholder="Qui sou i què toqueu, en quatre línies" onChange={(e) => setBio(e.target.value)} />
          </section>
          <section>
            <h2>En actiu des de</h2>
            <input className="field-input gd-since" type="text" inputMode="numeric" maxLength={4} aria-label="En actiu des de l'any" value={since} placeholder="Any" onChange={(e) => setSince(e.target.value.replace(/\D/g, ""))} />
          </section>
        </>)}
      </div>

      <SaveInBar leaving={leaving} dirty={dirty} saving={saving} failed={!!error} help="grup-aparenca-desa" onSave={save} />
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
