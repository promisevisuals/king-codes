/**
 * Make sense of a scanned barcode: its type, whether the check digit is valid, which GS1 country
 * the number was issued in, and public product details (Open Food Facts family, Open Library for books).
 */

const FORMAT_NAMES: Record<string, string> = {
  ean_13: "EAN-13",
  ean_8: "EAN-8",
  upc_a: "UPC-A",
  upc_e: "UPC-E",
  code_128: "Code 128",
  code_39: "Code 39",
  code_93: "Code 93",
  itf: "ITF",
  codabar: "Codabar",
  data_matrix: "Data Matrix",
  pdf417: "PDF417",
  qr_code: "QR code",
  aztec: "Aztec",
};

export function formatName(format: string) {
  return FORMAT_NAMES[format] ?? format.replace(/_/g, " ").toUpperCase();
}

export function isLinearBarcode(format: string) {
  return format !== "qr_code" && format !== "history" && format !== "aztec";
}

/** Retail product numbers (GTIN-8/12/13/14). */
export function isProductNumber(value: string) {
  return /^\d{8}$|^\d{12,14}$/.test(value);
}

/** GS1 mod-10 check digit, used by EAN, UPC and ITF-14. */
export function checkDigitValid(value: string): boolean | null {
  if (!/^\d{8}$|^\d{12,14}$/.test(value)) return null;
  const digits = value.split("").map(Number);
  const check = digits.pop()!;
  let sum = 0;
  digits.reverse().forEach((d, i) => {
    sum += d * (i % 2 === 0 ? 3 : 1);
  });
  return (10 - (sum % 10)) % 10 === check;
}

/** Turn UPC-A (12 digits) into its EAN-13 form so lookups find it either way. */
export function toEan13(value: string) {
  return value.length === 12 ? `0${value}` : value;
}

export function isBookNumber(value: string) {
  return /^97[89]\d{10}$/.test(value);
}

type Range = [number, number, string];
// GS1 prefixes (first 3 digits of an EAN-13). This is where the company registered the number,
// not necessarily where the product was made.
const GS1: Range[] = [
  [0, 19, "United States & Canada"], [20, 29, "In-store number (set by the shop)"], [30, 39, "United States (medicines)"],
  [40, 49, "In-store number (set by the shop)"], [50, 59, "Coupon"], [60, 139, "United States & Canada"],
  [200, 299, "In-store number (set by the shop)"], [300, 379, "France & Monaco"], [380, 380, "Bulgaria"], [383, 383, "Slovenia"],
  [385, 385, "Croatia"], [387, 387, "Bosnia and Herzegovina"], [389, 389, "Montenegro"], [400, 440, "Germany"],
  [450, 459, "Japan"], [460, 469, "Russia"], [470, 470, "Kyrgyzstan"], [471, 471, "Taiwan"], [474, 474, "Estonia"],
  [475, 475, "Latvia"], [476, 476, "Azerbaijan"], [477, 477, "Lithuania"], [478, 478, "Uzbekistan"], [479, 479, "Sri Lanka"],
  [480, 480, "Philippines"], [481, 481, "Belarus"], [482, 482, "Ukraine"], [484, 484, "Moldova"], [485, 485, "Armenia"],
  [486, 486, "Georgia"], [487, 487, "Kazakhstan"], [489, 489, "Hong Kong"], [490, 499, "Japan"], [500, 509, "United Kingdom"],
  [520, 521, "Greece"], [528, 528, "Lebanon"], [529, 529, "Cyprus"], [530, 530, "Albania"], [531, 531, "North Macedonia"],
  [535, 535, "Malta"], [539, 539, "Ireland"], [540, 549, "Belgium & Luxembourg"], [560, 560, "Portugal"], [569, 569, "Iceland"],
  [570, 579, "Denmark"], [590, 590, "Poland"], [594, 594, "Romania"], [599, 599, "Hungary"], [600, 601, "South Africa"],
  [603, 603, "Ghana"], [604, 604, "Senegal"], [608, 608, "Bahrain"], [609, 609, "Mauritius"], [611, 611, "Morocco"],
  [613, 613, "Algeria"], [615, 615, "Nigeria"], [616, 616, "Kenya"], [617, 617, "Cameroon"], [618, 618, "Côte d'Ivoire"],
  [619, 619, "Tunisia"], [620, 620, "Tanzania"], [621, 621, "Syria"], [622, 622, "Egypt"], [623, 623, "Brunei"],
  [624, 624, "Libya"], [625, 625, "Jordan"], [626, 626, "Iran"], [627, 627, "Kuwait"], [628, 628, "Saudi Arabia"],
  [629, 629, "United Arab Emirates"], [630, 630, "Qatar"], [631, 631, "Namibia"], [640, 649, "Finland"], [690, 699, "China"],
  [700, 709, "Norway"], [729, 729, "Israel"], [730, 739, "Sweden"], [740, 740, "Guatemala"], [741, 741, "El Salvador"],
  [742, 742, "Honduras"], [743, 743, "Nicaragua"], [744, 744, "Costa Rica"], [745, 745, "Panama"], [746, 746, "Dominican Republic"],
  [750, 750, "Mexico"], [754, 755, "Canada"], [759, 759, "Venezuela"], [760, 769, "Switzerland"], [770, 771, "Colombia"],
  [773, 773, "Uruguay"], [775, 775, "Peru"], [777, 777, "Bolivia"], [778, 779, "Argentina"], [780, 780, "Chile"],
  [784, 784, "Paraguay"], [786, 786, "Ecuador"], [789, 790, "Brazil"], [800, 839, "Italy"], [840, 849, "Spain"],
  [850, 850, "Cuba"], [858, 858, "Slovakia"], [859, 859, "Czechia"], [860, 860, "Serbia"], [865, 865, "Mongolia"],
  [867, 867, "North Korea"], [868, 869, "Türkiye"], [870, 879, "Netherlands"], [880, 880, "South Korea"], [883, 883, "Myanmar"],
  [884, 884, "Cambodia"], [885, 885, "Thailand"], [888, 888, "Singapore"], [890, 890, "India"], [893, 893, "Vietnam"],
  [896, 896, "Pakistan"], [899, 899, "Indonesia"], [900, 919, "Austria"], [930, 939, "Australia"], [940, 949, "New Zealand"],
  [950, 950, "GS1 Global Office"], [955, 955, "Malaysia"], [958, 958, "Macau"], [977, 977, "Magazine or newspaper (ISSN)"],
  [978, 979, "Book (ISBN)"], [980, 980, "Refund receipt"], [981, 984, "Coupon"], [990, 999, "Coupon"],
];

export function gs1Origin(value: string): string | null {
  if (!/^\d{8}$|^\d{12,14}$/.test(value)) return null;
  if (value.length === 8) return null; // EAN-8 prefixes are assigned differently
  const ean = value.length === 14 ? value.slice(1) : toEan13(value);
  const prefix = Number(ean.slice(0, 3));
  return GS1.find(([a, b]) => prefix >= a && prefix <= b)?.[2] ?? null;
}

export type ProductInfo = {
  name: string;
  brand?: string;
  image?: string;
  details: string[];
  source: string;
  url: string;
};

async function getJson<T>(url: string, ms = 7000): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

type OffResponse = {
  status?: number;
  product?: {
    product_name?: string;
    product_name_en?: string;
    generic_name?: string;
    brands?: string;
    quantity?: string;
    categories?: string;
    countries?: string;
    image_front_small_url?: string;
    image_url?: string;
    nutriscore_grade?: string;
  };
};

const OFF_SITES: [string, string][] = [
  ["world.openfoodfacts.org", "Open Food Facts"],
  ["world.openbeautyfacts.org", "Open Beauty Facts"],
  ["world.openproductsfacts.org", "Open Products Facts"],
];

async function lookupOff(code: string): Promise<ProductInfo | null> {
  const fields = "product_name,product_name_en,generic_name,brands,quantity,categories,countries,image_front_small_url,image_url,nutriscore_grade";
  for (const [host, label] of OFF_SITES) {
    const data = await getJson<OffResponse>(`https://${host}/api/v2/product/${code}.json?fields=${fields}`);
    const p = data?.status === 1 ? data.product : null;
    const name = p?.product_name || p?.product_name_en || p?.generic_name;
    if (p && name) {
      const details = [
        p.quantity ? `Size: ${p.quantity}` : "",
        p.categories ? `Category: ${p.categories.split(",").slice(-2).map((c) => c.trim()).join(", ")}` : "",
        p.countries ? `Sold in: ${p.countries.split(",").slice(0, 4).map((c) => c.replace(/^en:/, "").trim()).join(", ")}` : "",
        p.nutriscore_grade && /^[a-e]$/.test(p.nutriscore_grade) ? `Nutri-Score: ${p.nutriscore_grade.toUpperCase()}` : "",
      ].filter(Boolean);
      return { name, brand: p.brands?.split(",")[0]?.trim(), image: p.image_front_small_url || p.image_url, details, source: label, url: `https://${host}/product/${code}` };
    }
  }
  return null;
}

type OlBook = { title?: string; subtitle?: string; publishers?: string[]; publish_date?: string; number_of_pages?: number; covers?: number[]; authors?: { key: string }[] };

async function lookupBook(isbn: string): Promise<ProductInfo | null> {
  const book = await getJson<OlBook>(`https://openlibrary.org/isbn/${isbn}.json`);
  if (!book?.title) return null;
  let author = "";
  if (book.authors?.[0]?.key) {
    const a = await getJson<{ name?: string }>(`https://openlibrary.org${book.authors[0].key}.json`, 4000);
    author = a?.name ?? "";
  }
  return {
    name: book.subtitle ? `${book.title}: ${book.subtitle}` : book.title,
    brand: author || undefined,
    image: book.covers?.[0] ? `https://covers.openlibrary.org/b/id/${book.covers[0]}-M.jpg` : undefined,
    details: [
      book.publishers?.[0] ? `Publisher: ${book.publishers[0]}` : "",
      book.publish_date ? `Published: ${book.publish_date}` : "",
      book.number_of_pages ? `${book.number_of_pages} pages` : "",
    ].filter(Boolean),
    source: "Open Library",
    url: `https://openlibrary.org/isbn/${isbn}`,
  };
}

const memo = new Map<string, Promise<ProductInfo | null>>();

/** Public product details for a retail barcode, or null when no open database knows it. */
export function lookupProduct(value: string): Promise<ProductInfo | null> {
  if (!isProductNumber(value)) return Promise.resolve(null);
  const code = toEan13(value);
  if (!memo.has(code)) memo.set(code, isBookNumber(code) ? lookupBook(code) : lookupOff(code));
  return memo.get(code)!;
}
