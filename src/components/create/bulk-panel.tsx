import { FileUp, Printer, Save, Archive } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DesignPanel } from "@/components/qr/design-panel";
import { Button, Field, Notice, Panel, ProBadge, Textarea } from "@/components/ui";
import { logAnalytics } from "@/lib/api/account";
import { saveCode } from "@/lib/api/codes";
import { useApp } from "@/lib/app-state";
import type { QrDesign } from "@/lib/qr/design";
import { downloadDataUrl, printImage, safeFileName, svgToPng } from "@/lib/qr/export";
import { renderQrSvg } from "@/lib/qr/render";
import { withAttribution } from "@/lib/qr/attribution";
import { dataUrlBytes, makeZip, parseBulkRows } from "@/lib/zip";

const SAMPLE = "Label,Payload\nTable 1,https://example.com/menu?table=1\nTable 2,https://example.com/menu?table=2\nFront desk,+2348000000000";
const FREE_LIMIT = 10;
const PRO_LIMIT = 200;

export function BulkPanel({ design, onDesignChange }: { design: QrDesign; onDesignChange: (d: QrDesign) => void }) {
  const { isPro, session, upgrade, subscription } = useApp();
  const attribute = !isPro && (!session || subscription !== null);
  const [csv, setCsv] = useState(SAMPLE);
  const [busy, setBusy] = useState<string | null>(null);
  const limit = isPro ? PRO_LIMIT : FREE_LIMIT;

  const rows = useMemo(() => parseBulkRows(csv, PRO_LIMIT + 1), [csv]);
  const over = rows.length > limit;
  const usable = useMemo(() => rows.slice(0, limit), [rows, limit]);

  const rendered = useMemo(
    () =>
      usable.map((row) => {
        try {
          const base = renderQrSvg(row.payload, design);
          const r = attribute ? withAttribution(base, { background: design.transparent ? null : "#FFFFFF" }) : base;
          return { ...row, ...r, error: null as string | null };
        } catch (error) {
          return { ...row, svg: "", width: 0, height: 0, modules: 0, error: error instanceof Error ? error.message : "Too long" };
        }
      }),
    [usable, design, attribute],
  );
  const good = rendered.filter((r) => !r.error);

  async function zip() {
    setBusy("zip");
    try {
      const entries = [];
      for (const r of good) {
        const png = await svgToPng(r.svg, r.width, r.height, 1000);
        entries.push({ name: safeFileName(r.label, "png"), data: dataUrlBytes(png) });
      }
      const url = URL.createObjectURL(makeZip(entries));
      downloadDataUrl(url, "king-codes-bulk.zip");
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      void logAnalytics("download", null, { source: "bulk", count: entries.length });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not build the ZIP file.");
    } finally {
      setBusy(null);
    }
  }

  async function printSheet() {
    setBusy("print");
    try {
      // Build one A4-ready sheet image: 3 columns of labelled codes.
      const cols = 3;
      const cell = 600;
      const labelH = 90;
      const rowsCount = Math.ceil(good.length / cols);
      const canvas = document.createElement("canvas");
      canvas.width = cols * cell;
      canvas.height = rowsCount * (cell + labelH);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Printing isn't supported in this browser.");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < good.length; i++) {
        const r = good[i];
        const png = await svgToPng(r.svg, r.width, r.height, cell - 80);
        const img = new Image();
        img.src = png;
        await img.decode();
        const x = (i % cols) * cell;
        const y = Math.floor(i / cols) * (cell + labelH);
        const h = ((cell - 80) * r.height) / r.width;
        ctx.drawImage(img, x + 40, y + 30, cell - 80, Math.min(h, cell - 40));
        ctx.fillStyle = "#17131f";
        ctx.font = "600 34px Arial";
        ctx.textAlign = "center";
        ctx.fillText(r.label.slice(0, 26), x + cell / 2, y + cell + 30);
      }
      printImage(canvas.toDataURL("image/png"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not prepare the print sheet.");
    } finally {
      setBusy(null);
    }
  }

  async function saveAll() {
    if (!isPro) return upgrade("Saving bulk codes to your account");
    if (!session) return toast.info("Sign in to save codes.");
    setBusy("save");
    let done = 0;
    try {
      for (const r of good) {
        const saved = await saveCode({ label: r.label, codeType: "qr", payload: r.payload, contentKind: "bulk", design });
        void logAnalytics("created", saved.id, { source: "bulk" });
        done++;
      }
      toast.success(`${done} codes saved to My codes.`);
    } catch (error) {
      toast.error(`${done} saved. ${error instanceof Error ? error.message : "The rest could not be saved."}`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="min-w-0 space-y-5">
        <Panel
          title="Bulk QR codes"
          description="One row per code: a name, then the link or text. Every code uses the design on the right."
          action={!isPro ? <ProBadge /> : null}
        >
          <Field label="Rows (CSV)" hint={`${rows.length > limit ? limit : rows.length} of up to ${limit} codes${isPro ? "" : " on Free"}.`}>
            <Textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={8} className="font-mono text-sm" spellCheck={false} />
          </Field>
          <div className="mt-3 flex flex-wrap gap-2">
            <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-card px-3 text-sm font-semibold text-ink shadow-card hover:bg-sunk">
              <FileUp className="size-4" /> Upload .csv
              <input
                type="file"
                accept=".csv,text/csv,text/plain"
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setCsv(await file.text());
                  e.target.value = "";
                }}
              />
            </label>
            <Button size="sm" variant="ghost" onClick={() => setCsv(SAMPLE)}>
              Use example
            </Button>
          </div>
          {over ? (
            <div className="mt-3">
              <Notice tone="warn">
                Only the first {limit} rows will be made.{" "}
                {!isPro ? (
                  <button type="button" className="font-semibold underline" onClick={() => upgrade("Up to 200 codes per batch")}>
                    Pro makes up to {PRO_LIMIT} at once.
                  </button>
                ) : null}
              </Notice>
            </div>
          ) : null}
        </Panel>

        <Panel title={`Preview · ${good.length} ready`}>
          {rendered.length ? (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 xl:grid-cols-6">
              {rendered.slice(0, 24).map((r, i) => (
                <figure key={i} className="min-w-0">
                  {r.error ? (
                    <div className="grid aspect-square place-items-center rounded-xl bg-danger-soft p-2 text-center text-xs text-danger">{r.error}</div>
                  ) : (
                    <div className="rounded-xl bg-white p-1.5 shadow-card [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: r.svg }} />
                  )}
                  <figcaption className="mt-1 truncate text-xs text-mute">{r.label}</figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <p className="text-sm text-mute">Add rows above to see your codes.</p>
          )}
          {rendered.length > 24 ? <p className="mt-3 text-sm text-mute">Showing 24 of {rendered.length}.</p> : null}
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="primary" disabled={!good.length} busy={busy === "zip"} onClick={() => void zip()}>
              <Archive className="size-4" /> Download all (.zip)
            </Button>
            <Button disabled={!good.length} busy={busy === "print"} onClick={() => void printSheet()}>
              <Printer className="size-4" /> Print sheet
            </Button>
            <Button variant="gold" disabled={!good.length} busy={busy === "save"} onClick={() => void saveAll()}>
              <Save className="size-4" /> Save all
            </Button>
          </div>
        </Panel>
      </div>
      <aside className="min-w-0 lg:sticky lg:top-6 lg:self-start">
        <Panel title="Design for every code">
          <DesignPanel design={design} onChange={onDesignChange} />
        </Panel>
      </aside>
    </div>
  );
}
