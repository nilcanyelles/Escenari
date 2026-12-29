"use client";

import { useRouter } from "next/navigation";
import BandLogo from "@/components/BandLogo";
import { chooseBand } from "@/lib/band-cookie";

/** Un dels meus grups: en prémer-lo, s'obre. */
export default function MyGroupCard({ id, name, logo, sub, color1, color2 }: { id: string; name: string; logo: string; sub: string; color1: string; color2: string }) {
  const router = useRouter();
  return (
    <button type="button" className="artist-band-card clickable" onClick={() => { chooseBand(id); router.push("/artista/grup"); router.refresh(); }}>
      <div className="artist-band-banner" style={{ background: `linear-gradient(120deg, ${color1}, ${color2})` }}></div>
      <div className="artist-band-body">
        <BandLogo className="artist-band-logo" src={logo} alt="" />
        <div className="artist-band-name">{name}</div>
        <div className="artist-band-meta">{sub}</div>
      </div>
    </button>
  );
}
