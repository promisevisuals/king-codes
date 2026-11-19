/** Rasterise and export codes: PNG, JPEG, SVG and a single-page PDF, all in the browser. */

export function svgToDataUrl(svg: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not draw this code."));
    image.src = src;
  });
}

export async function svgToCanvas(svg: string, width: number, height: number, targetWidth: number, background?: string) {
  const image = await loadImage(svgToDataUrl(svg));
  const scale = targetWidth / width;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image export is not supported in this browser.");
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function svgToPng(svg: string, width: number, height: number, targetWidth = 1024) {
  return (await svgToCanvas(svg, width, height, targetWidth)).toDataURL("image/png");
}

export function downloadDataUrl(dataUrl: string, name: string) {
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function downloadText(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  downloadDataUrl(url, name);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function dataUrlToBlob(dataUrl: string) {
  return (await fetch(dataUrl)).blob();
}

export async function copyImage(dataUrl: string) {
  const blob = await dataUrlToBlob(dataUrl);
  if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error("copy-unsupported");
  await navigator.clipboard.write([new ClipboardItem({ [blob.type || "image/png"]: blob })]);
}

export async function shareImage(dataUrl: string, name: string, title = "King Codes") {
  const blob = await dataUrlToBlob(dataUrl);
  const file = new File([blob], name, { type: blob.type || "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title });
    return true;
  }
  return false;
}

export function safeFileName(label: string, ext: string) {
  const base = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "king-code";
  return `${base}.${ext}`;
}

/* ---------- PDF (A4, one centred image, optional caption) ---------- */

function bytesFromString(value: string) {
  const out = new Uint8Array(value.length);
  for (let i = 0; i < value.length; i++) out[i] = value.charCodeAt(i) & 0xff;
  return out;
}

function pdfText(value: string) {
  // Helvetica (WinAnsi) only: keep printable ASCII, escape PDF string syntax.
  return value.replace(/[·•–—]/g, "-").replace(/[^\x20-\x7E]/g, "").replace(/([\\()])/g, "\\$1");
}

export async function svgToPdf(svg: string, width: number, height: number, caption = "") {
  const canvas = await svgToCanvas(svg, width, height, 1400, "#FFFFFF");
  const jpeg = canvas.toDataURL("image/jpeg", 0.95);
  const imageBytes = bytesFromString(atob(jpeg.split(",")[1]));
  return URL.createObjectURL(buildPdf(imageBytes, canvas.width, canvas.height, caption));
}

/** Single A4 page with a centred JPEG and an optional caption. Pure, so it can be tested outside a browser. */
export function buildPdf(imageBytes: Uint8Array, imgW: number, imgH: number, caption = "") {
  const pageW = 595.28;
  const pageH = 841.89;
  const drawW = Math.min(400, pageW - 120);
  const drawH = (drawW * imgH) / imgW;
  const x = (pageW - drawW) / 2;
  const y = (pageH - drawH) / 2 + (caption ? 20 : 0);
  const text = pdfText(caption.slice(0, 80));
  const textWidth = text.length * 14 * 0.5;
  let content = `q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`;
  if (text) {
    content += `\nBT /F1 14 Tf 0.09 0.07 0.12 rg ${((pageW - textWidth) / 2).toFixed(2)} ${(y - 36).toFixed(2)} Td (${text}) Tj ET`;
  }

  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (chunk: Uint8Array | string) => {
    const bytes = typeof chunk === "string" ? bytesFromString(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const obj = (body: () => void) => {
    offsets.push(length);
    push(`${offsets.length} 0 obj\n`);
    body();
    push("\nendobj\n");
  };

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  obj(() => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(() => push("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"));
  obj(() =>
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> /Font << /F1 6 0 R >> >> /Contents 5 0 R >>`,
    ),
  );
  obj(() => {
    push(
      `<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imageBytes.length} >>\nstream\n`,
    );
    push(imageBytes);
    push("\nendstream");
  });
  obj(() => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
  obj(() => push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"));

  const xrefAt = length;
  push(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  offsets.forEach((offset) => push(`${String(offset).padStart(10, "0")} 00000 n \n`));
  push(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`);

  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}

export function printImage(dataUrl: string, caption = "") {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }
  const safeCaption = caption.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] || c);
  doc.open();
  doc.write(
    `<!doctype html><html><head><title>King Codes</title><style>@page{size:A4;margin:14mm}html,body{margin:0;height:100%}body{display:flex;flex-direction:column;align-items:center;justify-content:center;font:600 16px Arial,sans-serif;color:#17131f}img{display:block;width:120mm;max-width:100%;height:auto}p{margin-top:8mm}</style></head><body><img alt="" src="${dataUrl}">${safeCaption ? `<p>${safeCaption}</p>` : ""}</body></html>`,
  );
  doc.close();
  const image = doc.querySelector("img");
  const go = () => {
    win.focus();
    win.print();
    window.setTimeout(() => frame.remove(), 1500);
  };
  if (image?.complete) go();
  else image?.addEventListener("load", go);
}

/** Read an uploaded logo and shrink it so saved designs stay small. */
export async function readLogo(file: File, max = 256): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file (PNG, JPG, SVG or WebP).");
  if (file.size > 5 * 1024 * 1024) throw new Error("Choose an image under 5 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const scale = Math.min(1, max / Math.max(image.naturalWidth || max, image.naturalHeight || max));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((image.naturalWidth || max) * scale));
    canvas.height = Math.max(1, Math.round((image.naturalHeight || max) * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Image processing is unavailable in this browser.");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}
