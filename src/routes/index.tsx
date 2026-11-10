import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Building2, Check, Copy, Crown, Download, Eye, EyeOff, LockKeyhole, Printer, ScanLine, Share2, ShieldCheck, Sparkles, Upload } from "lucide-react";
import { Toaster, toast } from "sonner";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { barcodeBlockReason, lengthLabel } from "@/lib/code-limits";
import { addEmployee, adminReviewPayment, adminGetOverview, adminSetSubscription, adminUpdateTicket, adminUpdateBilling, createSupportTicket, type KCAdminOverview, createOrganisation, createProtectedCode, createDynamicLink, updateDynamicLink, listDynamicLinks, getAnalytics, getAttendanceReport, getBillingConfig, getSession, getSubscription, listCodes, deleteCode, deleteAllCodes, listEmployees, listOrganisations, markAttendance, resolveProtectedCode, createProtectedBarcode, resolveProtectedBarcode, saveCode, signIn, signOut, signUp, verifySignupOtp, requestPasswordReset, updatePassword, listInventoryProducts, createInventoryProduct, adjustInventoryStock, type KCInventoryProduct, type KCBillingConfig, type KCDynamicLink, type KCEmployee, type KCOrganisation, type KCPaymentRequest, type KCSession, type SavedCode } from "@/lib/king-codes-api";

export const Route = createFileRoute("/")({ component: Home });

const DRAFT_KEY = "king-codes-draft";
const INSTALL_KEY = "king-codes-install";

type Mode = "qr" | "barcode";

type BulkQrItem = { label: string; payload: string; dataUrl: string };
function parseBulkCsv(source: string): { label: string; payload: string }[] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i=0;i<source.length;i++) {
    const ch=source[i];
    if (ch === '"') { if (quoted && source[i+1] === '"') { field += '"'; i++; } else quoted = !quoted; }
    else if (ch === "," && !quoted) { row.push(field.trim()); field=""; }
    else if ((ch === "\n" || ch === "\r") && !quoted) { if (field || row.length) { row.push(field.trim()); rows.push(row); } row=[]; field=""; if(ch==="\r" && source[i+1]==="\n")i++; }
    else field += ch;
  }
  if (field || row.length) { row.push(field.trim()); rows.push(row); }
  const first=rows[0]||[];
  const hasHeader=first.some(x=>/^(label|name|title)$/i.test(x)) && first.some(x=>/^(payload|value|url|content)$/i.test(x));
  const data=hasHeader?rows.slice(1):rows;
  const labelIndex=hasHeader?Math.max(0,first.findIndex(x=>/^(label|name|title)$/i.test(x))):0;
  const payloadIndex=hasHeader?Math.max(0,first.findIndex(x=>/^(payload|value|url|content)$/i.test(x))):1;
  return data.map((r,i)=>({label:(r[labelIndex]||`QR ${i+1}`).slice(0,80),payload:(r[payloadIndex]||"").trim()})).filter(x=>x.payload).slice(0,100);
}
function printBulkQr(items: BulkQrItem[]) {
  const frame=window.open("","_blank");
  if(!frame) throw new Error("Allow pop-ups to print your bulk QR sheet.");
  const cards=items.map(item=>`<article><img src="${item.dataUrl}" alt="QR"><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.payload)}</small></article>`).join("");
  frame.document.write(`<!doctype html><html><head><title>King Codes - Bulk QR Sheet</title><style>body{font:12px Arial,sans-serif;margin:16px}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}article{border:1px solid #ddd;border-radius:8px;padding:10px;display:flex;flex-direction:column;align-items:center;break-inside:avoid}img{width:150px;height:150px;object-fit:contain}strong{margin-top:6px}small{max-width:100%;overflow-wrap:anywhere;text-align:center;margin-top:4px}@media print{article{border:1px solid #aaa}}</style></head><body><h2>King Codes · Bulk QR Sheet</h2><div class="grid">${cards}</div><script>window.onload=()=>window.print()</script></body></html>`);
  frame.document.close();
}
function escapeHtml(value:string) { return value.replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]||ch)); }



type Draft = {
  message: string;
  mode: Mode;
  showText: boolean;
};

function readDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Draft>;
    return {
      message: typeof parsed.message === "string" ? parsed.message : "",
      mode: parsed.mode === "barcode" ? "barcode" : "qr",
      showText: parsed.showText === true,
    };
  } catch {
    return null;
  }
}

function localDateInput(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function fileName(mode: Mode): string {
  return mode === "qr" ? "message-qr.png" : "message-barcode.png";
}

function downloadCode(dataUrl: string, name: string) {
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

async function shareCode(dataUrl: string, name: string) {
  const blob = await (await fetch(dataUrl)).blob();
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: "King Codes" });
    return;
  }
  throw new Error("share-unavailable");
}

function printCode(dataUrl: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.title = "Print message code";
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(
    `<!doctype html><html><head><title>King Codes</title><style>@page{size:A4;margin:10mm}html,body{margin:0;min-height:277mm}body{display:flex;align-items:center;justify-content:center}img{display:block;width:100%;max-width:180mm;max-height:257mm;height:auto;object-fit:contain}</style></head><body><img alt="Message code" src="${dataUrl}"></body></html>`,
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

function installSteps(): string {
  const ua = navigator.userAgent || "";
  const isIOS =
    /iPhone|iPad|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (isIOS) {
    return "In Safari: tap the Share icon (the square with an arrow), scroll down, tap Add to Home Screen, then tap Add.";
  }
  if (/Android/.test(ua)) {
    return "In Chrome: tap the three dots at the top right, tap Add to Home screen, then tap Add.";
  }
  return "In Chrome or Edge: open the menu at the top right, then choose Install page or Add to Home screen.";
}

function isInstalled(): boolean {
  try {
    const standalone = window.matchMedia("(display-mode: standalone)").matches;
    const ios = (navigator as Navigator & { standalone?: boolean }).standalone === true;
    return standalone || ios;
  } catch {
    return false;
  }
}

function Home() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => {
        console.warn("King Codes offline support could not be enabled:", error);
      });
    }
  }, []);

  const [message, setMessage] = useState("");
  const [decodedQr, setDecodedQr] = useState("");
  const [decodeBusy, setDecodeBusy] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraFrameRef = useRef<number | null>(null);
  const [whatsappLink,setWhatsappLink]=useState("");
  const [whatsappMessage,setWhatsappMessage]=useState("");
  const [outputPayload,setOutputPayload] = useState<string | null>(null);
  const [protectOutput,setProtectOutput] = useState(false);
  const [mode, setMode] = useState<Mode>("qr");
  const [showText, setShowText] = useState(false);
  const [ready, setReady] = useState(false);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState("");
  const [canShare, setCanShare] = useState(false);
  const [upgradeFeature, setUpgradeFeature] = useState<string | null>(null);
  const [session, setSession] = useState<KCSession | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountMode, setAccountMode] = useState<"signin" | "signup">("signin");
  const [accountName, setAccountName] = useState("");
  const [accountEmail, setAccountEmail] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [recoveryToken, setRecoveryToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [generationRequested, setGenerationRequested] = useState(false);
  const [showSavedCodes, setShowSavedCodes] = useState(false);
  const [accountMessage, setAccountMessage] = useState("");
  const [otpPending, setOtpPending] = useState(false);
  const [signupOtp, setSignupOtp] = useState("");
  const [savedCodes, setSavedCodes] = useState<SavedCode[]>([]);
  const [saveLabel, setSaveLabel] = useState("My code");
  const [saving, setSaving] = useState(false);
  const [pinValue, setPinValue] = useState("");
  const [protectedCodeId, setProtectedCodeId] = useState("");
  const [scanPin, setScanPin] = useState("");
  const [scanResult, setScanResult] = useState("");
  const [scanLabel, setScanLabel] = useState("");
  const [barcodePinValue,setBarcodePinValue]=useState("");
  const [barcodeLookupId,setBarcodeLookupId]=useState("");
  const [barcodeLookupPin,setBarcodeLookupPin]=useState("");
  const [barcodeLookupResult,setBarcodeLookupResult]=useState("");
  const [barcodeLookupLabel,setBarcodeLookupLabel]=useState("");
  const [barcodeLookupError,setBarcodeLookupError]=useState("");
  const [organisations, setOrganisations] = useState<KCOrganisation[]>([]);
  const [selectedOrg, setSelectedOrg] = useState("");
  const [employees, setEmployees] = useState<KCEmployee[]>([]);
  const [orgName, setOrgName] = useState("");
  const [employeeName, setEmployeeName] = useState("");
  const [employeeCode, setEmployeeCode] = useState("");
  const [employeePhone, setEmployeePhone] = useState("");
  const [billingConfig, setBillingConfig] = useState<KCBillingConfig | null>(null);
  const [billingPeriod, setBillingPeriod] = useState<"monthly" | "yearly">("monthly");
  const [billingMessage, setBillingMessage] = useState("");
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [activePlan, setActivePlan] = useState("free");
  const [analytics, setAnalytics] = useState<{event_type:string;occurred_at:string}[]>([]);
  const [attendanceRows, setAttendanceRows] = useState<{attendance_day:string;employee_id:string;method:string}[]>([]);
  const [adminPayments, setAdminPayments] = useState<KCPaymentRequest[]>([]);
  const [adminOverview,setAdminOverview]=useState<KCAdminOverview|null>(null);
  const [adminBusy,setAdminBusy]=useState(false);
  const [adminSection,setAdminSection]=useState<"overview"|"users"|"payments"|"support"|"billing">("overview");
  const [adminSearch,setAdminSearch]=useState("");
  const [adminDays,setAdminDays]=useState("30");
  const [supportSubject,setSupportSubject]=useState("");
  const [supportMessage,setSupportMessage]=useState("");
  const [supportBusy,setSupportBusy]=useState(false);
  const [adminBilling,setAdminBilling]=useState({pro_monthly_ngn:2500,pro_yearly_ngn:25000,business_monthly_ngn:9500,business_yearly_ngn:95000,payment_enabled:false,bank_name:"",account_name:"",account_number:""});
  const [adminMessage, setAdminMessage] = useState("");
  const [dynamicLinks, setDynamicLinks] = useState<KCDynamicLink[]>([]);
  const [dynamicLabel, setDynamicLabel] = useState("My dynamic QR");
  const [dynamicDestination, setDynamicDestination] = useState("");
  const [dynamicMaxScans, setDynamicMaxScans] = useState("");
  const [dynamicExpiry, setDynamicExpiry] = useState("");
  const [dynamicBusy, setDynamicBusy] = useState(false);
  const [editingDynamicId, setEditingDynamicId] = useState("");
  const [bulkCsv, setBulkCsv] = useState("Label,Payload\\nWebsite,https://example.com\\nContact,+2348000000000");
  const [bulkItems, setBulkItems] = useState<BulkQrItem[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [cardName,setCardName]=useState(""); const [cardCompany,setCardCompany]=useState(""); const [cardTitle,setCardTitle]=useState(""); const [cardPhone,setCardPhone]=useState(""); const [cardEmail,setCardEmail]=useState(""); const [cardWebsite,setCardWebsite]=useState(""); const [cardBusy,setCardBusy]=useState(false);
  const [inventoryProducts,setInventoryProducts]=useState<KCInventoryProduct[]>([]); const [inventoryName,setInventoryName]=useState(""); const [inventorySku,setInventorySku]=useState(""); const [inventoryQty,setInventoryQty]=useState("0"); const [inventoryThreshold,setInventoryThreshold]=useState("5"); const [inventoryUnit,setInventoryUnit]=useState("pcs"); const [inventorySearch,setInventorySearch]=useState(""); const [inventoryBusy,setInventoryBusy]=useState(false); const [inventoryAdjustments,setInventoryAdjustments]=useState<Record<string,string>>({}); const [inventoryBarcodes,setInventoryBarcodes]=useState<Record<string,string>>({});

  useEffect(() => {
    const draft = readDraft();
    if (draft) {
      const legacyProtectedLink = draft.message.match(/^https?:\/\/[^/]+\/s\/([0-9a-f-]{36})$/i);
      if (legacyProtectedLink) {
        setMessage("");
        setOutputPayload(draft.message);
        setMode("qr");
        setAccountMessage("A previously created protected QR was restored. Its private message is not being used as new content.");
      } else {
        setMessage(draft.message);
        setMode(draft.mode);
      }
      setShowText(draft.showText);
    }
    setCanShare(typeof navigator.share === "function");
    setSession(getSession());
    const authParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    if (authParams.get("type") === "recovery" && authParams.get("access_token")) {
      setRecoveryToken(authParams.get("access_token") || "");
      setAccountOpen(true);
      setAccountMode("signin");
      setForgotMode(true);
      window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
      toast.info("Set a new password for your account.", { duration: 4000 });
    }
    void getBillingConfig().then(cfg=>{setBillingConfig(cfg);setAdminBilling({pro_monthly_ngn:cfg.pro_monthly_ngn,pro_yearly_ngn:cfg.pro_yearly_ngn,business_monthly_ngn:cfg.business_monthly_ngn,business_yearly_ngn:cfg.business_yearly_ngn,payment_enabled:cfg.payment_enabled,bank_name:cfg.bank_name||"",account_name:cfg.account_name||"",account_number:cfg.account_number||""});}).catch((error) => setBillingMessage(error instanceof Error ? error.message : "Pricing is temporarily unavailable."));
    const protectedId = new URLSearchParams(window.location.search).get("protected");
    if (protectedId) setProtectedCodeId(protectedId);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ message, mode, showText }));
    } catch {
      /* private mode */
    }
  }, [message, mode, showText, ready]);

  useEffect(() => {
    const payloadToRender = outputPayload ?? message;
    if (!payloadToRender.trim()) {
      setDataUrl(null);
      setNote("");
      return;
    }
    if (mode === "barcode") {
      const blocked = barcodeBlockReason(payloadToRender);
      if (blocked) {
        setDataUrl(null);
        setNote(blocked);
        return;
      }
    }
    let cancel = false;
    void (async () => {
      try {
        const maker = await import("@/lib/make-code");
        const url =
          mode === "qr" ? (logoDataUrl ? await maker.makeQrWithLogo(payloadToRender, logoDataUrl) : await maker.makeQr(payloadToRender)) : maker.makeBarcode(payloadToRender, showText);
        if (!cancel) {
          setDataUrl(url);
          setNote("");
        }
      } catch (error) {
        if (cancel) return;
        setDataUrl(null);
        setNote(
          error instanceof Error && error.message
            ? error.message
            : "Could not make a code from this text.",
        );
      }
    })();
    return () => {
      cancel = true;
    };
  }, [message, outputPayload, mode, showText, logoDataUrl]);

  useEffect(() => {
    if (accountMessage.trim()) {
      const failed = /could not|failed|invalid|enter the 6-digit|enter a valid|must begin|must be|unavailable|error|wrong|maximum|cannot|not found|sign in to|please choose|allow pop-ups/i.test(accountMessage);
      (failed ? toast.error : toast.success)(accountMessage, { duration: 2800 });
    }
  }, [accountMessage]);

  useEffect(() => {
    if (!generationRequested) return;
    if (dataUrl) {
      toast.success(mode === "qr" ? "QR Code Created" : "Barcode Created", { duration: 2800 });
      setGenerationRequested(false);
    } else if (note) {
      toast.error(note, { duration: 3200 });
      setGenerationRequested(false);
    }
  }, [dataUrl, note, generationRequested, mode]);

  async function decodeQrImage(file?: File) {
    if (!file) return;
    setDecodedQr("");
    setDecodeBusy(true);
    try {
      const imageUrl = URL.createObjectURL(file);
      try {
        const image = new Image();
        image.src = imageUrl;
        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = () => reject(new Error("This image could not be opened. Please choose another image."));
        });
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Image processing is unavailable in this browser.");
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);

        let decoded = "";
        const BarcodeDetectorCtor = (globalThis as unknown as {
          BarcodeDetector?: new (options?: { formats?: string[] }) => {
            detect: (source: HTMLCanvasElement) => Promise<Array<{ rawValue: string }>>;
          };
        }).BarcodeDetector;
        if (BarcodeDetectorCtor) {
          try {
            const detector = new BarcodeDetectorCtor({ formats: ["qr_code"] });
            const results = await detector.detect(canvas);
            decoded = results[0]?.rawValue || "";
          } catch {
            // Use the cross-browser decoder below when the native detector rejects the image.
          }
        }
        if (!decoded) {
          const w = window as Window & { jsQR?: (data: Uint8ClampedArray, width: number, height: number, options?: { inversionAttempts?: string }) => { data: string } | null };
          if (!w.jsQR) {
            await new Promise<void>((resolve, reject) => {
              const existing = document.querySelector<HTMLScriptElement>('script[data-king-codes-jsqr="1"]');
              if (existing) {
                if (w.jsQR) resolve();
                else {
                  existing.addEventListener("load", () => resolve(), { once: true });
                  existing.addEventListener("error", () => reject(new Error("The QR decoder could not load. Check your internet connection and try again.")), { once: true });
                }
                return;
              }
              const script = document.createElement("script");
              script.src = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js";
              script.async = true;
              script.dataset.kingCodesJsqr = "1";
              script.onload = () => resolve();
              script.onerror = () => reject(new Error("The QR decoder could not load. Check your internet connection and try again."));
              document.head.appendChild(script);
            });
          }
          const result = w.jsQR?.(pixels.data, pixels.width, pixels.height, { inversionAttempts: "attemptBoth" });
          decoded = result?.data || "";
        }
        if (!decoded) throw new Error("No readable QR code was found. Try a clearer, uncropped image.");
        setDecodedQr(decoded);
      } finally {
        URL.revokeObjectURL(imageUrl);
      }
    } catch (error) {
      setDecodedQr(error instanceof Error ? error.message : "Could not decode this QR image.");
    } finally {
      setDecodeBusy(false);
    }
  }

  function stopQrCamera() {
    if (cameraFrameRef.current !== null) cancelAnimationFrame(cameraFrameRef.current);
    cameraFrameRef.current = null;
    cameraStreamRef.current?.getTracks().forEach(track => track.stop());
    cameraStreamRef.current = null;
    if (cameraVideoRef.current) cameraVideoRef.current.srcObject = null;
    setCameraBusy(false);
  }
  async function startQrCamera() {
    setCameraError(""); setDecodedQr("");
    if (!navigator.mediaDevices?.getUserMedia) { setCameraError("Camera access requires HTTPS and a supported browser."); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
      cameraStreamRef.current = stream;
      const video = cameraVideoRef.current;
      if (!video) { stream.getTracks().forEach(t=>t.stop()); return; }
      video.srcObject = stream; await video.play(); setCameraBusy(true);
      const Ctor=(globalThis as unknown as {BarcodeDetector?:new(o?:{formats?:string[]})=>{detect:(src:HTMLVideoElement)=>Promise<Array<{rawValue:string}>>}}).BarcodeDetector;
      const detector=Ctor?new Ctor({formats:["qr_code"]}):null;
      const canvas=document.createElement("canvas"); const ctx=canvas.getContext("2d",{willReadFrequently:true});
      const scan=async()=>{
        if(!cameraStreamRef.current)return;
        try {
          let value="";
          if(detector){const hits=await detector.detect(video);value=hits[0]?.rawValue||"";}
          else if(ctx&&video.videoWidth){
            canvas.width=video.videoWidth;canvas.height=video.videoHeight;ctx.drawImage(video,0,0,canvas.width,canvas.height);
            const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
            const w=window as Window & {jsQR?:(d:Uint8ClampedArray,w:number,h:number,o?:{inversionAttempts?:string})=>{data:string}|null};
            if(!w.jsQR){
              await new Promise<void>((resolve,reject)=>{
                const existing=document.querySelector<HTMLScriptElement>('script[data-king-codes-jsqr="1"]');
                if(existing){if(w.jsQR)resolve();else{existing.addEventListener("load",()=>resolve(),{once:true});existing.addEventListener("error",()=>reject(new Error("QR scanner could not load.")),{once:true});}return;}
                const script=document.createElement("script");script.src="https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js";script.async=true;script.dataset.kingCodesJsqr="1";script.onload=()=>resolve();script.onerror=()=>reject(new Error("QR scanner could not load."));document.head.appendChild(script);
              });
            }
            value=w.jsQR?.(pixels.data,pixels.width,pixels.height,{inversionAttempts:"attemptBoth"})?.data||"";
          }
          if(value){setDecodedQr(value);stopQrCamera();toast.success("QR code scanned successfully.");return;}
        }catch{/* keep scanning */}
        if(cameraStreamRef.current)cameraFrameRef.current=requestAnimationFrame(()=>{void scan();});
      };
      cameraFrameRef.current=requestAnimationFrame(()=>{void scan();});
    }catch(e){stopQrCamera();setCameraError(e instanceof Error?e.message:"Could not access the camera. Check browser permissions.");}
  }
  useEffect(()=>()=>{if(cameraFrameRef.current!==null)cancelAnimationFrame(cameraFrameRef.current);cameraStreamRef.current?.getTracks().forEach(t=>t.stop());},[]);

  async function shareApp() {
    const shareData = { title: "King Codes", text: "Create and share QR codes and barcodes with King Codes.", url: window.location.origin };
    try {
      if (navigator.share) await navigator.share(shareData);
      else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareData.url);
        toast.success("King Codes link copied. Share it with your friends.");
      } else window.prompt("Copy the King Codes link:", shareData.url);
    } catch (error) {
      if (error instanceof Error && error.name !== "AbortError") toast.error("Could not open the share menu. Please copy the app link.");
    }
  }

  async function copyGeneratedCode() {
    if (!dataUrl) return;
    try {
      const blob = await (await fetch(dataUrl)).blob();
      if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([new ClipboardItem({ [blob.type || "image/png"]: blob })]);
        toast.success("Code copied. You can paste it now.", { duration: 2800 });
      } else {
        await navigator.clipboard.writeText(outputPayload ?? message);
        toast.success("Code content copied. You can paste it now.", { duration: 2800 });
      }
    } catch {
      try {
        await navigator.clipboard.writeText(outputPayload ?? message);
        toast.success("Code content copied. You can paste it now.", { duration: 2800 });
      } catch {
        toast.error("Copy is not available in this browser. Use Download instead.", { duration: 3200 });
      }
    }
  }

  const count = lengthLabel(message, mode);
  const name = fileName(mode);

  useEffect(() => {
    if (session?.user.app_metadata?.role === "admin") setActivePlan("business"); else if (session) { setActivePlan("free"); void getSubscription().then(s=>{ const end=s.grace_until||s.expires_at; const valid=s.status==="active" && !!end && new Date(end).getTime()>Date.now(); setActivePlan(valid ? s.plan : "free"); }).catch(()=>setActivePlan("free")); } else setActivePlan("free");
    if (session?.user.app_metadata?.role === "admin") void adminGetOverview().then(data=>{setAdminOverview(data);setAdminPayments(data.payments.filter(p=>p.status==="pending"));}).catch(e => setAdminMessage(e instanceof Error ? e.message : "Admin access unavailable."));
    if (!session) { setSavedCodes([]); setOrganisations([]); setEmployees([]); setSelectedOrg(""); return; }
    void listCodes().then(setSavedCodes).catch((error) => setAccountMessage(error instanceof Error ? error.message : "Could not load saved codes."));
    void listDynamicLinks().then(setDynamicLinks).catch(() => setDynamicLinks([]));
    void listInventoryProducts().then(setInventoryProducts).catch(() => setInventoryProducts([]));
    void listOrganisations().then((items) => { setOrganisations(items); if (items[0]) setSelectedOrg(items[0].id); }).catch((error) => setAccountMessage(error instanceof Error ? error.message : "Could not load businesses."));
  }, [session]);
  useEffect(() => {
    if (!selectedOrg) { setEmployees([]); setAttendanceRows([]); return; }
    void listEmployees(selectedOrg).then(setEmployees).catch((error) => setAccountMessage(error instanceof Error ? error.message : "Could not load employees."));
    const now = new Date();
    const from = localDateInput(new Date(now.getFullYear(), now.getMonth(), 1));
    void getAttendanceReport(selectedOrg, from, localDateInput()).then(setAttendanceRows).catch((error) => setAccountMessage(error instanceof Error ? error.message : "Could not load attendance report."));
  }, [selectedOrg]);

  


  async function sendSupportRequest() {
    setSupportBusy(true);
    try { await createSupportTicket(supportSubject,supportMessage);setSupportSubject("");setSupportMessage("");setAccountMessage("Your support request has been sent."); }
    catch(e){setAccountMessage(e instanceof Error?e.message:"Could not send your support request.");}
    finally{setSupportBusy(false);}
  }
  async function refreshAdmin() {
    setAdminBusy(true);setAdminMessage("");
    try { const data=await adminGetOverview();setAdminOverview(data);setAdminPayments(data.payments.filter(p=>p.status==="pending")); }
    catch(e){setAdminMessage(e instanceof Error?e.message:"Admin refresh failed.");}
    finally{setAdminBusy(false);}
  }
  async function saveAdminPlan(userId:string,plan:"free"|"pro"|"business",status:"free"|"active"|"expired") {
    try {await adminSetSubscription(userId,plan,status,Number(adminDays)||30);await refreshAdmin();setAdminMessage("Subscription updated.");}
    catch(e){setAdminMessage(e instanceof Error?e.message:"Subscription update failed.");}
  }
  async function saveAdminTicket(id:string,status:"open"|"in_progress"|"resolved",note:string) {
    try {await adminUpdateTicket(id,status,note);await refreshAdmin();setAdminMessage("Support request updated.");}
    catch(e){setAdminMessage(e instanceof Error?e.message:"Support update failed.");}
  }
  async function saveAdminBilling() {
    try {await adminUpdateBilling(adminBilling);const cfg=await getBillingConfig();setBillingConfig(cfg);setAdminMessage("Billing settings saved.");}
    catch(e){setAdminMessage(e instanceof Error?e.message:"Billing settings could not be saved.");}
  }

  async function handlePasswordReset() {
    try {
      if (recoveryToken) {
        if (newPassword.length < 6) throw new Error("Use at least 6 characters for your new password.");
        await updatePassword(recoveryToken, newPassword);
        setRecoveryToken(""); setNewPassword(""); setForgotMode(false); setAccountPassword("");
        toast.success("Password changed successfully. You can now sign in.", { duration: 3500 });
      } else {
        if (!accountEmail.trim()) throw new Error("Enter your account email address first.");
        await requestPasswordReset(accountEmail.trim());
        toast.success("If an account exists for that email, a password reset link has been sent.", { duration: 4000 });
      }
    } catch (error) { toast.error(error instanceof Error ? error.message : "Password reset failed.", { duration: 3500 }); }
  }

  async function handleAccount() {
    setAccountMessage("");
    try {
      if (accountMode === "signup") {
        if (otpPending) {
          if (!/^\d{8}$/.test(signupOtp)) throw new Error("Enter the full 8-digit verification code.");
          setSession(await verifySignupOtp(accountEmail.trim(), signupOtp));
          setOtpPending(false); setSignupOtp(""); setAccountPassword("");
          setAccountMessage("Email verified. Your King Codes account is ready.");
        } else {
          await signUp(accountEmail.trim(), accountPassword, accountName.trim());
          setOtpPending(true); setAccountMessage("An 8-digit code has been sent to your email.");
          toast.success("Verification code sent to your email.", { duration: 2800 });
        }
      } else {
        setSession(await signIn(accountEmail.trim(), accountPassword));
        setAccountPassword("");
        toast.success("Welcome back! You are signed in.", { duration: 2800 });
      }
    } catch (error) { setAccountMessage(error instanceof Error ? error.message : "Account request failed."); }
  }

  function useWhatsAppLink(){
    setWhatsappMessage("");
    const value=whatsappLink.trim();
    if(!value){setWhatsappMessage("Paste a WhatsApp group invite or chat link first.");return;}
    let url:URL;
    try{url=new URL(value);}catch{setWhatsappMessage("Enter a valid WhatsApp link.");return;}
    const host=url.hostname.toLowerCase().replace(/^www\./,"");
    const valid=host==="chat.whatsapp.com"||host==="wa.me"||host==="api.whatsapp.com"||host==="whatsapp.com";
    if(!valid||url.protocol!=="https:"){setWhatsappMessage("Use a valid https://chat.whatsapp.com group invite or WhatsApp chat link.");return;}
    const whatsappMark='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><circle cx="64" cy="64" r="62" fill="#25D366"/><path fill="#fff" d="M64 22a40 40 0 0 0-34 61l-5 22 22-6a40 40 0 1 0 17-77Zm0 72a32 32 0 0 1-16-4l-2-1-13 3 3-13-1-2a32 32 0 1 1 29 17Zm18-24c-1-1-7-4-8-4s-2-1-3 1l-4 4c-1 1-2 1-3 0a27 27 0 0 1-8-5 30 30 0 0 1-5-7c-1-1 0-2 1-3l2-2 1-2-1-2-4-8c-1-2-2-2-3-2h-2c-1 0-2 0-3 1s-4 4-4 9 4 10 5 11c1 2 8 12 19 16 7 3 10 3 13 2 2-1 7-3 8-6s1-5 1-5-1-1-2-1Z"/></svg>';
    setLogoDataUrl("data:image/svg+xml;charset=utf-8,"+encodeURIComponent(whatsappMark));
    setMessage(value);setMode("qr");setOutputPayload(null);setProtectOutput(false);setStatus("");
    setWhatsappMessage("WhatsApp link added. Your QR preview will show the WhatsApp logo in the centre.");
  }

  async function handleDeleteSavedCode(id:string){
    if(!window.confirm("Delete this saved code permanently?"))return;
    try{await deleteCode(id);setSavedCodes(items=>items.filter(item=>item.id!==id));setAccountMessage("Saved code deleted.");}
    catch(error){setAccountMessage(error instanceof Error?error.message:"Could not delete this code.");}
  }
  
  async function handleDeleteAllSavedCodes(){
    if(!session || !savedCodes.length)return;
    if(!window.confirm(`Delete all ${savedCodes.length} saved codes from your account? This cannot be undone.`))return;
    try{
      await deleteAllCodes(session.user.id);
      setSavedCodes([]);
      setShowSavedCodes(false);
      setAccountMessage("All saved codes have been deleted.");
    }catch(error){
      setAccountMessage(error instanceof Error?error.message:"Could not clear saved codes.");
    }
  }

  async function handleSaveCode() {
    if (!session || !message.trim()) return;
    setSaving(true); setAccountMessage("");
    try {
      const saved = await saveCode(saveLabel.trim() || "My code", mode, message);
      setSavedCodes((items) => [saved, ...items]);
      setAccountMessage("Code saved to your account.");
      void logAnalytics("created", saved.id);
    } catch (error) { setAccountMessage(error instanceof Error ? error.message : "Could not save this code."); }
    finally { setSaving(false); }
  }

  async function handleBusinessCard() {
    if(!session){setAccountMessage("Sign in to save a digital business card.");return;}
    if(!cardName.trim()){setAccountMessage("Enter the contact's name.");return;}
    if(cardEmail.trim()&&!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(cardEmail.trim())){setAccountMessage("Enter a valid email address.");return;}
    if(cardWebsite.trim()&&!cardWebsite.trim().startsWith("http")){setAccountMessage("Website must begin with https:// or http://.");return;}
    const clean=(v:string)=>v.replace(/[\\n\\r;,]/g," ").trim();
    const vcard=["BEGIN:VCARD","VERSION:3.0",`FN:${clean(cardName)}`,cardCompany.trim()?`ORG:${clean(cardCompany)}`:"",cardTitle.trim()?`TITLE:${clean(cardTitle)}`:"",cardPhone.trim()?`TEL;TYPE=CELL:${clean(cardPhone)}`:"",cardEmail.trim()?`EMAIL:${clean(cardEmail)}`:"",cardWebsite.trim()?`URL:${clean(cardWebsite)}`:"","END:VCARD"].filter(Boolean).join("\\n");
    setCardBusy(true);setAccountMessage("");
    try{const maker=await import("@/lib/make-code");const image=await maker.makeQr(vcard);const saved=await saveCode(`${cardName.trim()} · Business card`,"qr",vcard);setSavedCodes(items=>[saved,...items]);setMessage(vcard);setOutputPayload(null);setMode("qr");setDataUrl(image);setAccountMessage("Digital business card created and saved. Scan to add the contact.");void logAnalytics("created",saved.id,{source:"digital_business_card"});}
    catch(error){setAccountMessage(error instanceof Error?error.message:"Could not create business card QR.");}finally{setCardBusy(false);}
  }

  async function handleBulkQr() {
    if (!session) { setAccountMessage("Sign in to use bulk QR generation."); return; }
    const rows=parseBulkCsv(bulkCsv);
    if (!rows.length) { setAccountMessage("Add CSV rows with a label and payload."); return; }
    if (rows.length>100) { setAccountMessage("A maximum of 100 QR codes can be generated at once."); return; }
    setBulkBusy(true); setAccountMessage(""); setBulkItems([]);
    try {
      const maker=await import("@/lib/make-code");
      const created:BulkQrItem[]=[];
      for (const row of rows) {
        const dataUrl=await maker.makeQr(row.payload);
        const saved=await saveCode(row.label,"qr",row.payload);
        created.push({...row,dataUrl});
        void logAnalytics("created",saved.id,{source:"bulk_qr"});
      }
      setBulkItems(created);
      setSavedCodes(await listCodes());
      setAccountMessage(`${created.length} QR codes generated and saved to your account.`);
    } catch(error) { setAccountMessage(error instanceof Error?error.message:"Bulk QR generation failed."); }
    finally { setBulkBusy(false); }
  }

  async function handleCreateDynamicLink() {
    if (!session) { setAccountMessage("Sign in to create a dynamic QR."); return; }
    setDynamicBusy(true); setAccountMessage("");
    try {
      if (editingDynamicId) {
        const updated = await updateDynamicLink(editingDynamicId, dynamicLabel.trim() || "Dynamic QR", dynamicDestination.trim());
        setDynamicLinks(items => items.map(item => item.id === updated.id ? updated : item));
        setMessage(updated.short_url || `https://king-codes.vercel.app/r/${updated.slug}`);
        setAccountMessage("Destination updated. Your existing QR code still works.");
        setEditingDynamicId("");
      } else {
        const created = await createDynamicLink(dynamicLabel.trim() || "My dynamic QR", dynamicDestination.trim(), dynamicMaxScans ? Number(dynamicMaxScans) : null, dynamicExpiry ? new Date(dynamicExpiry).toISOString() : null);
        setDynamicLinks(items => [created, ...items]);
        setMessage(created.short_url || `https://king-codes.vercel.app/r/${created.slug}`);
        setSaveLabel(created.label);
        setDynamicMaxScans("");
        setDynamicExpiry("");
        setAccountMessage("Dynamic QR created. The QR now points to your trackable link.");
      }
      setMode("qr");
      setDynamicDestination("");
    } catch (error) { setAccountMessage(error instanceof Error ? error.message : "Could not create dynamic QR."); }
    finally { setDynamicBusy(false); }
  }


  async function handleAddInventoryProduct() {
    if(!session){setAccountMessage("Sign in to manage inventory.");return;}
    const name=inventoryName.trim(),sku=inventorySku.trim().toUpperCase(),qty=Number(inventoryQty),threshold=Number(inventoryThreshold);
    if(!name||!sku){setAccountMessage("Enter a product name and SKU/barcode.");return;}
    if(!Number.isInteger(qty)||qty<0||!Number.isInteger(threshold)||threshold<0){setAccountMessage("Quantity and low-stock level must be whole numbers.");return;}
    if(sku.length>40||! /^[A-Za-z0-9._/-]+$/.test(sku)){setAccountMessage("Use a barcode-friendly SKU with letters, numbers, dots, dashes or slashes (maximum 40 characters).");return;}
    setInventoryBusy(true);
    try {
      const product=await createInventoryProduct({name,sku,barcode_value:sku,quantity:qty,low_stock_threshold:threshold,unit:inventoryUnit.trim()||"pcs"});
      const maker=await import("@/lib/make-code"); setInventoryBarcodes(v=>({...v,[product.id]:maker.makeBarcode(product.barcode_value,true)}));
      setInventoryProducts(items=>[...items,product].sort((a,b)=>a.name.localeCompare(b.name)));
      setInventoryName("");setInventorySku("");setInventoryQty("0");setAccountMessage("Product added to inventory.");
    } catch(e){setAccountMessage(e instanceof Error?e.message:"Could not add this product.");}
    finally{setInventoryBusy(false);}
  }
  async function handleInventoryAdjustment(product:KCInventoryProduct,sign:1|-1) {
    const amount=Number(inventoryAdjustments[product.id]||"1");
    if(!Number.isInteger(amount)||amount<1||amount>1000000){setAccountMessage("Enter a valid stock quantity.");return;}
    setInventoryBusy(true);
    try {
      const updated=await adjustInventoryStock(product.id,amount*sign,sign>0?"Stock received":"Stock removed");
      setInventoryProducts(items=>items.map(p=>p.id===updated.id?updated:p));setAccountMessage("Stock updated and movement recorded.");
    } catch(e){setAccountMessage(e instanceof Error?e.message:"Could not update stock.");}
    finally{setInventoryBusy(false);}
  }
  async function refreshInventory() {
    try{setInventoryProducts(await listInventoryProducts());}catch(e){setAccountMessage(e instanceof Error?e.message:"Could not refresh inventory.");}
  }

  async function handleCreateOrg() {
    try { const org = await createOrganisation(orgName.trim()); setOrganisations((items) => [org, ...items]); setSelectedOrg(org.id); setOrgName(""); setAccountMessage("Business workspace created."); }
    catch (error) { setAccountMessage(error instanceof Error ? error.message : "Could not create business."); }
  }
  async function handleAddEmployee() {
    if (!selectedOrg) return;
    try { const employee = await addEmployee(selectedOrg, employeeName.trim(), employeeCode.trim(), employeePhone.trim()); setEmployees((items) => [...items, employee].sort((a,b) => a.full_name.localeCompare(b.full_name))); setEmployeeName(""); setEmployeeCode(""); setEmployeePhone(""); setAccountMessage("Employee added."); }
    catch (error) { setAccountMessage(error instanceof Error ? error.message : "Could not add employee."); }
  }
  async function handleAttendance(employeeId: string) {
    if (!selectedOrg) return;
    try {
      await markAttendance(selectedOrg, employeeId, localDateInput(), "manual");
      const now = new Date();
      const from = localDateInput(new Date(now.getFullYear(), now.getMonth(), 1));
      setAttendanceRows(await getAttendanceReport(selectedOrg, from, localDateInput()));
      setAccountMessage("Attendance recorded for today.");
    } catch (error) { setAccountMessage(error instanceof Error ? error.message : "Could not record attendance."); }
  }

  async function handleProtectedCode() {
    if (!message.trim()) return;
    setSaving(true); setAccountMessage("");
    try {
      const saved = await createProtectedCode(saveLabel.trim() || "Protected code", message, pinValue);
      const link = `${window.location.origin}/s/${saved.id}`;
      setOutputPayload(link); setMode("qr"); setAccountMessage("Protected QR ready. Your original message is unchanged. Download the QR and share the PIN separately."); setPinValue("");
    } catch (error) { setAccountMessage(error instanceof Error ? error.message : "Could not create protected code."); }
    finally { setSaving(false); }
  }

  async function handleProtectedBarcode() {
    if(!message.trim())return;
    setSaving(true);setAccountMessage("");
    try {
      const saved=await createProtectedBarcode(saveLabel.trim()||"Protected barcode",message,barcodePinValue);
      setOutputPayload(saved.id);setMode("barcode");setShowText(true);setBarcodePinValue("");
      setAccountMessage("Protected barcode ready. Your original message is unchanged. Download it and share the PIN separately.");
    } catch(error){setAccountMessage(error instanceof Error?error.message:"Could not create protected barcode.");}
    finally{setSaving(false);}
  }
  async function unlockProtectedBarcode(){
    setBarcodeLookupError("");setBarcodeLookupResult("");
    try{const result=await resolveProtectedBarcode(barcodeLookupId.trim(),barcodeLookupPin);setBarcodeLookupLabel(result.label);setBarcodeLookupResult(result.payload);}
    catch(error){setBarcodeLookupError(error instanceof Error?error.message:"Could not unlock barcode.");}
  }
  async function openProtectedCode() {
    setScanResult("");
    try {
      const result = await resolveProtectedCode(protectedCodeId, scanPin);
      setScanLabel(result.label); setScanResult(result.payload);
    } catch (error) { setScanResult(error instanceof Error ? error.message : "Could not open this code."); }
  }

  async function onShare() {
    if (!dataUrl) return;
    setStatus("");
    try {
      await shareCode(dataUrl, name);
      void logAnalytics("share");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      downloadCode(dataUrl, name);
      setStatus("This browser cannot share the picture, so it was downloaded instead.");
    }
  }

  return (
    <main className="page-safe mx-auto w-full max-w-5xl px-4 pb-10">
      <Toaster position="top-center" theme="system" richColors duration={2800} closeButton={false} />
      <header className="mx-auto max-w-3xl pb-2 pt-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img src="/favicon.svg" alt="King Codes logo" className="h-20 w-20 shrink-0 rounded-2xl shadow-card" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.22em] text-accent">Scan · Share · Connect</p>
              <h1 className="mt-1 font-display text-4xl tracking-tight text-balance text-accent sm:text-5xl">King Codes</h1>
            </div>
          </div>
          <button type="button" onClick={() => void shareApp()} className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border border-line bg-card px-3 text-sm font-semibold text-ink shadow-card hover:border-accent" aria-label="Share King Codes">
            <Share2 className="size-4 text-accent" /> <span>Share app</span>
          </button>
        </div>
        <p className="mt-2 max-w-2xl text-pretty text-mute">
          Create QR codes and barcodes for everyday life, communities and businesses.
        </p>
      </header>

      <section className="mx-auto mt-5 max-w-3xl rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-paper text-accent"><ScanLine className="size-6" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-ink">Decode a QR code</h2>
            <p className="text-sm text-mute">Upload a QR image from your phone. No second device needed.</p>
          </div>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-line bg-paper px-4 py-3 text-sm font-semibold text-ink hover:border-accent"><Upload className="size-4 text-accent"/>{decodeBusy?"Reading QR code…":"Upload QR image"}<input type="file" accept="image/*" className="sr-only" disabled={decodeBusy||cameraBusy} onChange={e=>{void decodeQrImage(e.target.files?.[0]);e.currentTarget.value="";}}/></label>
          <button type="button" onClick={()=>cameraBusy?stopQrCamera():void startQrCamera()} disabled={decodeBusy} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-on-accent disabled:opacity-50"><ScanLine className="size-4"/>{cameraBusy?"Stop camera":"Scan with camera"}</button>
        </div>
        {cameraError?<p className="mt-2 text-sm text-red-600">{cameraError}</p>:null}
        {cameraBusy?<div className="mt-3 overflow-hidden rounded-xl border border-line bg-black"><video ref={cameraVideoRef} autoPlay muted playsInline className="max-h-72 w-full object-contain"/><p className="px-3 py-2 text-center text-xs text-white">Point your camera at a QR code</p></div>:<video ref={cameraVideoRef} className="hidden" autoPlay muted playsInline/>}
        {decodedQr ? (
          <div className="mt-3 rounded-xl border border-line bg-paper p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-accent">Decoded result</p>
            <p className="mt-2 break-all whitespace-pre-wrap text-sm text-ink">{decodedQr}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => { void navigator.clipboard?.writeText(decodedQr).then(() => toast.success("QR content copied." )).catch(() => toast.error("Could not copy the result.")); }} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-card px-3 text-sm font-semibold text-ink"><Copy className="size-4"/>Copy result</button>
              {/^https?:\/\//i.test(decodedQr) ? <a href={decodedQr} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-accent px-3 text-sm font-semibold text-on-accent">Open link <ArrowRight className="size-4"/></a> : null}
            </div>
          </div>
        ) : null}
      </section>

      <section className="mx-auto mt-5 max-w-3xl rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">Your workspace</p><p className="mt-1 font-semibold text-ink">{session ? session.user.email : "Save your codes across devices"}</p></div>
          {session ? <button type="button" onClick={() => { signOut(); setSession(null); setAccountMessage("Signed out."); }} className="rounded-lg bg-paper px-3 py-2 text-sm font-semibold text-ink">Sign out</button> : <button type="button" onClick={() => setAccountOpen((v) => !v)} className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-on-accent">{accountOpen ? "Close" : "Sign in / Join"}</button>}
        </div>
        {accountOpen && !session ? <div className="mt-4 space-y-3 border-t border-line pt-4">
          {!forgotMode && !recoveryToken ? <div className="grid grid-cols-2 gap-2"><ModeButton pressed={accountMode === "signin"} onClick={() => { setAccountMode("signin"); setOtpPending(false); setSignupOtp(""); setAccountMessage(""); }}>Sign in</ModeButton><ModeButton pressed={accountMode === "signup"} onClick={() => { setAccountMode("signup"); setOtpPending(false); setSignupOtp(""); setAccountMessage(""); }}>Create account</ModeButton></div> : <p className="font-semibold text-ink">{recoveryToken ? "Choose a new password" : "Reset your password"}</p>}
          {!forgotMode && !recoveryToken && accountMode === "signup" && !otpPending ? <input value={accountName} onChange={(e) => setAccountName(e.target.value)} placeholder="Full name" autoComplete="name" className="min-h-12 w-full rounded-xl border border-line bg-paper px-4 text-ink outline-none transition focus:border-accent" /> : null}
          {!recoveryToken ? <input type="email" autoComplete="email" value={accountEmail} onChange={(e) => setAccountEmail(e.target.value)} placeholder="Email address" disabled={otpPending} className="min-h-12 w-full rounded-xl border border-line bg-paper px-4 text-ink outline-none transition focus:border-accent disabled:opacity-60" /> : null}
          {accountMode === "signup" && otpPending ? <div className="space-y-2"><p className="text-sm text-mute">Enter the 8-digit code sent to your email.</p><div className="relative flex gap-2" onClick={(e) => (e.currentTarget.querySelector("input") as HTMLInputElement | null)?.focus()}><input aria-label="8-digit email verification code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]*" maxLength={8} value={signupOtp} onChange={(e) => setSignupOtp(e.target.value.replace(/\D/g, "").slice(0,8))} className="absolute inset-0 z-10 h-full w-full opacity-[0.02]" /><div className="pointer-events-none flex w-full gap-2">{Array.from({length:8},(_,i)=><div key={i} className="flex h-12 flex-1 items-center justify-center rounded-xl border border-line bg-paper text-lg font-bold text-ink">{signupOtp[i] || ""}</div>)}</div></div><button type="button" onClick={() => { setOtpPending(false); setSignupOtp(""); setAccountMessage(""); }} className="text-sm font-semibold text-accent">Change email</button></div> : null}
          {!forgotMode && !recoveryToken && (!otpPending || accountMode === "signin") ? <div className="relative"><input type={showPassword ? "text" : "password"} autoComplete={accountMode === "signin" ? "current-password" : "new-password"} value={accountPassword} onChange={(e) => setAccountPassword(e.target.value)} placeholder="Password (at least 6 characters)" className="min-h-12 w-full rounded-xl border border-line bg-paper px-4 pr-12 text-ink outline-none transition focus:border-accent" /><button type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "Hide password" : "Show password"} title={showPassword ? "Hide password" : "Show password"} className="absolute inset-y-0 right-2 grid w-10 place-items-center rounded-lg text-mute hover:text-accent">{showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}</button></div> : null}
          {recoveryToken ? <div className="relative"><input type={showNewPassword ? "text" : "password"} value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="New password (at least 6 characters)" className="min-h-12 w-full rounded-xl border border-line bg-paper px-4 pr-12 text-ink"/><button type="button" onClick={() => setShowNewPassword(v => !v)} aria-label={showNewPassword ? "Hide new password" : "Show new password"} className="absolute inset-y-0 right-2 grid w-10 place-items-center text-mute">{showNewPassword ? <EyeOff className="size-5"/> : <Eye className="size-5"/>}</button></div> : null}
          {forgotMode || recoveryToken ? <button type="button" onClick={() => void handlePasswordReset()} className="min-h-12 w-full rounded-xl bg-accent font-semibold text-on-accent">{recoveryToken ? "Save new password" : "Send reset link"}</button> : <button type="button" onClick={() => void handleAccount()} className="min-h-12 w-full rounded-xl bg-accent font-semibold text-on-accent transition hover:opacity-90">{accountMode === "signin" ? "Sign in" : otpPending ? "Verify code" : "Send verification code"}</button>}
          {!recoveryToken && accountMode === "signin" && !otpPending ? <button type="button" onClick={() => setForgotMode(v => !v)} className="text-sm font-semibold text-accent">{forgotMode ? "Back to sign in" : "Forgot password?"}</button> : null}
        </div> : null}
        {session ? <div className="mt-3 space-y-2">
          <div className="flex gap-2"><input value={saveLabel} onChange={(e) => setSaveLabel(e.target.value)} placeholder="Code name" className="min-h-10 min-w-0 flex-1 rounded-lg bg-paper px-3 text-sm text-ink" /><button type="button" disabled={!message.trim() || saving} onClick={() => void handleSaveCode()} className="rounded-lg bg-accent px-3 text-sm font-semibold text-on-accent disabled:opacity-40">Save code</button></div>
          <div className="mt-3 overflow-hidden rounded-xl border border-line">
            <div className="flex items-center justify-between gap-3 bg-paper px-3 py-3">
              <button type="button" onClick={() => setShowSavedCodes(v => !v)} aria-expanded={showSavedCodes} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                <span className="text-sm font-semibold text-ink">Saved codes</span><span className="rounded-full bg-card px-2 py-0.5 text-xs font-semibold text-mute">{savedCodes.length}</span><span className="ml-auto text-xs font-semibold text-accent">{showSavedCodes ? "Hide" : "Manage"}</span>
              </button>
              <span aria-hidden="true" className="text-mute">{showSavedCodes ? "−" : "+"}</span>
            </div>
            {showSavedCodes ? <div className="space-y-2 border-t border-line p-3">
              {savedCodes.length ? <div className="flex justify-end"><button type="button" onClick={() => void handleDeleteAllSavedCodes()} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50">Delete all</button></div> : <p className="py-3 text-center text-sm text-mute">No saved codes yet.</p>}
              {savedCodes.map((code) => <div key={code.id} className="flex items-center gap-2 rounded-lg bg-paper px-3 py-2"><button type="button" onClick={() => { setMessage(code.payload); setOutputPayload(code.code_type === "protected" ? `${window.location.origin}/s/${code.id}` : code.code_type === "protected_barcode" ? code.id : null); setMode(code.code_type === "barcode" || code.code_type === "protected_barcode" ? "barcode" : "qr"); }} className="min-w-0 flex-1 text-left text-sm text-ink"><span className="block truncate font-semibold">{code.label}</span><span className="text-xs text-mute">{code.code_type}</span></button><button type="button" aria-label={`Delete ${code.label}`} title="Delete saved code" onClick={()=>void handleDeleteSavedCode(code.id)} className="grid size-9 shrink-0 place-items-center rounded-lg text-mute transition hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-accent"><span aria-hidden="true" className="text-lg leading-none">×</span></button></div>)}
            </div> : null}
          </div>
        </div> : null}
        <p className="mt-2 text-sm text-mute" role="status">{accountMessage}</p>
      </section>
      <nav aria-label="Workspace navigation" className="sticky top-0 z-20 -mx-4 mt-4 flex gap-2 overflow-x-auto border-y border-line bg-paper/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
        <a href="#generator" className="shrink-0 rounded-full border border-line bg-card px-4 py-2.5 text-sm font-semibold text-ink transition hover:border-accent hover:text-accent">Create code</a>
        <a href="#security" className="shrink-0 rounded-full bg-card px-3 py-2 text-xs font-semibold text-ink">Format & options</a>
        <a href="#tools" className="shrink-0 rounded-full bg-card px-3 py-2 text-xs font-semibold text-ink">More tools</a>
        <a href="#business-tools" className="shrink-0 rounded-full bg-card px-3 py-2 text-xs font-semibold text-ink">Business</a>
      </nav>

      {session && (activePlan === "business" || session.user.app_metadata?.role === "admin") ? <section id="business-tools" className="mx-auto mt-5 max-w-4xl scroll-mt-24 rounded-2xl border border-line bg-card p-5 shadow-card sm:p-6">
        <div className="flex items-center gap-2"><Building2 className="size-5 text-accent"/><h2 className="font-display text-xl text-ink">Business attendance</h2></div>
        <p className="mt-1 text-sm text-mute">Create a workspace, register staff and record daily attendance.</p>
        {organisations.length ? <select value={selectedOrg} onChange={(e) => setSelectedOrg(e.target.value)} className="mt-3 min-h-11 w-full rounded-lg bg-paper px-3 text-ink">{organisations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}</select> : null}
        <div className="mt-3 flex gap-2"><input value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Business / organisation name" className="min-h-10 min-w-0 flex-1 rounded-lg bg-paper px-3 text-sm text-ink"/><button type="button" disabled={!orgName.trim()} onClick={() => void handleCreateOrg()} className="rounded-lg bg-accent px-3 text-sm font-semibold text-on-accent disabled:opacity-40">Create</button></div>
        {selectedOrg ? <><div className="mt-3 grid grid-cols-2 gap-2"><input value={employeeName} onChange={(e) => setEmployeeName(e.target.value)} placeholder="Employee name" className="min-h-10 rounded-lg bg-paper px-3 text-sm text-ink"/><input value={employeeCode} onChange={(e) => setEmployeeCode(e.target.value)} placeholder="Staff ID" className="min-h-10 rounded-lg bg-paper px-3 text-sm text-ink"/></div><div className="mt-2 flex gap-2"><input value={employeePhone} onChange={(e) => setEmployeePhone(e.target.value)} placeholder="Phone (optional)" className="min-h-10 min-w-0 flex-1 rounded-lg bg-paper px-3 text-sm text-ink"/><button type="button" disabled={!employeeName.trim() || !employeeCode.trim()} onClick={() => void handleAddEmployee()} className="rounded-lg bg-accent px-3 text-sm font-semibold text-on-accent disabled:opacity-40">Add staff</button></div>
        <p className="mt-3 text-xs font-bold uppercase tracking-wide text-mute">Staff · {employees.length}</p>{employees.map((employee) => <div key={employee.id} className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-paper px-3 py-2"><div className="min-w-0"><p className="truncate text-sm font-semibold text-ink">{employee.full_name}</p><p className="text-xs text-mute">{employee.employee_code}</p></div><button type="button" onClick={() => void handleAttendance(employee.id)} className="shrink-0 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-on-accent">Mark present</button></div>)}</> : null}

        <div className="mt-4 border-t border-line pt-3"><div className="flex items-center justify-between"><h3 className="font-semibold text-ink">Attendance report</h3><button type="button" onClick={()=>{if(selectedOrg)void getAttendanceReport(selectedOrg,new Date(Date.now()-30*86400000).toISOString().slice(0,10),new Date().toISOString().slice(0,10)).then(setAttendanceRows).catch(e=>setAccountMessage(e instanceof Error?e.message:"Report unavailable."));}} className="rounded-lg bg-paper px-3 py-2 text-xs font-semibold text-ink">Last 30 days</button></div><p className="mt-2 text-xs text-mute">{attendanceRows.length} records · {new Set(attendanceRows.map(x=>x.attendance_day)).size} attendance days</p>{attendanceRows.slice(0,10).map((r,i)=><div key={i} className="flex justify-between border-b border-line py-1 text-xs text-ink"><span>{r.attendance_day}</span><span>{employees.find(e=>e.id===r.employee_id)?.full_name||"Staff"} · {r.method}</span></div>)}<button type="button" disabled={!attendanceRows.length} onClick={()=>{const csv=["Date,Employee,Method",...attendanceRows.map(r=>[r.attendance_day,employees.find(e=>e.id===r.employee_id)?.full_name||r.employee_id,r.method].join(","))].join("\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download="attendance-report.csv";a.click();URL.revokeObjectURL(a.href);}} className="mt-2 rounded-lg bg-paper px-3 py-2 text-xs font-semibold text-ink disabled:opacity-40">Export CSV</button></div>      </section> : null}

      {protectedCodeId ? <section id="protected-access" className="mt-4 rounded-2xl border border-line bg-card p-4 shadow-card">
        <div className="flex items-center gap-2"><LockKeyhole className="size-5 text-accent"/><h2 className="font-semibold text-ink">Protected message</h2></div>
        <p className="mt-1 text-sm text-mute">Enter the PIN shared by the person who created this QR code.</p>
        <input inputMode="numeric" maxLength={8} value={scanPin} onChange={(e) => setScanPin(e.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="4–8 digit PIN" className="mt-3 min-h-11 w-full rounded-xl bg-paper px-3 text-ink" />
        <button type="button" disabled={scanPin.length < 4} onClick={() => void openProtectedCode()} className="mt-2 min-h-11 w-full rounded-xl bg-accent font-semibold text-on-accent disabled:opacity-40">Unlock message</button>
        {scanResult ? <div id="scan-result-panel" className="mt-3 rounded-xl bg-paper p-3"><p className="text-xs font-bold uppercase text-accent">{scanLabel || "Notice"}</p><p className="mt-1 whitespace-pre-wrap break-words text-ink">{scanResult}</p></div> : null}
      </section> : null}


      <section id="generator" className="mx-auto mt-6 max-w-3xl scroll-mt-24 rounded-2xl bg-card p-5 shadow-card sm:p-6">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">Step 1 · Content</p>
        <label htmlFor="msg" className="block font-semibold text-ink">
          Your message
        </label>
        <textarea
          id="msg"
          value={message}
          onChange={(event) => {
            setStatus("");
            setOutputPayload(null);
            setMessage(event.target.value);
          }}
          placeholder="Type or paste your message here"
          className="mt-2 min-h-32 w-full resize-y rounded-xl bg-paper px-3 py-2.5 text-base text-ink shadow-card outline-none placeholder:text-mute focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />
        <div className="mt-4 rounded-xl border border-line bg-paper p-3">
          <div className="flex items-center gap-2"><span className="grid size-9 place-items-center rounded-full bg-[#25D366] text-lg font-bold text-white">◉</span><div><h2 className="font-semibold text-ink">WhatsApp QR</h2><p className="text-xs text-mute">Create a branded QR for a group invite or direct chat.</p></div></div>
          <label htmlFor="whatsapp-link" className="mt-3 block text-sm font-semibold text-ink">WhatsApp group or chat link</label>
          <input id="whatsapp-link" type="url" value={whatsappLink} onChange={e=>setWhatsappLink(e.target.value)} placeholder="https://chat.whatsapp.com/…" className="mt-2 min-h-11 w-full rounded-lg bg-card px-3 text-ink placeholder:text-mute"/>
          <button type="button" onClick={useWhatsAppLink} className="mt-2 min-h-11 w-full rounded-lg bg-[#25D366] px-3 font-semibold text-[#062b17]">Use WhatsApp link</button>
          {whatsappMessage?<p role="status" className="mt-2 text-xs text-mute">{whatsappMessage}</p>:null}
        </div>
        <p className="mt-2 text-right text-sm text-mute tabular-nums" id="count">
          {count}
        </p>
      </section>

      <section id="security" className="mx-auto mt-4 max-w-3xl scroll-mt-24 rounded-2xl bg-card p-5 shadow-card sm:p-6">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">Step 2 · Format & options</p>
        <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="Code type">
          <ModeButton pressed={mode === "qr"} onClick={() => setMode("qr")}>
            QR code
          </ModeButton>
          <ModeButton pressed={mode === "barcode"} onClick={() => setMode("barcode")}>
            Barcode
          </ModeButton>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={()=>{setProtectOutput(false);setOutputPayload(null);}} aria-pressed={!protectOutput} className={`min-h-11 rounded-xl border px-3 text-sm font-semibold ${!protectOutput?"border-accent bg-accent text-on-accent":"border-line bg-paper text-ink"}`}>Standard code</button>
          <button type="button" onClick={()=>{if(activePlan==="free"&&session?.user.app_metadata?.role!=="admin"){setUpgradeFeature("PIN-protected codes");return;}if(!session){setAccountOpen(true);setAccountMessage("Sign in to use PIN protection.");return;}setProtectOutput(true);}} aria-pressed={protectOutput} className={`min-h-11 rounded-xl border px-3 text-sm font-semibold ${protectOutput?"border-accent bg-accent text-on-accent":"border-line bg-paper text-ink"}`}>PIN protected · Pro</button>
        </div>
        {protectOutput ? <div className="mt-3 rounded-xl border border-line bg-paper p-3">
          <label className="block text-sm font-semibold text-ink">Choose a 4–8 digit PIN</label>
          <input inputMode="numeric" autoComplete="new-password" maxLength={8} value={mode==="barcode"?barcodePinValue:pinValue} onChange={e=>{const v=e.target.value.replace(/\D/g,"").slice(0,8);if(mode==="barcode")setBarcodePinValue(v);else setPinValue(v);}} placeholder="Enter PIN" className="mt-2 min-h-11 w-full rounded-lg bg-card px-3 text-ink"/>
          <p className="mt-2 text-xs text-mute">Your original message stays in place. Share the PIN separately from the code.</p>
        </div>:null}
              {activePlan !== "free" ? <section className="mt-4 rounded-xl border border-line bg-paper p-3"><h2 className="font-semibold text-ink">Logo-centred QR</h2><p className="mt-1 text-xs text-mute">Choose a PNG, JPG or WebP logo (maximum 2 MB). It will appear in the QR preview below before you download.</p><label className="mt-3 flex min-h-12 cursor-pointer items-center justify-center rounded-xl border border-dashed border-line bg-paper px-3 text-sm font-semibold text-ink">{logoDataUrl ? "Change logo" : "Upload logo"}<input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>2*1024*1024){setAccountMessage("Logo must be 2MB or smaller.");e.target.value="";return;}if(!["image/png","image/jpeg","image/webp"].includes(file.type)){setAccountMessage("Please choose a PNG, JPG or WebP image.");e.target.value="";return;}const reader=new FileReader();reader.onload=()=>{setLogoDataUrl(String(reader.result));setAccountMessage("Logo uploaded. The QR preview is updating.");};reader.readAsDataURL(file);}}/></label>{logoDataUrl?<div className="mt-3 rounded-xl border border-line bg-paper p-3"><p className="text-xs font-bold uppercase tracking-wide text-mute">Uploaded logo preview</p><img src={logoDataUrl} alt="Selected logo preview" className="mx-auto mt-2 size-24 rounded-lg bg-white object-contain p-2"/><button type="button" onClick={()=>setLogoDataUrl(null)} className="mt-2 w-full rounded-lg bg-card px-3 py-2 text-sm font-semibold text-accent">Remove logo</button></div>:null}</section> : <section className="mt-4 rounded-2xl border border-line bg-card p-4 shadow-card"><h2 className="font-semibold text-ink">Logo-centred QR · Pro</h2><p className="mt-1 text-sm text-mute">Logo branding is available with an active Pro or Business subscription.</p></section>}
        {mode === "barcode" ? (
          <button
            type="button"
            aria-pressed={showText}
            onClick={() => setShowText((value) => !value)}
            className="mt-3 flex min-h-11 w-full items-center justify-between gap-3 rounded-xl bg-paper px-3 text-left text-sm font-semibold text-ink"
          >
            Show the words under the barcode
            <span
              aria-hidden="true"
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${showText ? "bg-accent" : "bg-line"}`}
            >
              <span
                className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-card shadow-card transition-transform ${showText ? "translate-x-5" : ""}`}
              />
            </span>
          </button>
        ) : null}

        <button type="button" disabled={saving||!message.trim()||(protectOutput&&(!session||(activePlan==="free"&&session.user.app_metadata?.role!=="admin")||(mode==="qr"?pinValue.length<4:barcodePinValue.length<4)))} onClick={()=>{if(protectOutput){if(mode==="qr")void handleProtectedCode();else void handleProtectedBarcode();}else{setOutputPayload(null);setStatus("");setGenerationRequested(true);}}} className="mt-4 min-h-12 w-full rounded-xl bg-accent px-4 font-semibold text-on-accent disabled:opacity-40">{saving?"Preparing your code…":protectOutput?"Create protected "+(mode==="qr"?"QR code":"barcode"):"Generate "+(mode==="qr"?"QR code":"barcode")}</button>
        <div className="mt-4 text-center">
          <p id="note" className="font-semibold text-warn" role="status">
            {note}
          </p>
          {dataUrl ? (
            <img
              id="code-img"
              src={dataUrl}
              alt={mode === "qr" ? "QR code of your message" : "Barcode of your message"}
              className="mx-auto mt-3 max-w-full rounded-xl bg-code p-3"
            />
          ) : (
            !note && (
              <p className="py-10 text-mute">Your code will appear here.</p>
            )
          )}
          {dataUrl ? (
            <p className="mt-3 text-sm text-mute">
              If Download opens the picture instead of saving it, press and hold, then Save to
              Photos.
            </p>
          ) : null}
        </div>

        <div className="mt-4 flex flex-col gap-2">
          <div className="flex gap-2">
            <ActionButton disabled={!dataUrl} onClick={() => void copyGeneratedCode()}>
              <Copy className="size-4" aria-hidden="true" />
              {mode === "qr" ? "Copy QR image" : "Copy barcode image"}
            </ActionButton>
            <ActionButton
              disabled={!dataUrl}
              onClick={() => {
                if (!dataUrl) return;
                setStatus("");
                downloadCode(dataUrl, name);
                void logAnalytics("download");
              }}
            >
              <Download className="size-4" aria-hidden="true" />
              Download
            </ActionButton>
            {canShare ? (
              <ActionButton disabled={!dataUrl} onClick={() => void onShare()}>
                <Share2 className="size-4" aria-hidden="true" />
                Share
              </ActionButton>
            ) : null}
          </div>
          <ActionButton
            disabled={!dataUrl}
            onClick={() => {
              if (!dataUrl) return;
              setStatus("");
              printCode(dataUrl);
              void logAnalytics("print");
            }}
          >
            <Printer className="size-4" aria-hidden="true" />
            Print
          </ActionButton>
        </div>
        <p className="mt-2 text-sm text-mute" role="status">
          {status}
        </p>
      </section>


      <p className="mt-4 text-sm text-pretty text-mute">
        Use QR codes for long messages. Barcodes only fit short text (up to 40 letters, numbers,
        or basic symbols). Do not put passwords or private details in a code: anyone who scans it
        can read it.
      </p>
      <section id="protected-barcode-unlock" className="mt-4 rounded-2xl border border-line bg-card p-4 shadow-card">
        <div className="flex items-center gap-2"><LockKeyhole className="size-5 text-accent"/><h2 className="font-semibold text-ink">Unlock a protected barcode</h2></div>
        <p className="mt-1 text-sm text-mute">Scan the barcode with your phone, copy the 36-character ID it displays, then enter it here with the PIN.</p>
        <input value={barcodeLookupId} onChange={e=>setBarcodeLookupId(e.target.value.trim())} placeholder="Paste barcode ID" className="mt-3 min-h-11 w-full rounded-lg bg-paper px-3 text-sm text-ink"/>
        <input value={barcodeLookupPin} onChange={e=>setBarcodeLookupPin(e.target.value.replace(/\D/g,"").slice(0,8))} inputMode="numeric" maxLength={8} placeholder="Enter 4–8 digit PIN" className="mt-2 min-h-11 w-full rounded-lg bg-paper px-3 text-sm text-ink"/>
        <button type="button" disabled={!barcodeLookupId.trim()||barcodeLookupPin.length<4} onClick={()=>void unlockProtectedBarcode()} className="mt-2 min-h-11 w-full rounded-lg bg-accent font-semibold text-on-accent disabled:opacity-40">Unlock barcode</button>
        {barcodeLookupError?<p role="alert" className="mt-2 text-sm text-warn">{barcodeLookupError}</p>:null}
        {barcodeLookupResult?<div className="mt-3 rounded-xl bg-paper p-3"><p className="text-xs font-bold uppercase text-accent">{barcodeLookupLabel}</p><p className="mt-1 whitespace-pre-wrap break-words text-ink">{barcodeLookupResult}</p></div>:null}
      </section>

      {activePlan === "free" ? <div className="mx-auto mt-6 max-w-4xl">{<section className="mt-5 rounded-2xl border border-line bg-card p-4 shadow-card">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">Unlock more</p>
            <h2 className="mt-1 font-display text-2xl text-ink">King Codes Pro</h2>
            <p className="mt-1 text-sm text-mute">More control, stronger privacy and branded codes.</p>
          </div>
          <span className="rounded-xl bg-paper p-2 text-accent"><Crown className="size-6" /></span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <PremiumTile icon={<Sparkles className="size-4" />} title="Logo QR codes" detail="Your logo in the centre" onClick={() => setUpgradeFeature("Logo-branded QR codes")} />
          <PremiumTile icon={<LockKeyhole className="size-4" />} title="PIN protection" detail="Control who can view" onClick={() => setUpgradeFeature("PIN-protected codes")} />
          <PremiumTile icon={<ShieldCheck className="size-4" />} title="Secure sharing" detail="Private code destinations" onClick={() => setUpgradeFeature("Secure sharing")} />
          <PremiumTile icon={<Building2 className="size-4" />} title="Business tools" detail="Attendance and reports" onClick={() => setUpgradeFeature("Business tools")} />
        </div>
        <button type="button" onClick={() => setUpgradeFeature("King Codes Pro and Business plans")} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 font-semibold text-on-accent">
          Explore Pro & Business <ArrowRight className="size-4" />
        </button>
        <details className="mt-4 rounded-xl border border-line p-3">
          <summary className="cursor-pointer list-none font-semibold text-ink">Plans, prices and activation</summary>
          {billingConfig ? <>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-paper p-3"><p className="text-xs font-bold text-accent">PRO</p><p className="mt-1 text-lg font-bold text-ink">₦{(billingPeriod === "monthly" ? billingConfig.pro_monthly_ngn : billingConfig.pro_yearly_ngn).toLocaleString("en-NG")}</p><p className="text-xs text-mute">{billingPeriod === "monthly" ? "30 days" : "365 days"}</p></div>
              <div className="rounded-lg bg-paper p-3"><p className="text-xs font-bold text-accent">BUSINESS</p><p className="mt-1 text-lg font-bold text-ink">₦{(billingPeriod === "monthly" ? billingConfig.business_monthly_ngn : billingConfig.business_yearly_ngn).toLocaleString("en-NG")}</p><p className="text-xs text-mute">{billingPeriod === "monthly" ? "30 days" : "365 days"} · Up to {billingConfig.business_employee_limit} staff</p></div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2"><ModeButton pressed={billingPeriod === "monthly"} onClick={() => setBillingPeriod("monthly")}>Monthly</ModeButton><ModeButton pressed={billingPeriod === "yearly"} onClick={() => setBillingPeriod("yearly")}>Yearly</ModeButton></div>
            {billingConfig.payment_enabled && billingConfig.bank_name && billingConfig.account_name && billingConfig.account_number ? <div className="mt-4 rounded-xl border border-line bg-paper p-3">
              <h3 className="font-semibold text-ink">Official payment account</h3>
              <p className="mt-1 text-xs text-mute">Transfer the exact plan amount to this account, then submit your payment reference for verification to 07064242015 on WhatsApp.</p>
              <div className="mt-3 space-y-3">
                <div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="text-xs text-mute">Bank / wallet</p><p className="font-semibold text-ink">{billingConfig.bank_name}</p></div><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(billingConfig.bank_name||"");toast.success("Bank name copied.");}catch{toast.error("Could not copy. Please copy it manually.");}}} className="shrink-0 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink"><Copy className="mr-1 inline size-3.5"/>Copy</button></div>
                <div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="text-xs text-mute">Account name</p><p className="font-semibold text-ink">{billingConfig.account_name}</p></div><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(billingConfig.account_name||"");toast.success("Account name copied.");}catch{toast.error("Could not copy. Please copy it manually.");}}} className="shrink-0 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink"><Copy className="mr-1 inline size-3.5"/>Copy</button></div>
                <div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="text-xs text-mute">Account number</p><p className="text-xl font-bold tracking-wider text-ink">{billingConfig.account_number}</p></div><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(billingConfig.account_number||"");toast.success("Account number copied.");}catch{toast.error("Could not copy. Please copy it manually.");}}} className="shrink-0 rounded-lg bg-accent px-3 py-2 text-xs font-bold text-on-accent"><Copy className="mr-1 inline size-3.5"/>Copy</button></div>
              </div>
            </div> : <p className="mt-3 rounded-lg border border-line p-3 text-sm text-mute">{billingConfig.payment_enabled ? "Payment account details are temporarily unavailable. Please contact King Codes support before transferring." : "Payments are not open yet. Please do not send money."}</p>}
            <p className="mt-2 text-xs text-mute">After payment verification, subscriptions run for 30 or 365 days. A 3-day grace period applies after expiry.</p>
          </> : <p className="mt-2 text-sm text-mute">{billingMessage || "Loading approved plan prices…"}</p>}
        </details>
      </section>}</div> : null}

      {session ? <section id="tools" className="mt-4 scroll-mt-20 rounded-2xl border border-line bg-card p-4 shadow-card">
        <div className="flex items-center gap-2"><Sparkles className="size-5 text-accent"/><h2 className="font-display text-xl text-ink">Bulk QR generator</h2><span className="rounded-full bg-paper px-2 py-1 text-xs font-bold text-accent">PRO</span></div>
        <p className="mt-1 text-sm text-mute">Paste CSV data or upload a .csv file. Use two columns: Label and Payload. Generate up to 100 QR codes in one batch.</p>
        <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-dashed border-line bg-paper px-3 text-sm font-semibold text-ink">Upload CSV<input type="file" accept=".csv,text/csv" className="sr-only" onChange={e=>{const file=e.target.files?.[0];if(!file)return;const reader=new FileReader();reader.onload=()=>setBulkCsv(String(reader.result||""));reader.readAsText(file);e.target.value="";}}/></label>
        <textarea value={bulkCsv} onChange={e=>setBulkCsv(e.target.value)} rows={6} className="mt-3 w-full rounded-lg bg-paper p-3 font-mono text-xs text-ink" placeholder={"Label,Payload\nWebsite,https://example.com"}/>
        {activePlan!=="free"||session.user.app_metadata?.role==="admin" ? <button type="button" disabled={bulkBusy} onClick={()=>void handleBulkQr()} className="mt-3 min-h-11 w-full rounded-lg bg-accent font-semibold text-on-accent disabled:opacity-40">{bulkBusy?"Generating and saving…":"Generate and save QR codes"}</button> : <button type="button" onClick={()=>setUpgradeFeature("Bulk QR generation")} className="mt-3 min-h-11 w-full rounded-lg bg-accent font-semibold text-on-accent">Upgrade to Pro to generate</button>}
        {bulkItems.length?<><p className="mt-3 text-sm font-semibold text-ink">{bulkItems.length} QR codes ready</p><button type="button" onClick={()=>{try{printBulkQr(bulkItems);}catch(e){setAccountMessage(e instanceof Error?e.message:"Could not open print sheet.");}}} className="mt-2 min-h-11 w-full rounded-lg bg-paper font-semibold text-ink">Print / Save all as PDF</button><div className="mt-3 grid grid-cols-2 gap-3">{bulkItems.slice(0,8).map((item,i)=><div key={i} className="rounded-lg bg-paper p-2"><img src={item.dataUrl} alt={item.label} className="mx-auto size-28"/><p className="truncate text-center text-xs font-semibold text-ink">{item.label}</p></div>)}</div></>:null}
      </section> : null}

      {session && (activePlan === "pro" || activePlan === "business" || session.user.app_metadata?.role === "admin") ? <section className="mt-4 rounded-2xl border border-line bg-card p-4 shadow-card">
        <div className="flex items-center justify-between gap-2"><h2 className="font-display text-xl text-ink">Dynamic QR · Scan tracking</h2><span className="rounded-full bg-paper px-2 py-1 text-xs font-bold text-accent">PRO</span></div>
        <p className="mt-1 text-sm text-mute">Change the destination later without reprinting the QR. Track scans and set expiry or scan limits.</p>
        <label className="mt-3 block text-xs font-semibold text-mute">QR name</label><input value={dynamicLabel} onChange={e=>setDynamicLabel(e.target.value)} maxLength={80} className="mt-1 min-h-11 w-full rounded-lg bg-paper px-3 text-sm text-ink"/>
        <label className="mt-3 block text-xs font-semibold text-mute">Destination URL</label><input value={dynamicDestination} onChange={e=>setDynamicDestination(e.target.value)} type="url" placeholder="https://example.com/page" className="mt-1 min-h-11 w-full rounded-lg bg-paper px-3 text-sm text-ink"/>
        <div className="mt-3 grid grid-cols-2 gap-2"><div><label className="block text-xs font-semibold text-mute">Maximum scans (optional)</label><input value={dynamicMaxScans} onChange={e=>setDynamicMaxScans(e.target.value.replace(/\D/g,"").slice(0,7))} inputMode="numeric" placeholder="Unlimited" className="mt-1 min-h-11 w-full rounded-lg bg-paper px-3 text-sm text-ink"/></div><div><label className="block text-xs font-semibold text-mute">Expires (optional)</label><input type="datetime-local" value={dynamicExpiry} onChange={e=>setDynamicExpiry(e.target.value)} className="mt-1 min-h-11 w-full min-w-0 rounded-lg bg-paper px-2 text-xs text-ink"/></div></div>
        <button type="button" disabled={dynamicBusy||!dynamicDestination.trim().startsWith("http")} onClick={()=>void handleCreateDynamicLink()} className="mt-3 min-h-11 w-full rounded-lg bg-accent font-semibold text-on-accent disabled:opacity-40">{dynamicBusy?(editingDynamicId?"Saving…":"Creating…"):(editingDynamicId?"Save destination update":"Create dynamic QR")}</button>
        <div className="mt-4 border-t border-line pt-3"><div className="flex items-center justify-between"><h3 className="font-semibold text-ink">Your dynamic links</h3><button type="button" onClick={()=>void listDynamicLinks().then(setDynamicLinks)} className="text-xs font-semibold text-accent">Refresh</button></div>
        {dynamicLinks.slice(0,8).map(link=><div key={link.id} className="mt-2 rounded-lg bg-paper p-3"><div className="flex items-center justify-between gap-2"><p className="truncate text-sm font-semibold text-ink">{link.label}</p><span className="shrink-0 text-xs font-bold text-accent">{link.scan_count} scans</span></div><p className="mt-1 break-all text-xs text-mute">king-codes.vercel.app/r/{link.slug}</p><button type="button" onClick={()=>{setMessage(`https://king-codes.vercel.app/r/${link.slug}`);setMode("qr");}} className="mt-2 rounded-lg bg-card px-3 py-2 text-xs font-semibold text-ink">Load QR for download</button><button type="button" onClick={()=>{setEditingDynamicId(link.id);setDynamicLabel(link.label);setDynamicDestination(link.destination_url);}} className="ml-2 mt-2 rounded-lg bg-card px-3 py-2 text-xs font-semibold text-accent">Edit destination</button></div>)}
        {!dynamicLinks.length?<p className="mt-2 text-xs text-mute">No dynamic links yet.</p>:null}</div>
      </section> : session ? <section className="mt-4 rounded-2xl border border-line bg-card p-4 shadow-card"><h2 className="font-semibold text-ink">Dynamic QR · Pro</h2><p className="mt-1 text-sm text-mute">Track scans, update destinations and set expiry or scan limits with Pro.</p><button type="button" onClick={()=>setUpgradeFeature("Dynamic QR and scan tracking")} className="mt-3 min-h-11 w-full rounded-lg bg-accent font-semibold text-on-accent">View Pro plan</button></section> : null}
      {session ? <section className="mt-4 rounded-2xl border border-line bg-card p-4 shadow-card">
        <div className="flex items-center gap-2"><Building2 className="size-5 text-accent"/><h2 className="font-display text-xl text-ink">Digital business card</h2></div>
        <p className="mt-1 text-sm text-mute">Create a QR code that lets people save your contact directly to their phone.</p>
        <input value={cardName} onChange={e=>setCardName(e.target.value)} placeholder="Full name *" className="mt-3 min-h-11 w-full rounded-lg bg-paper px-3 text-sm text-ink"/>
        <div className="mt-2 grid grid-cols-2 gap-2"><input value={cardCompany} onChange={e=>setCardCompany(e.target.value)} placeholder="Company" className="min-h-11 min-w-0 rounded-lg bg-paper px-3 text-sm text-ink"/><input value={cardTitle} onChange={e=>setCardTitle(e.target.value)} placeholder="Job title" className="min-h-11 min-w-0 rounded-lg bg-paper px-3 text-sm text-ink"/></div>
        <div className="mt-2 grid grid-cols-2 gap-2"><input value={cardPhone} onChange={e=>setCardPhone(e.target.value)} placeholder="Phone number" className="min-h-11 min-w-0 rounded-lg bg-paper px-3 text-sm text-ink"/><input type="email" value={cardEmail} onChange={e=>setCardEmail(e.target.value)} placeholder="Email address" className="min-h-11 min-w-0 rounded-lg bg-paper px-3 text-sm text-ink"/></div>
        <input value={cardWebsite} onChange={e=>setCardWebsite(e.target.value)} placeholder="Website (https://...)" className="mt-2 min-h-11 w-full rounded-lg bg-paper px-3 text-sm text-ink"/>
        <button type="button" disabled={cardBusy||!cardName.trim()} onClick={()=>void handleBusinessCard()} className="mt-3 min-h-11 w-full rounded-lg bg-accent font-semibold text-on-accent disabled:opacity-40">{cardBusy?"Creating…":"Create contact QR"}</button>
      </section> : null}


      {session ? <section className="mt-4 rounded-2xl border border-line bg-card p-4 shadow-card">
        <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><Building2 className="size-5 text-accent"/><h2 className="font-display text-xl text-ink">Inventory & barcodes</h2></div><span className="rounded-full bg-paper px-2 py-1 text-xs font-bold text-accent">PRO</span></div>
        <p className="mt-1 text-sm text-mute">Register products, generate printable Code 128 barcodes, monitor stock and record incoming or outgoing quantities.</p>
        {activePlan==="free"&&session.user.app_metadata?.role!=="admin" ? <button type="button" onClick={()=>setUpgradeFeature("Inventory barcode management")} className="mt-3 min-h-11 w-full rounded-lg bg-accent font-semibold text-on-accent">Unlock inventory with Pro</button> : <>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <input value={inventoryName} onChange={e=>setInventoryName(e.target.value)} placeholder="Product name *" className="min-h-11 min-w-0 rounded-lg bg-paper px-3 text-sm text-ink"/>
            <input value={inventorySku} onChange={e=>setInventorySku(e.target.value)} placeholder="SKU / barcode *" className="min-h-11 min-w-0 rounded-lg bg-paper px-3 text-sm text-ink"/>
            <input value={inventoryQty} onChange={e=>setInventoryQty(e.target.value.replace(/\D/g,"").slice(0,7))} inputMode="numeric" placeholder="Opening quantity" className="min-h-11 min-w-0 rounded-lg bg-paper px-3 text-sm text-ink"/>
            <input value={inventoryThreshold} onChange={e=>setInventoryThreshold(e.target.value.replace(/\D/g,"").slice(0,7))} inputMode="numeric" placeholder="Low-stock alert at" className="min-h-11 min-w-0 rounded-lg bg-paper px-3 text-sm text-ink"/>
          </div>
          <input value={inventoryUnit} onChange={e=>setInventoryUnit(e.target.value)} placeholder="Unit (pcs, boxes, kg…)" className="mt-2 min-h-11 w-full rounded-lg bg-paper px-3 text-sm text-ink"/>
          <button type="button" disabled={inventoryBusy||!inventoryName.trim()||!inventorySku.trim()} onClick={()=>void handleAddInventoryProduct()} className="mt-2 min-h-11 w-full rounded-lg bg-accent font-semibold text-on-accent disabled:opacity-40">{inventoryBusy?"Saving…":"Add product & create barcode"}</button>
          <div className="mt-4 flex items-center justify-between gap-2"><h3 className="font-semibold text-ink">Stock overview</h3><button type="button" onClick={()=>void refreshInventory()} className="text-xs font-semibold text-accent">Refresh</button></div>
          <div className="mt-2 grid grid-cols-3 gap-2"><div className="rounded-lg bg-paper p-3"><p className="text-lg font-bold text-ink">{inventoryProducts.length}</p><p className="text-xs text-mute">Products</p></div><div className="rounded-lg bg-paper p-3"><p className="text-lg font-bold text-ink">{inventoryProducts.reduce((n,p)=>n+p.quantity,0).toLocaleString()}</p><p className="text-xs text-mute">Units in stock</p></div><div className="rounded-lg bg-paper p-3"><p className="text-lg font-bold text-ink">{inventoryProducts.filter(p=>p.quantity<=p.low_stock_threshold).length}</p><p className="text-xs text-mute">Low stock</p></div></div>
          <input value={inventorySearch} onChange={e=>setInventorySearch(e.target.value)} placeholder="Search product, SKU or barcode…" className="mt-3 min-h-11 w-full rounded-lg bg-paper px-3 text-sm text-ink"/>
          <div className="mt-2 space-y-2">{inventoryProducts.filter(p=>(p.name+" "+p.sku+" "+p.barcode_value).toLowerCase().includes(inventorySearch.toLowerCase())).map(product=><article key={product.id} className="rounded-xl border border-line bg-paper p-3">
            <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="font-semibold text-ink">{product.name}</p><p className="text-xs text-mute">SKU: {product.sku}</p></div><span className={product.quantity<=product.low_stock_threshold?"shrink-0 rounded-full bg-red-100 px-2 py-1 text-xs font-bold text-red-700":"shrink-0 rounded-full bg-card px-2 py-1 text-xs font-bold text-ink"}>{product.quantity} {product.unit}</span></div>
            {product.quantity<=product.low_stock_threshold?<p className="mt-1 text-xs font-semibold text-red-700">Low stock · alert at {product.low_stock_threshold}</p>:null}
            {inventoryBarcodes[product.id]?<img src={inventoryBarcodes[product.id]} alt={"Barcode "+product.sku} className="mt-2 h-20 w-full bg-white object-contain"/>:<button type="button" onClick={async()=>{const maker=await import("@/lib/make-code");setInventoryBarcodes(v=>({...v,[product.id]:maker.makeBarcode(product.barcode_value,true)}));}} className="mt-2 text-xs font-semibold text-accent">Generate barcode preview</button>}
            <div className="mt-2 flex items-center gap-2"><input value={inventoryAdjustments[product.id]||"1"} onChange={e=>setInventoryAdjustments(v=>({...v,[product.id]:e.target.value.replace(/\D/g,"").slice(0,7)}))} inputMode="numeric" aria-label={"Quantity adjustment for "+product.name} className="min-h-10 w-20 rounded-lg bg-card px-2 text-sm text-ink"/><button type="button" disabled={inventoryBusy} onClick={()=>void handleInventoryAdjustment(product,1)} className="min-h-10 flex-1 rounded-lg bg-accent px-2 text-xs font-semibold text-on-accent">+ Receive stock</button><button type="button" disabled={inventoryBusy||product.quantity===0} onClick={()=>void handleInventoryAdjustment(product,-1)} className="min-h-10 flex-1 rounded-lg bg-card px-2 text-xs font-semibold text-ink">− Remove stock</button></div>
            {inventoryBarcodes[product.id]?<button type="button" onClick={()=>{const a=document.createElement("a");a.href=inventoryBarcodes[product.id];a.download=product.sku+"-barcode.png";a.click();}} className="mt-2 min-h-9 w-full rounded-lg bg-card text-xs font-semibold text-accent">Download barcode PNG</button>:null}
          </article>)}
          {!inventoryProducts.length?<p className="rounded-lg bg-paper p-3 text-sm text-mute">No products yet. Add your first item above.</p>:null}
          </div>
        </>}
      </section> : null}

      {session ? <section className="mt-4 rounded-2xl border border-line bg-card p-4 shadow-card"><div className="flex items-center justify-between"><h2 className="font-semibold text-ink">Analytics · 30 days</h2><button type="button" onClick={()=>void getAnalytics(30).then(setAnalytics).catch(e=>setAccountMessage(e instanceof Error?e.message:"Analytics unavailable."))} className="rounded-lg bg-paper px-3 py-2 text-xs font-semibold text-ink">Refresh</button></div><div className="mt-3 grid grid-cols-4 gap-2">{["created","download","share","scan"].map(k=><div key={k} className="rounded-lg bg-paper p-3"><p className="text-lg font-bold text-ink">{analytics.filter(x=>x.event_type===k).length}</p><p className="text-xs capitalize text-mute">{k}</p></div>)}</div></section>:null}
      {session ? <section className="mt-4 rounded-2xl border border-line bg-card p-4 shadow-card"><h2 className="font-semibold text-ink">Contact King Codes Support</h2><p className="mt-1 text-xs text-mute">Send a question or report a problem with your account.</p><input value={supportSubject} onChange={e=>setSupportSubject(e.target.value)} maxLength={120} placeholder="Subject" className="mt-3 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink"/><textarea value={supportMessage} onChange={e=>setSupportMessage(e.target.value)} maxLength={4000} rows={3} placeholder="Describe what happened…" className="mt-2 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink"/><button type="button" disabled={supportBusy||supportSubject.trim().length<3||supportMessage.trim().length<5} onClick={()=>void sendSupportRequest()} className="mt-2 w-full rounded-lg bg-accent px-3 py-3 text-sm font-semibold text-on-accent disabled:opacity-40">{supportBusy?"Sending…":"Send support request"}</button></section>:null}
      {session?.user.app_metadata?.role==="admin" ? <section className="mt-4 rounded-2xl border border-line bg-card p-4 shadow-card">
        <div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-ink">King Codes · Admin Control Centre</h2><p className="text-xs text-mute">Owner administration · secured server-side</p></div><button type="button" onClick={()=>void refreshAdmin()} disabled={adminBusy} className="rounded-lg bg-paper px-3 py-2 text-xs font-semibold text-ink">{adminBusy?"Refreshing…":"Refresh"}</button></div>
        {adminMessage?<p className="mt-2 text-sm text-ink">{adminMessage}</p>:null}
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">{(["overview","users","payments","support","billing"] as const).map(tab=><button key={tab} type="button" onClick={()=>setAdminSection(tab)} className={`rounded-lg px-2 py-2 text-xs font-semibold capitalize ${adminSection===tab?"bg-accent text-on-accent":"bg-paper text-ink"}`}>{tab}</button>)}</div>
        {adminSection==="overview"?<div className="mt-4 grid grid-cols-3 gap-2"><div className="rounded-xl bg-paper p-3"><p className="text-xl font-bold text-ink">{adminOverview?.total_users??"—"}</p><p className="text-xs text-mute">Accounts loaded</p></div><div className="rounded-xl bg-paper p-3"><p className="text-xl font-bold text-ink">{adminPayments.length}</p><p className="text-xs text-mute">Pending payments</p></div><div className="rounded-xl bg-paper p-3"><p className="text-xl font-bold text-ink">{adminOverview?.tickets.filter(t=>t.status!=="resolved").length??"—"}</p><p className="text-xs text-mute">Open support</p></div></div>:null}
        {adminSection==="users"?<div className="mt-3"><input value={adminSearch} onChange={e=>setAdminSearch(e.target.value)} placeholder="Search name or email" className="w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink"/><label className="mt-2 block text-xs text-mute">Subscription duration in days <input type="number" min="1" max="3650" value={adminDays} onChange={e=>setAdminDays(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink"/></label><div className="mt-3 space-y-2">{adminOverview?.users.filter(u=>(u.email+" "+u.display_name).toLowerCase().includes(adminSearch.toLowerCase())).map(u=><div key={u.id} className="rounded-xl bg-paper p-3"><p className="font-semibold text-ink">{u.display_name||"Unnamed account"}</p><p className="text-xs text-mute">{u.email} · {u.account_type}</p><p className="mt-1 text-xs text-mute">Current: {u.subscription.plan} / {u.subscription.status}{u.subscription.expires_at?" · ends "+new Date(u.subscription.expires_at).toLocaleDateString():""}</p><div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={()=>void saveAdminPlan(u.id,"pro","active")} className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-on-accent">Activate Pro</button><button type="button" onClick={()=>void saveAdminPlan(u.id,"business","active")} className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-on-accent">Activate Business</button><button type="button" onClick={()=>void saveAdminPlan(u.id,"free","free")} className="rounded-lg bg-card px-3 py-2 text-xs font-semibold text-ink">Set Free</button></div></div>)}</div></div>:null}
        {adminSection==="payments"?<div className="mt-3 space-y-2">{adminOverview?.payments.map(p=><div key={p.id} className="rounded-xl bg-paper p-3"><p className="font-semibold text-ink">{p.plan.toUpperCase()} · ₦{Number(p.amount).toLocaleString("en-NG")}</p><p className="text-xs text-mute">{adminOverview.users.find(u=>u.id===p.user_id)?.email||p.user_id} · {p.billing_period} · {p.payment_reference} · {p.status}</p>{p.status==="pending"?<div className="mt-2 flex gap-2"><button type="button" onClick={()=>void adminReviewPayment(p.id,"approved").then(refreshAdmin).catch(e=>setAdminMessage(e instanceof Error?e.message:"Approval failed."))} className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-on-accent">Approve</button><button type="button" onClick={()=>void adminReviewPayment(p.id,"rejected").then(refreshAdmin).catch(e=>setAdminMessage(e instanceof Error?e.message:"Rejection failed."))} className="rounded-lg bg-card px-3 py-2 text-xs font-semibold text-ink">Reject</button></div>:null}</div>)}{!adminOverview?.payments.length?<p className="text-sm text-mute">No payment requests yet.</p>:null}</div>:null}
        {adminSection==="support"?<div className="mt-3 space-y-2">{adminOverview?.tickets.map(t=><div key={t.id} className="rounded-xl bg-paper p-3"><p className="font-semibold text-ink">{t.subject}</p><p className="text-xs text-mute">{adminOverview.users.find(u=>u.id===t.user_id)?.email||t.user_id} · {new Date(t.created_at).toLocaleString()}</p><p className="mt-2 whitespace-pre-wrap text-sm text-ink">{t.message}</p><textarea defaultValue={t.admin_note||""} id={`ticket-${t.id}`} placeholder="Internal reply / note" className="mt-2 w-full rounded-lg border border-line bg-card p-2 text-sm text-ink"/><div className="mt-2 flex flex-wrap gap-2">{(["open","in_progress","resolved"] as const).map(st=><button key={st} type="button" onClick={()=>{const el=document.getElementById(`ticket-${t.id}`) as HTMLTextAreaElement|null;void saveAdminTicket(t.id,st,el?.value||"");}} className={`rounded-lg px-3 py-2 text-xs font-semibold capitalize ${t.status===st?"bg-accent text-on-accent":"bg-card text-ink"}`}>{st.replace("_"," ")}</button>)}</div></div>)}{!adminOverview?.tickets.length?<p className="text-sm text-mute">No support requests yet.</p>:null}</div>:null}
        {adminSection==="billing"?<div className="mt-3 space-y-2"><p className="text-xs text-mute">Edit plan prices and the bank details displayed to customers. Payments remain manually verified.</p>{(["pro_monthly_ngn","pro_yearly_ngn","business_monthly_ngn","business_yearly_ngn"] as const).map(k=><label key={k} className="block text-xs capitalize text-mute">{k.replaceAll("_"," ")}<input type="number" min="1" value={adminBilling[k]} onChange={e=>setAdminBilling(v=>({...v,[k]:Number(e.target.value)}))} className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink"/></label>)}{(["bank_name","account_name","account_number"] as const).map(k=><label key={k} className="block text-xs capitalize text-mute">{k.replaceAll("_"," ")}<input value={adminBilling[k]} onChange={e=>setAdminBilling(v=>({...v,[k]:e.target.value}))} className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink"/></label>)}<label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={adminBilling.payment_enabled} onChange={e=>setAdminBilling(v=>({...v,payment_enabled:e.target.checked}))}/> Enable payment submissions</label><button type="button" onClick={()=>void saveAdminBilling()} className="w-full rounded-lg bg-accent px-3 py-3 text-sm font-semibold text-on-accent">Save billing settings</button></div>:null}
      </section>:null}
      {upgradeFeature ? <UpgradeNotice feature={upgradeFeature} onClose={() => setUpgradeFeature(null)} /> : null}
      <InstallCard />
    </main>
  );
}


function PremiumTile({ icon, title, detail, onClick }: { icon: ReactNode; title: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-24 flex-col items-start rounded-xl border border-line bg-paper p-3 text-left transition-colors hover:border-accent">
      <span className="text-accent">{icon}</span>
      <span className="mt-2 text-sm font-bold text-ink">{title}</span>
      <span className="text-xs text-mute">{detail}</span>
    </button>
  );
}

function UpgradeNotice({ feature, onClose }: { feature: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center" role="presentation" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-labelledby="upgrade-title" onClick={(event) => event.stopPropagation()} className="w-full max-w-md rounded-3xl bg-card p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <span className="rounded-xl bg-paper p-2 text-accent"><Crown className="size-6" /></span>
          <button type="button" onClick={onClose} className="rounded-full px-3 py-2 text-sm font-semibold text-mute">Close</button>
        </div>
        <h2 id="upgrade-title" className="mt-4 font-display text-2xl text-ink">Unlock {feature}</h2>
        <p className="mt-2 text-sm leading-6 text-mute">This is a King Codes Pro or Business feature. Premium access will be activated after your payment is verified by the King Codes administrator.</p>
        <div className="mt-4 rounded-2xl border border-line bg-paper p-4">
          <p className="text-sm font-bold text-ink">How activation will work</p>
          <ul className="mt-2 space-y-2 text-sm text-mute">
            <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-accent" /> Choose a plan and view the official payment instructions.</li>
            <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-accent" /> Submit your payment reference for verification.</li>
            <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-accent" /> The administrator approves and activates your account.</li>
          </ul>
        </div>
        <p className="mt-3 text-xs text-mute">Payments and account activation are not connected in this preview. No payment should be made using this screen.</p>
        <button type="button" onClick={onClose} className="mt-4 min-h-12 w-full rounded-xl bg-accent font-semibold text-on-accent">Continue with Free</button>
      </section>
    </div>
  );
}

function ModeButton({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`min-h-11 rounded-xl px-3 font-semibold transition-colors ${
        pressed ? "bg-accent text-on-accent" : "bg-paper text-ink shadow-card"
      }`}
    >
      {children}
    </button>
  );
}

function ActionButton({
  disabled,
  onClick,
  children,
}: {
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-paper px-3 font-semibold text-ink shadow-card transition-colors enabled:hover:bg-line disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function InstallCard() {
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);
  const [steps, setSteps] = useState("");

  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(INSTALL_KEY) === "1";
    } catch {
      seen = false;
    }
    if (seen || isInstalled()) setHidden(true);
    setSteps(installSteps());
  }, []);

  function dismiss() {
    setHidden(true);
    try {
      localStorage.setItem(INSTALL_KEY, "1");
    } catch {
      /* ignore */
    }
  }

  if (hidden) return null;

  return (
    <section className="mt-4 rounded-2xl bg-card p-4 shadow-card">
      <h2 className="font-semibold text-ink">Put King Codes on your phone</h2>
      {open ? (
        <div className="mt-2">
          <p className="text-pretty text-ink">{steps}</p>
          <p className="mt-2 text-pretty text-mute">
            There is no file to install, and the zip is not the app. Publish this page, then open
            that link in Safari or Chrome. If it is open inside this chat or another app, the
            home-screen option will not appear.
          </p>
          <button
            type="button"
            onClick={dismiss}
            className="mt-3 min-h-11 w-full rounded-xl bg-accent font-semibold text-on-accent"
          >
            Done
          </button>
        </div>
      ) : (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="min-h-11 flex-1 rounded-xl bg-accent font-semibold text-on-accent"
          >
            Show me how
          </button>
          <button
            type="button"
            onClick={dismiss}
            className="min-h-11 flex-1 rounded-xl bg-paper font-semibold text-ink shadow-card"
          >
            Not now
          </button>
        </div>
      )}
    </section>
  );
}
