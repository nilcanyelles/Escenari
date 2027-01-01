"use client";

import BandLogo from "@/components/BandLogo";
import { goGroup } from "@/lib/band-cookie";
import { paths } from "@/lib/paths";

/** Un dels meus grups: en prémer-lo, s'obre. */
export default function MyGroupCard({ id, name, logo, sub, color1, color2 }: { id: string; name: string; logo: string; sub: string; color1: string; color2: string }) {
  return (
    <button type="button" className="artist-band-card clickable" onClick={() => goGroup(id, paths.home())}>
      <div className="artist-band-banner" style={{ background: `linear-gradient(120deg, ${color1}, ${color2})` }}></div>
      <div className="artist-band-body">
        <BandLogo className="artist-band-logo" src={logo} alt="" />
        <div className="artist-band-name">{name}</div>
        <div className="artist-band-meta">{sub}</div>
      </div>
    </button>
  );
}
