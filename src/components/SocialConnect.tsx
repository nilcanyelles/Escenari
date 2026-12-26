"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Sheet from "@/components/Sheet";
import NumberField from "@/components/NumberField";
import { NET_ICON } from "@/components/SocialIcons";
import { PLATFORM_META, SOCIAL_PLATFORMS } from "@/lib/social-history";
import { socialLink, socialName } from "@/lib/social-links";
import { connectSocialsAction } from "@/app/(app)/grup/social-actions";
import type { Band, SocialPlatform } from "@/lib/types";

const HINT: Record<SocialPlatform, string> = { instagram: "@elgrup", tiktok: "@elgrup", spotify: "Enllaç de l'artista", youtube: "@elgrup" };

// Connecta les xarxes del grup sense sortir de l'Inici: amb el nom o l'enllaç
// de cada una n'hi ha prou, i les xifres es llegeixen soles. Els seguidors
// d'Instagram gairebé mai no es deixen llegir: s'hi poden escriure a mà.
export default function SocialConnect({ band, onClose }: { band: Band; onClose: () => void }) {
  const router = useRouter();
  const before = (p: SocialPlatform) => (band.socialLinks?.[p] ? socialName(p, band.socialLinks[p]!) : "");
  const [text, setText] = useState(() => Object.fromEntries(SOCIAL_PLATFORMS.map((p) => [p, before(p)])) as Record<SocialPlatform, string>);
  const [followers, setFollowers] = useState<number | undefined>(band.socialStats?.instagramFollowers);
  const [notes, setNotes] = useState<Partial<Record<SocialPlatform, string>>>({});
  const [busy, setBusy] = useState(false);

  const changed = SOCIAL_PLATFORMS.filter((p) => text[p].trim() !== before(p));
  const typed = !!text.instagram.trim() && followers !== band.socialStats?.instagramFollowers;

  async function save() {
    const wrong = changed.filter((p) => socialLink(p, text[p]) === null);
    if (wrong.length) {
      setNotes(Object.fromEntries(wrong.map((p) => [p, p === "spotify" ? "Enganxa l'enllaç de la pàgina d'artista" : `No sembla de ${PLATFORM_META[p].label}: escriu-hi el nom o l'enllaç del perfil`])));
      return;
    }
    if (!changed.length && !typed) return onClose();
    setBusy(true);
    try {
      const { unread } = await connectSocialsAction(band.id, Object.fromEntries(changed.map((p) => [p, text[p]])), typed ? followers ?? null : undefined);
      router.refresh();
      if (!unread.length) return onClose();
      if (unread.includes("instagram")) setFollowers(undefined);
      setNotes(Object.fromEntries(unread.map((p) => [p, p === "instagram" ? "Connectat. Instagram no deixa llegir els seguidors: escriu-los aquí" : "Connectat, però no n'hem pogut llegir les xifres. Comprova que el nom sigui bo"])));
    } catch (err) {
      alert(String(err instanceof Error ? err.message : err));
    }
    setBusy(false);
  }

  return (
    <Sheet alone title="Xarxes del grup" onClose={() => { if (!busy) onClose(); }}>
      <form className="gs-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        {SOCIAL_PLATFORMS.map((p) => (
          <div key={p} className={"sc-row" + (notes[p] ? " note" : "")}>
            <span className="bento-social-icon" aria-hidden="true" style={{ background: PLATFORM_META[p].gradient }}>{NET_ICON[p]}</span>
            <input className="field-input" placeholder={HINT[p]} aria-label={PLATFORM_META[p].label} aria-invalid={!!notes[p]} autoCapitalize="none" autoCorrect="off" spellCheck={false}
              value={text[p]} onChange={(e) => { setText({ ...text, [p]: e.target.value }); setNotes({ ...notes, [p]: undefined }); }} />
            {p === "instagram" && !!text.instagram.trim() && (
              <NumberField className="field-input" placeholder="Seguidors" aria-label="Seguidors d'Instagram" value={followers} onChange={(v, t) => setFollowers(t === "" ? undefined : v)} />
            )}
            {notes[p] && <small role="alert">{notes[p]}</small>}
          </div>
        ))}
        <div className="te-sheet-foot"><button type="submit" className="btn-save" disabled={busy}>{busy ? "Connectant…" : "Connecta"}</button></div>
      </form>
    </Sheet>
  );
}
