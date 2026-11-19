/** Coarse, privacy-friendly device label from a user-agent string. */
export function deviceLabel(ua: string) {
  if (/iPad/i.test(ua)) return "iPad";
  if (/iPhone|iPod/i.test(ua)) return "iPhone";
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? "Android phone" : "Android tablet";
  if (/Windows/i.test(ua)) return "Windows computer";
  if (/Macintosh|Mac OS X/i.test(ua)) return "Mac";
  if (/Linux|CrOS/i.test(ua)) return "Linux / Chromebook";
  return "Other";
}

export function isPreviewBot(ua: string) {
  return /bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram|slack|discord|twitter|linkedin|skype|embedly|vercel-screenshot/i.test(ua);
}
