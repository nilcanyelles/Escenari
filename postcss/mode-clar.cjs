// Mode clar automàtic.
//
// style.css s'escriu per a fons fosc. Aquest connector hi afegeix, just darrere
// de cada regla que té colors escrits a mà, la mateixa regla amb els colors
// passats a clar, que només val quan <html data-theme="light">. Així no cal
// mantenir dos fulls d'estil: el que s'hi afegeixi demà també tindrà mode clar.
//
// - Els colors amb variable (var(--text)…) no passen per aquí: els seus valors
//   clars són a style.css, a :root[data-theme="light"].
// - :where() no suma pes, de manera que l'ordre i les prioritats queden igual.
// - Per retocar un cas a mà: escriure'l a style.css amb :root[data-theme="light"].
// - Per deixar una regla sempre fosca: posar-hi «/* sempre-fosc */» a dins.

const LIGHT = ':where(:root[data-theme="light"])';
const INK = "0.24 0.035 275"; // el «blanc» del mode fosc, en clar

// Zones que no canvien: pantalles sempre fosques (portada, entrada, mode
// escenari), text damunt de fotos i pòsters, i documents en paper blanc.
const SKIP = new RegExp(
  "\\.(" + [
    "stage-", "perform", "landing", "sx-", "login-", "auth-box", "onboarding",
    "chroma-", "md-", "filedoc", "te-poster", "poster-preview", "story-",
    "band-modal-head", "band-modal-name", "sp-cover", "maplibregl",
  ].join("|") + ")"
);

// Text blanc que es queda blanc: va damunt d'un botó de color (o d'una marca)
// que es pinta en una altra regla.
const WHITE_TEXT = new RegExp(
  "\\.(topnav-item\\.active|modal-tabs button\\.active|sx-badge|bento-social-icon|gp-social|trip-map-pin|ag-tick-checkbox|artist-band-card\\.clickable)"
);

// Text fosc que passa a blanc: va damunt del lila d'accent, que en clar és més fosc.
const ON_ACCENT = /\.(print-song-check|calx-legend-check|te-chip\[aria-pressed="true"\]|te-progress-ok)/;

const NAMES = { white: [1, 0, 0], black: [0, 0, 0] };
const TOKEN = /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+)\s*)?\)|rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)|#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b|\b(white|black)\b/g;

function rgbToOklch(r, g, b) {
  const [R, G, B] = [r, g, b].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(a, bb), ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360];
}

function parse(m) {
  if (m[1] !== undefined) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
  if (m[5] !== undefined) return [...rgbToOklch(+m[5], +m[6], +m[7]), m[8] === undefined ? 1 : +m[8]];
  if (m[9]) { const h = m[9].length === 3 ? m[9].replace(/./g, "$&$&") : m[9]; return [...rgbToOklch(...[0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))), 1]; }
  return [...NAMES[m[10]], 1];
}

const n = (x) => String(+x.toFixed(3));
const out = (L, C, H, a) => `oklch(${n(L)} ${n(C)} ${n(H)}${a < 1 ? ` / ${n(a)}` : ""})`;
const ink = (a) => (a < 1 ? `oklch(${INK} / ${n(a)})` : `oklch(${INK})`);

// Cadascuna rep [L, C, H, alfa] i torna el color clar, o null si no canvia.
const text = ([L, C, H, a]) => {
  if (L < 0.62) return null;
  if (C < 0.05) return a < 1 ? ink(Math.max(a, 0.55)) : out(0.22 + (1 - Math.min(L, 1)) * 0.75, Math.min(C + 0.01, 0.03), C ? H : 275, 1);
  return out(0.5, Math.min(C, 0.17), H, Math.max(a, 0.85));
};
const surface = ([L, C, H, a], card) => {
  if (L > 0.9 && C < 0.05) return a >= 0.5 ? null : card && a <= 0.06 ? "oklch(1 0 0 / 0.85)" : ink(a);
  if (L < 0.02 && a < 1) return null; // vels foscos damunt de fotos o darrere d'una finestra
  if (L < 0.4) {
    if (C >= 0.06) return out(0.92, C * 0.5, H, a);
    return out(L <= 0.155 ? 0.99 : L < 0.2 ? 0.975 : L < 0.236 ? 1 : 0.95, L < 0.2 || L >= 0.236 ? 0.005 : 0, 275, a);
  }
  return null;
};
const line = ([L, C, H, a]) => {
  if (L > 0.9 && C < 0.05) return a >= 0.8 ? null : ink(Math.min(1, a * 1.25));
  if (L < 0.4) return C < 0.06 ? out(0.98, 0.004, 275, a) : null;
  if (L > 0.7 && C >= 0.05) return out(0.58, C, H, a);
  return null;
};
const shadow = ([L, C, H, a]) => {
  if (L < 0.1) return `oklch(0.3 0.05 275 / ${n(a * 0.32)})`;
  if (L < 0.4) return out(0.98, 0.004, 275, a);
  if (C >= 0.05 && a > 0.2 && a < 1) return out(L, C, H, a * 0.6);
  return null;
};

function convert(value, fn) {
  let changed = false;
  if (/url\(/.test(value)) return null;
  const v = value.replace(TOKEN, (...args) => {
    const c = parse(args);
    const r = fn(c);
    if (!r) return args[0];
    changed = true;
    return r;
  });
  return changed ? v : null;
}

const BG = /^background(-color|-image)?$/;
const LINE = /^(border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?|outline(-color)?|stroke|text-decoration-color|column-rule)$/;

// El fons de la mateixa regla és prou fort perquè el text blanc s'hi quedi blanc?
function strongBackground(rule) {
  return rule.nodes.some((d) => {
    if (d.type !== "decl" || !/^background(-color|-image)?$/.test(d.prop)) return false;
    if (/^var\(--(accent|accent-hover|red|green|amber)\)/.test(d.value) || /gradient\([^;]*var\(--accent\)/.test(d.value)) return true;
    if (/color-mix/.test(d.value)) return false;
    return [...d.value.matchAll(TOKEN)].some((m) => { const [L, C, , a] = parse(m); return a >= 0.5 && ((C >= 0.09 && L < 0.78) || (L < 0.02)); });
  });
}
const accentBackground = (rule) => rule.nodes.some((d) => d.type === "decl" && BG.test(d.prop) && /^var\(--accent(-hover)?\)$/.test(d.value.trim()));

module.exports = () => ({
  postcssPlugin: "mode-clar",
  Once(root, { result }) {
    const file = root.source?.input?.file || "";
    if (!/[\\/]style\.css$/.test(file)) return;
    // Si es toca aquest fitxer, el full d'estil s'ha de tornar a fer (si no,
    // Next serviria el que té guardat).
    result.messages.push({ type: "dependency", plugin: "mode-clar", file: __filename, parent: file });
    root.walkRules((rule) => {
      if (rule.parent.type === "atrule" && /keyframes$/.test(rule.parent.name)) return;
      if (/data-theme|:root|^html|^\*/.test(rule.selector) || SKIP.test(rule.selector)) return;
      if (rule.nodes.some((x) => x.type === "comment" && x.text === "sempre-fosc")) return;

      const strong = WHITE_TEXT.test(rule.selector) || strongBackground(rule);
      const clip = rule.nodes.some((d) => /background-clip$/.test(d.prop || "") && d.value === "text");
      const card = rule.nodes.some((d) => d.type === "decl" && /^border/.test(d.prop) && /oklch\(1 0 0 \/|var\(--border/.test(d.value));
      const made = [];
      for (const d of rule.nodes) {
        if (d.type !== "decl") continue;
        const p = d.prop.toLowerCase();
        let v = null;
        if (p === "color" || p === "fill" || p === "caret-color") {
          if (p === "fill") v = convert(d.value, (c) => (c[0] < 0.4 ? surface(c) : c[1] < 0.05 ? text(c) : null));
          else if (accentBackground(rule) || ON_ACCENT.test(rule.selector)) v = convert(d.value, (c) => (c[0] < 0.35 ? "oklch(1 0 0)" : null));
          else if (!strong) v = convert(d.value, text);
        } else if (BG.test(p)) v = convert(d.value, clip ? text : (c) => surface(c, card));
        else if (LINE.test(p)) v = convert(d.value, line);
        else if (p === "box-shadow" || /filter$/.test(p)) v = convert(d.value, shadow);
        else if (p === "text-shadow") v = strong ? null : "none";
        else if (p === "color-scheme" && d.value === "dark") v = "light";
        else if (p.startsWith("--")) v = /bg|dark/.test(p) ? convert(d.value, (c) => surface(c)) : null;
        // Una abreviatura repetida esborraria les propietats soltes que la
        // regla posa després (background-size, border-radius…): es repeteixen.
        if (v === null && made.length) {
          const fam = p.replace(/^-webkit-/, "").split("-")[0];
          if (["background", "border", "outline"].includes(fam) && made.some((m) => m.prop === fam || (m.prop.startsWith(fam) && p.startsWith(m.prop)))) v = d.value;
        }
        if (v !== null) made.push(d.clone({ value: v }));
      }
      if (!made.length) return;
      const light = rule.clone({ selectors: rule.selectors.map((s) => `${LIGHT} ${s}`) });
      light.removeAll();
      light.append(made);
      rule.after(light);
    });
  },
});
module.exports.postcss = true;
