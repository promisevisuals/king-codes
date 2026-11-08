import JsBarcode from "jsbarcode";
import { toDataURL } from "qrcode";
import { barcodeBlockReason } from "@/lib/code-limits";

const QR_TOO_LONG = "This message is too long for a QR code. Shorten it.";
const BARCODE_FAILED = "Could not make a barcode from this text.";

export async function makeQr(text: string): Promise<string> {
  try {
    return await toDataURL(text, {
      errorCorrectionLevel: "M",
      margin: 4,
      width: 512,
      color: { dark: "#000000", light: "#ffffff" },
    });
  } catch {
    throw new Error(QR_TOO_LONG);
  }
}

export async function makeQrWithLogo(text: string, logoDataUrl: string): Promise<string> {
  const base = await makeQr(text);
  const image = new Image();
  image.src = logoDataUrl;
  await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error("Could not read the selected logo."));});
  const canvas=document.createElement("canvas"); canvas.width=512; canvas.height=512;
  const ctx=canvas.getContext("2d"); if(!ctx) throw new Error("Logo QR rendering is unavailable.");
  const qr=new Image(); qr.src=base;
  await new Promise<void>((resolve,reject)=>{qr.onload=()=>resolve();qr.onerror=()=>reject(new Error("Could not render QR code."));});
  ctx.drawImage(qr,0,0,512,512);
  const size=104, x=(512-size)/2, y=(512-size)/2, pad=10;
  ctx.fillStyle="#ffffff"; ctx.beginPath(); ctx.roundRect(x-pad,y-pad,size+pad*2,size+pad*2,14); ctx.fill();
  const scale=Math.min(size/image.width,size/image.height);
  const w=image.width*scale,h=image.height*scale;
  ctx.drawImage(image,x+(size-w)/2,y+(size-h)/2,w,h);
  return canvas.toDataURL("image/png");
}

export function makeBarcode(text: string, showText: boolean): string {
  const blocked = barcodeBlockReason(text);
  if (blocked) throw new Error(blocked);
  const canvas = document.createElement("canvas");
  try {
    JsBarcode(canvas, text, {
      format: "CODE128",
      width: 3,
      height: 120,
      margin: 16,
      displayValue: showText,
      font: "Source Sans 3, sans-serif",
      fontSize: 18,
      textMargin: 8,
      background: "#ffffff",
      lineColor: "#000000",
    });
  } catch {
    throw new Error(BARCODE_FAILED);
  }
  return canvas.toDataURL("image/png");
}
