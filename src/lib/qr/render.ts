import { create } from "qrcode";
import { effectiveEcc, type QrDesign } from "./design";

const U = 10; // SVG units per module
let seq = 0;
const FRAME_FONT = "Arial, Helvetica, sans-serif";

export class QrTooLongError extends Error {
  constructor() {
    super("This content is too long for a QR code. Shorten it, or use a dynamic QR that points to a link.");
  }
}

type Matrix = { size: number; get: (r: number, c: number) => boolean };

export function qrMatrix(text: string, ecc: QrDesign["ecc"]): Matrix {
  try {
    const qr = create(text, { errorCorrectionLevel: ecc });
    const m = qr.modules as unknown as { size: number; get: (r: number, c: number) => number | boolean };
    return { size: m.size, get: (r, c) => Boolean(m.get(r, c)) };
  } catch {
    throw new QrTooLongError();
  }
}

const f = (n: number) => Math.round(n * 100) / 100;

/** Rounded rectangle path with per-corner radii [tl, tr, br, bl]. */
function rrect(x: number, y: number, w: number, h: number, [tl, tr, br, bl]: number[]) {
  return (
    `M${f(x + tl)} ${f(y)}H${f(x + w - tr)}` +
    (tr ? `A${f(tr)} ${f(tr)} 0 0 1 ${f(x + w)} ${f(y + tr)}` : "") +
    `V${f(y + h - br)}` +
    (br ? `A${f(br)} ${f(br)} 0 0 1 ${f(x + w - br)} ${f(y + h)}` : "") +
    `H${f(x + bl)}` +
    (bl ? `A${f(bl)} ${f(bl)} 0 0 1 ${f(x)} ${f(y + h - bl)}` : "") +
    `V${f(y + tl)}` +
    (tl ? `A${f(tl)} ${f(tl)} 0 0 1 ${f(x + tl)} ${f(y)}` : "") +
    "Z"
  );
}

function circle(cx: number, cy: number, r: number) {
  return `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
}

function isEye(r: number, c: number, n: number) {
  return (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
}

function eyePaths(x: number, y: number, style: QrDesign["eye"]) {
  const s = 7 * U;
  switch (style) {
    case "circle":
      return {
        outer: circle(x + s / 2, y + s / 2, s / 2) + circle(x + s / 2, y + s / 2, s / 2 - U),
        inner: circle(x + s / 2, y + s / 2, 1.5 * U),
      };
    case "rounded":
      return {
        // Gentle radii keep the 1:1:3:1:1 finder ratio that strict scanners look for.
        outer: rrect(x, y, s, s, [1.2 * U, 1.2 * U, 1.2 * U, 1.2 * U]) + rrect(x + U, y + U, s - 2 * U, s - 2 * U, [0.7 * U, 0.7 * U, 0.7 * U, 0.7 * U]),
        inner: rrect(x + 2 * U, y + 2 * U, 3 * U, 3 * U, [0.7 * U, 0.7 * U, 0.7 * U, 0.7 * U]),
      };
    case "leaf":
      return {
        outer: rrect(x, y, s, s, [3 * U, 0.4 * U, 3 * U, 0.4 * U]) + rrect(x + U, y + U, s - 2 * U, s - 2 * U, [2 * U, 0.2 * U, 2 * U, 0.2 * U]),
        inner: rrect(x + 2 * U, y + 2 * U, 3 * U, 3 * U, [1.4 * U, 0.2 * U, 1.4 * U, 0.2 * U]),
      };
    default:
      return {
        outer: rrect(x, y, s, s, [0, 0, 0, 0]) + rrect(x + U, y + U, s - 2 * U, s - 2 * U, [0, 0, 0, 0]),
        inner: rrect(x + 2 * U, y + 2 * U, 3 * U, 3 * U, [0, 0, 0, 0]),
      };
  }
}

function escapeXml(value: string) {
  return value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[ch] || ch);
}

export type RenderResult = { svg: string; width: number; height: number; modules: number };

export function renderQrSvg(text: string, design: QrDesign): RenderResult {
  const m = qrMatrix(text, effectiveEcc(design));
  const n = m.size;
  const margin = Math.max(0, Math.min(8, design.margin));
  const qrPx = (n + margin * 2) * U;

  // Logo hole, in modules, centred and kept away from timing/eye patterns.
  let hole: { r0: number; r1: number; c0: number; c1: number } | null = null;
  if (design.logo) {
    let span = Math.round(n * Math.min(0.3, Math.max(0.12, design.logoSize)));
    if (span % 2 !== n % 2) span += 1;
    const start = (n - span) / 2;
    hole = { r0: start, r1: start + span - 1, c0: start, c1: start + span - 1 };
  }
  const inHole = (r: number, c: number) => !!hole && r >= hole.r0 && r <= hole.r1 && c >= hole.c0 && c <= hole.c1;
  const on = (r: number, c: number) => r >= 0 && c >= 0 && r < n && c < n && m.get(r, c) && !isEye(r, c, n) && !inHole(r, c);

  let body = "";
  const ox = margin * U;
  const oy = margin * U;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!on(r, c)) continue;
      const x = ox + c * U;
      const y = oy + r * U;
      switch (design.dot) {
        case "dots":
          body += circle(x + U / 2, y + U / 2, U * 0.45);
          break;
        case "diamond":
          body += `M${x + U / 2} ${y}L${x + U} ${y + U / 2}L${x + U / 2} ${y + U}L${x} ${y + U / 2}Z`;
          break;
        case "rounded": {
          const t = !on(r - 1, c);
          const b = !on(r + 1, c);
          const l = !on(r, c - 1);
          const rr = !on(r, c + 1);
          const R = U / 2;
          body += rrect(x, y, U, U, [t && l ? R : 0, t && rr ? R : 0, b && rr ? R : 0, b && l ? R : 0]);
          break;
        }
        case "classy": {
          const t = !on(r - 1, c);
          const b = !on(r + 1, c);
          const l = !on(r, c - 1);
          const rr = !on(r, c + 1);
          const R = U * 0.6;
          body += rrect(x, y, U, U, [t && l ? R : 0, 0, b && rr ? R : 0, 0]);
          break;
        }
        default:
          // Slight overlap prevents hairline seams when scaled.
          body += `M${x} ${y}h${U + 0.05}v${U + 0.05}h${-(U + 0.05)}Z`;
      }
    }
  }

  let outer = "";
  let inner = "";
  for (const [r, c] of [
    [0, 0],
    [0, n - 7],
    [n - 7, 0],
  ]) {
    const p = eyePaths(ox + c * U, oy + r * U, design.eye);
    outer += p.outer;
    inner += p.inner;
  }

  const defs: string[] = [];
  let fill = design.fg;
  if (design.gradient) {
    const a = (design.gradient.angle * Math.PI) / 180;
    const cx = qrPx / 2;
    const half = qrPx / 2;
    const dx = Math.cos(a) * half;
    const dy = Math.sin(a) * half;
    const gid = `kcg${(++seq).toString(36)}`;
    defs.push(
      `<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${f(cx - dx)}" y1="${f(cx - dy)}" x2="${f(cx + dx)}" y2="${f(cx + dy)}"><stop offset="0" stop-color="${design.fg}"/><stop offset="1" stop-color="${design.gradient.to}"/></linearGradient>`,
    );
    fill = `url(#${gid})`;
  }
  const eyeFill = design.eyeColor || fill;

  let logo = "";
  if (design.logo && hole) {
    const span = (hole.r1 - hole.r0 + 1) * U;
    const x = ox + hole.c0 * U;
    const y = oy + hole.r0 * U;
    const pad = U * 0.6;
    if (design.logoPlate) {
      logo += `<path d="${rrect(x + pad / 2, y + pad / 2, span - pad, span - pad, [U * 1.4, U * 1.4, U * 1.4, U * 1.4])}" fill="${design.transparent ? "#FFFFFF" : design.bg}"/>`;
    }
    const inset = design.logoPlate ? U * 1.0 : U * 0.4;
    logo += `<image href="${design.logo}" x="${f(x + inset)}" y="${f(y + inset)}" width="${f(span - inset * 2)}" height="${f(span - inset * 2)}" preserveAspectRatio="xMidYMid meet"/>`;
  }

  const qrGroup =
    (design.transparent ? "" : `<rect width="${qrPx}" height="${qrPx}" fill="${design.bg}"/>`) +
    `<path d="${body}" fill="${fill}"/>` +
    `<path d="${outer}" fill="${eyeFill}" fill-rule="evenodd"/>` +
    `<path d="${inner}" fill="${eyeFill}"/>` +
    logo;

  // Frames
  let width = qrPx;
  let height = qrPx;
  let content = qrGroup;
  const label = escapeXml((design.frameText || "Scan me").slice(0, 28));
  if (design.frame === "label-bottom" || design.frame === "label-top") {
    const border = U * 1.6;
    const bar = U * 6.5;
    width = qrPx + border * 2;
    height = qrPx + border * 2 + bar;
    const top = design.frame === "label-top";
    const qrY = top ? border + bar : border;
    const textY = top ? border + bar / 2 : border + qrPx + bar / 2 + border / 2;
    content =
      `<path d="${rrect(0, 0, width, height, [U * 3, U * 3, U * 3, U * 3])}" fill="${design.frameColor}"/>` +
      `<path d="${rrect(border, qrY, qrPx, qrPx, [U * 1.6, U * 1.6, U * 1.6, U * 1.6])}" fill="${design.transparent ? "#FFFFFF" : design.bg}"/>` +
      `<g transform="translate(${border} ${qrY})">${qrGroup}</g>` +
      `<text x="${width / 2}" y="${textY}" fill="${design.frameTextColor}" font-family="${FRAME_FONT}" font-weight="700" font-size="${U * 3.4}" text-anchor="middle" dominant-baseline="central" letter-spacing="1">${label}</text>`;
  } else if (design.frame === "badge") {
    const gap = U * 2;
    const pillH = U * 6;
    const pillW = Math.min(qrPx * 0.92, Math.max(qrPx * 0.5, label.length * U * 2.2 + U * 6));
    width = qrPx;
    height = qrPx + gap + pillH;
    content =
      `<g>${qrGroup}</g>` +
      `<path d="${rrect((qrPx - pillW) / 2, qrPx + gap, pillW, pillH, [pillH / 2, pillH / 2, pillH / 2, pillH / 2])}" fill="${design.frameColor}"/>` +
      `<text x="${qrPx / 2}" y="${qrPx + gap + pillH / 2}" fill="${design.frameTextColor}" font-family="${FRAME_FONT}" font-weight="700" font-size="${U * 3}" text-anchor="middle" dominant-baseline="central">${label}</text>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${f(width)} ${f(height)}" width="${f(width)}" height="${f(height)}" shape-rendering="geometricPrecision">${defs.length ? `<defs>${defs.join("")}</defs>` : ""}${content}</svg>`;
  return { svg, width, height, modules: n };
}
