import type { SocialPlatform } from "./types";

// L'enllaç públic d'una xarxa a partir del que s'hi escrigui: el nom
// («@elgrup») o l'enllaç copiat de l'app. Buit si no s'hi ha posat res; null
// si no és d'aquella xarxa (el servidor el visita per llegir-ne les xifres,
// així que mai no n'accepta cap d'un altre lloc).
const HOST: Record<SocialPlatform, string> = { instagram: "instagram.com", tiktok: "tiktok.com", spotify: "spotify.com", youtube: "youtube.com" };
const NOT_A_PROFILE = new Set(["p", "reel", "reels", "explore", "stories", "tv", "accounts"]);
const NAME = /^@?[\p{L}\p{N}][\p{L}\p{N}._-]*$/u;

export function socialLink(platform: SocialPlatform, raw: string): string | null {
  const text = raw.trim();
  if (!text) return "";
  const profile = (name: string) => (platform === "instagram" ? `https://www.instagram.com/${name}/` : `https://www.${HOST[platform]}/@${name}`);

  if (platform === "spotify") {
    const uri = text.match(/^spotify:artist:([A-Za-z0-9]+)$/);
    if (uri) return `https://open.spotify.com/artist/${uri[1]}`;
  } else if (!text.includes("/") && NAME.test(text) && !text.toLowerCase().endsWith(HOST[platform])) {
    return profile(text.replace(/^@/, ""));
  }

  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(text) ? text : "https://" + text); } catch { return null; }
  const host = url.hostname.toLowerCase();
  if (host !== HOST[platform] && !host.endsWith("." + HOST[platform])) return null;
  const parts = url.pathname.split("/").filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  const [first = "", second = ""] = parts;

  if (platform === "spotify") {
    const id = parts[parts.indexOf("artist") + 1] || "";
    return parts.includes("artist") && /^[A-Za-z0-9]+$/.test(id) ? `https://open.spotify.com/artist/${id}` : null;
  }
  if (platform === "instagram") return NAME.test(first) && !NOT_A_PROFILE.has(first.toLowerCase()) ? profile(first.replace(/^@/, "")) : null;
  if (first.startsWith("@") && NAME.test(first)) return profile(first.slice(1));
  if (platform === "youtube" && ["channel", "c", "user"].includes(first) && NAME.test(second)) return `https://www.youtube.com/${first}/${second}`;
  return null;
}

// Com es veu a la casella: el nom, si l'enllaç en té; si no, l'enllaç.
export function socialName(platform: SocialPlatform, link: string): string {
  const name = platform === "instagram" ? link.match(/instagram\.com\/([^/?#]+)/)?.[1] : link.match(/\/@([^/?#]+)/)?.[1];
  return name && socialLink(platform, "@" + name) === socialLink(platform, link) ? "@" + name : link;
}
