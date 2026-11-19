import clsx from "clsx";
import { Check, Copy, Download, FileImage, FileText, Loader2, Printer, Save, Share2, ShieldAlert, ShieldCheck } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { logAnalytics } from "@/lib/api/account";
import { copyImage, downloadDataUrl, downloadText, printImage, safeFileName, shareImage, svgToPdf, svgToPng } from "@/lib/qr/export";
import { verifyDataUrl } from "@/lib/scanner";

export type Rendered = {
  svg: string;
  width: number;
  height: number;
  /** The exact text inside the code, used for the scan check */
  text: string;
  isQr: boolean;
  transparent?: boolean;
};

type CheckState = "idle" | "checking" | "pass" | "fail" | "unknown";

export function PreviewCard({
  rendered,
  error,
  label,
  placeholder,
  savedId,
  onSave,
  saving,
  canSave,
  footer,
  caption,
}: {
  rendered: Rendered | null;
  error: string | null;
  label: string;
  placeholder: ReactNode;
  savedId?: string | null;
  onSave?: () => void;
  saving?: boolean;
  canSave?: boolean;
  footer?: ReactNode;
  caption?: ReactNode;
}) {
  const [check, setCheck] = useState<CheckState>("idle");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!rendered || !rendered.isQr) {
      setCheck("idle");
      return;
    }
    setCheck("checking");
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const png = await svgToPng(rendered.svg, rendered.width, rendered.height, 720);
        const verdict = await verifyDataUrl(png, rendered.text);
        if (!cancelled) setCheck(verdict);
      } catch {
        if (!cancelled) setCheck("unknown");
      }
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [rendered]);

  async function png(size = 1200) {
    if (!rendered) throw new Error("Nothing to export yet.");
    return svgToPng(rendered.svg, rendered.width, rendered.height, size);
  }

  async function run(name: string, task: () => Promise<void>) {
    setBusy(name);
    try {
      await task();
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      toast.error(error instanceof Error && error.message !== "copy-unsupported" ? error.message : "That isn't supported in this browser. Use Download instead.");
    } finally {
      setBusy(null);
    }
  }

  const name = (ext: string) => safeFileName(label || (rendered?.isQr ? "qr-code" : "barcode"), ext);

  return (
    <div className="rounded-[24px] bg-card p-4 shadow-card sm:p-5">
      <div
        className={clsx(
          "relative grid aspect-square w-full place-items-center overflow-hidden rounded-2xl p-5",
          rendered?.transparent ? "checker" : "bg-sunk",
          rendered && !rendered.isQr && "aspect-[4/3]",
        )}
      >
        {rendered ? (
          <div
            className="kc-preview w-full max-w-[340px] [&>svg]:h-auto [&>svg]:w-full [&>svg]:drop-shadow-sm"
            role="img"
            aria-label={rendered.isQr ? "QR code preview" : "Barcode preview"}
            dangerouslySetInnerHTML={{ __html: rendered.svg }}
          />
        ) : error ? (
          <p role="alert" className="max-w-[18rem] text-center text-sm font-semibold text-danger">
            {error}
          </p>
        ) : (
          <div className="max-w-[16rem] text-center text-sm text-mute">{placeholder}</div>
        )}
      </div>

      {rendered?.isQr ? (
        <div className="mt-3 flex min-h-6 items-center gap-2 text-sm" aria-live="polite">
          {check === "checking" ? (
            <>
              <Loader2 className="size-4 animate-spin text-mute" /> <span className="text-mute">Checking it scans…</span>
            </>
          ) : check === "pass" ? (
            <>
              <ShieldCheck className="size-4 text-ok" /> <span className="font-semibold text-ok">Scan check passed</span>
            </>
          ) : check === "fail" ? (
            <>
              <ShieldAlert className="size-4 text-danger" />
              <span className="font-semibold text-danger">May not scan. Increase contrast or shrink the logo.</span>
            </>
          ) : check === "unknown" ? (
            <span className="text-mute">Test with your phone camera before printing.</span>
          ) : null}
        </div>
      ) : null}
      {caption ? <div className="mt-2 text-sm text-mute">{caption}</div> : null}

      <div className="mt-4 grid grid-cols-3 gap-2">
        <Button
          variant="primary"
          className="col-span-3"
          disabled={!rendered}
          busy={busy === "png"}
          onClick={() =>
            void run("png", async () => {
              downloadDataUrl(await png(), name("png"));
              void logAnalytics("download", savedId, { format: "png" });
            })
          }
        >
          <Download className="size-4" /> Download PNG
        </Button>
        <Button
          size="sm"
          disabled={!rendered}
          onClick={() =>
            void run("svg", async () => {
              downloadText(rendered!.svg, name("svg"), "image/svg+xml");
              void logAnalytics("download", savedId, { format: "svg" });
            })
          }
        >
          <FileImage className="size-4" /> SVG
        </Button>
        <Button
          size="sm"
          disabled={!rendered}
          busy={busy === "pdf"}
          onClick={() =>
            void run("pdf", async () => {
              const url = await svgToPdf(rendered!.svg, rendered!.width, rendered!.height, label);
              downloadDataUrl(url, name("pdf"));
              window.setTimeout(() => URL.revokeObjectURL(url), 4000);
              void logAnalytics("download", savedId, { format: "pdf" });
            })
          }
        >
          <FileText className="size-4" /> PDF
        </Button>
        <Button
          size="sm"
          disabled={!rendered}
          onClick={() =>
            void run("print", async () => {
              printImage(await png(1400), label);
              void logAnalytics("print", savedId);
            })
          }
        >
          <Printer className="size-4" /> Print
        </Button>
        <Button
          size="sm"
          disabled={!rendered}
          busy={busy === "copy"}
          onClick={() =>
            void run("copy", async () => {
              await copyImage(await png(800));
              toast.success("Image copied. Paste it anywhere.");
            })
          }
        >
          <Copy className="size-4" /> Copy
        </Button>
        <Button
          size="sm"
          disabled={!rendered}
          busy={busy === "share"}
          onClick={() =>
            void run("share", async () => {
              const shared = await shareImage(await png(1000), name("png"), label || "King Codes");
              if (!shared) {
                downloadDataUrl(await png(), name("png"));
                toast.info("Sharing isn't available here, so it was downloaded instead.");
              } else void logAnalytics("share", savedId);
            })
          }
        >
          <Share2 className="size-4" /> Share
        </Button>
        {onSave ? (
          <Button size="sm" variant={savedId ? "secondary" : "gold"} disabled={!rendered || !canSave || !!savedId} busy={saving} onClick={onSave}>
            {savedId ? <Check className="size-4" /> : <Save className="size-4" />} {savedId ? "Saved" : "Save"}
          </Button>
        ) : (
          <span />
        )}
      </div>
      {footer ? <div className="mt-4 border-t border-line pt-4">{footer}</div> : null}
    </div>
  );
}
