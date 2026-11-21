/** The small "Made with King Codes" line added under codes made on the Free plan. */

export const ATTRIBUTION_TEXT = "Made with King Codes · kingcodes.promisevisuals.com";

type Svg = { svg: string; width: number; height: number };

const f = (n: number) => Math.round(n * 100) / 100;

/**
 * Wraps a rendered code in a slightly taller SVG with a quiet line of text underneath.
 * The code itself is untouched (it keeps its own quiet zone), so scanning is unaffected.
 */
export function withAttribution<T extends Svg>(rendered: T, opts: { background?: string | null; color?: string } = {}): T {
  const { svg, width, height } = rendered;
  const chars = ATTRIBUTION_TEXT.length;
  // Roughly 3.5% of the width, but never wider than the code.
  const size = Math.max(6, Math.min(width * 0.045, (width * 0.8) / (chars * 0.53)));
  const band = size * 2.4;
  const total = height + band;
  const bg = opts.background;
  const color = opts.color ?? "#6B6475";
  const inner = svg.replace(/^<\?xml[^>]*>\s*/, "");
  const out =
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${f(width)} ${f(total)}" width="${f(width)}" height="${f(total)}">` +
    (bg ? `<rect x="0" y="${f(height - 0.5)}" width="${f(width)}" height="${f(band + 0.5)}" fill="${bg}"/>` : "") +
    nested(inner, width, height) +
    `<text x="${f(width / 2)}" y="${f(height + band / 2)}" fill="${color}" font-family="Arial, Helvetica, sans-serif" font-weight="600" font-size="${f(size)}" text-anchor="middle" dominant-baseline="central">${ATTRIBUTION_TEXT}</text>` +
    `</svg>`;
  return { ...rendered, svg: out, height: total };
}

/** Re-sizes the original root <svg> so it can sit inside the taller one at the top. */
function nested(svg: string, width: number, height: number) {
  const open = /^<svg\b[^>]*>/.exec(svg)?.[0];
  if (!open) return svg;
  const tag = open.replace(/\s(width|height|x|y)="[^"]*"/g, "").replace(/^<svg/, `<svg x="0" y="0" width="${f(width)}" height="${f(height)}"`);
  return tag + svg.slice(open.length);
}
