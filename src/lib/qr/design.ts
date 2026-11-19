export type DotStyle = "square" | "rounded" | "dots" | "classy" | "diamond";
export type EyeStyle = "square" | "rounded" | "circle" | "leaf";
export type FrameStyle = "none" | "label-bottom" | "label-top" | "badge";
export type Ecc = "L" | "M" | "Q" | "H";

export type QrDesign = {
  fg: string;
  bg: string;
  transparent: boolean;
  gradient: { to: string; angle: number } | null;
  eyeColor: string | null;
  dot: DotStyle;
  eye: EyeStyle;
  logo: string | null;
  logoSize: number;
  logoPlate: boolean;
  frame: FrameStyle;
  frameText: string;
  frameColor: string;
  frameTextColor: string;
  margin: number;
  ecc: Ecc;
};

export const DEFAULT_DESIGN: QrDesign = {
  fg: "#17131F",
  bg: "#FFFFFF",
  transparent: false,
  gradient: null,
  eyeColor: null,
  dot: "square",
  eye: "square",
  logo: null,
  logoSize: 0.22,
  logoPlate: true,
  frame: "none",
  frameText: "Scan me",
  frameColor: "#17131F",
  frameTextColor: "#FFFFFF",
  margin: 3,
  ecc: "M",
};

export type Preset = { id: string; name: string; design: Partial<QrDesign> };

export const PRESETS: Preset[] = [
  { id: "classic", name: "Classic", design: {} },
  {
    id: "royal",
    name: "Royal",
    design: { fg: "#17131F", eyeColor: "#B8862A", dot: "rounded", eye: "rounded", frame: "label-bottom", frameColor: "#17131F", frameTextColor: "#F1CF72" },
  },
  {
    id: "gold",
    name: "Gold leaf",
    design: { fg: "#7A5C12", gradient: { to: "#17131F", angle: 135 }, dot: "dots", eye: "square", eyeColor: "#17131F" },
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    design: { fg: "#075E54", eyeColor: "#128C7E", dot: "rounded", eye: "rounded", frame: "badge", frameText: "Chat with us", frameColor: "#25D366", frameTextColor: "#062B17" },
  },
  {
    id: "ocean",
    name: "Lagoon",
    design: { fg: "#0B4F6C", gradient: { to: "#0E7490", angle: 45 }, dot: "classy", eye: "rounded" },
  },
  {
    id: "sunset",
    name: "Jollof",
    design: { fg: "#7A1A0E", gradient: { to: "#C2410C", angle: 90 }, dot: "dots", eye: "square", eyeColor: "#7A1A0E" },
  },
  {
    id: "emerald",
    name: "Naija green",
    design: { fg: "#006B3F", dot: "diamond", eye: "square", frame: "label-top", frameColor: "#006B3F", frameTextColor: "#FFFFFF" },
  },
];

export function withPreset(base: QrDesign, preset: Preset): QrDesign {
  return {
    ...DEFAULT_DESIGN,
    logo: base.logo,
    logoSize: base.logoSize,
    logoPlate: base.logoPlate,
    frameText: preset.design.frameText ?? base.frameText,
    ...preset.design,
  };
}

/** Logos cover modules, so raise error correction to keep the code readable. */
export function effectiveEcc(design: QrDesign): Ecc {
  if (design.logo) return "H";
  return design.ecc;
}

/* ---------- colour maths for the scan-safety check ---------- */

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

export function luminance(hex: string) {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string) {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export type DesignWarning = { level: "error" | "warn"; text: string };

export function designWarnings(design: QrDesign): DesignWarning[] {
  const out: DesignWarning[] = [];
  const bg = design.transparent ? "#FFFFFF" : design.bg;
  const darkest = design.gradient
    ? [design.fg, design.gradient.to].sort((x, y) => luminance(y) - luminance(x))[0]
    : design.fg;
  const ratio = contrastRatio(darkest, bg);
  if (ratio < 3) out.push({ level: "error", text: "Colours are too close. Make the code darker or the background lighter." });
  else if (ratio < 4.5) out.push({ level: "warn", text: "Low contrast. Some older phones may struggle to scan this." });
  if (!design.transparent && luminance(design.fg) > luminance(design.bg)) {
    out.push({ level: "warn", text: "Light code on a dark background. Many scanners expect a dark code on a light background." });
  }
  if (design.logo && design.logoSize > 0.27) out.push({ level: "warn", text: "Large logo. Shrink it if the scan check fails." });
  if (design.transparent) out.push({ level: "warn", text: "Transparent background: only place this on a light surface." });
  return out;
}
