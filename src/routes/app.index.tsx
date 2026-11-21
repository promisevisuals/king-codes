import { createFileRoute, Link } from "@tanstack/react-router";
import { Barcode, Copy, Layers, Lock, QrCode, Repeat2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { KindForm, KindPicker } from "@/components/create/kind-form";
import { cleanPage, EMPTY_PAGE, PageBuilder } from "@/components/create/page-builder";
import { SequenceBuilder } from "@/components/create/sequence-builder";
import { PreviewCard, type Rendered } from "@/components/create/preview-card";
import { BulkPanel } from "@/components/create/bulk-panel";
import { DesignPanel } from "@/components/qr/design-panel";
import { Button, Field, Input, Notice, PageHeader, Panel, ProBadge, Segmented, Select, Toggle } from "@/components/ui";
import { logAnalytics } from "@/lib/api/account";
import { siteOrigin } from "@/lib/api/core";
import {
  createDynamicLink,
  createProtectedBarcode,
  createProtectedCode,
  createPublicPage,
  createSequentialQr,
  saveCode,
  updatePublicPage,
  type PublicPage,
} from "@/lib/api/codes";
import { useApp } from "@/lib/app-state";
import { OPEN_KEY, type OpenRequest } from "@/lib/handoff";
import { BARCODE_FORMATS, barcodeBlockReason, makeBarcodeSvg, type BarcodeFormat } from "@/lib/barcode";
import { defaultValues, isHttpUrl, KIND_MAP, normaliseUrl, type ContentKind } from "@/lib/qr/content";
import { DEFAULT_DESIGN, designWarnings, type QrDesign } from "@/lib/qr/design";
import { renderQrSvg } from "@/lib/qr/render";
import { withAttribution } from "@/lib/qr/attribution";

export const Route = createFileRoute("/app/")({ component: CreatePage });

type Mode = "qr" | "barcode" | "bulk";
type Issued = { payload: string; type: "dynamic" | "protected" | "page" | "sequence"; id: string; note: string };

const DRAFT_KEY = "kc-create-v2";

type Draft = {
  mode: Mode;
  kind: ContentKind;
  values: Partial<Record<ContentKind, Record<string, string>>>;
  design: QrDesign;
  label: string;
  barcode: { value: string; format: BarcodeFormat; showText: boolean; color: string };
  page: PublicPage;
};

function readDraft(): Partial<Draft> {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}") as Partial<Draft>;
  } catch {
    return {};
  }
}

function CreatePage() {
  const { session, isPro, upgrade, subscription } = useApp();
  // Free-plan codes carry a small "Made with King Codes" line. Wait for the plan before deciding, so paid users never see it flash.
  const attribute = !isPro && (!session || subscription !== null);
  const [hydrated, setHydrated] = useState(false);
  const [mode, setMode] = useState<Mode>("qr");
  const [kind, setKind] = useState<ContentKind>("url");
  const [values, setValues] = useState<Draft["values"]>({});
  const [design, setDesign] = useState<QrDesign>(DEFAULT_DESIGN);
  const [label, setLabel] = useState("");
  const [page, setPage] = useState<PublicPage>(EMPTY_PAGE);
  const [pageId, setPageId] = useState<string | null>(null);
  const [sequence, setSequence] = useState<string[]>(["", ""]);
  const [barcode, setBarcode] = useState<Draft["barcode"]>({ value: "", format: "CODE128", showText: true, color: "#000000" });

  const [dynamic, setDynamic] = useState({ on: false, maxScans: "", expiry: "" });
  const [protect, setProtect] = useState({ on: false, pin: "" });
  const [issued, setIssued] = useState<Issued | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  /* ---------- draft restore / handoff from My codes ---------- */
  useEffect(() => {
    const d = readDraft();
    if (d.mode) setMode(d.mode);
    if (d.kind && KIND_MAP[d.kind]) setKind(d.kind);
    if (d.values) setValues(d.values);
    if (d.design) setDesign({ ...DEFAULT_DESIGN, ...d.design });
    if (typeof d.label === "string") setLabel(d.label);
    if (d.barcode) setBarcode((b) => ({ ...b, ...d.barcode }));
    if (d.page) setPage({ ...EMPTY_PAGE, ...d.page });
    try {
      const open = sessionStorage.getItem(OPEN_KEY);
      if (open) {
        sessionStorage.removeItem(OPEN_KEY);
        const o = JSON.parse(open) as OpenRequest;
        setLabel(o.label || "");
        if (o.design) setDesign({ ...DEFAULT_DESIGN, ...o.design });
        if (o.code_type === "barcode") {
          setMode("barcode");
          setBarcode((b) => ({ ...b, value: o.payload }));
        } else if (o.code_type === "page" && o.page && o.id) {
          setMode("qr");
          setKind("page");
          setPage({ ...EMPTY_PAGE, ...o.page });
          setPageId(o.id);
          setIssued({ payload: `${siteOrigin()}/p/${o.id}`, type: "page", id: o.id, note: "Editing your published page." });
        } else {
          setMode("qr");
          const k = o.content_kind === "url" || /^https?:\/\//i.test(o.payload) ? "url" : "text";
          setKind(k);
          setValues((v) => ({ ...v, [k]: k === "url" ? { url: o.payload } : { text: o.payload } }));
          if (o.code_type === "protected" || o.code_type === "dynamic") {
            setIssued({ payload: o.payload, type: o.code_type === "protected" ? "protected" : "dynamic", id: o.id || "", note: "Reopened from My codes." });
          }
          if (o.id && o.code_type === "qr") setSavedId(o.id);
        }
      }
    } catch {
      /* ignore bad handoff */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const draft: Draft = { mode, kind, values, design, label, barcode, page };
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      /* quota: drop the logo from the draft and retry */
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, design: { ...design, logo: null } }));
      } catch {
        /* private mode */
      }
    }
  }, [hydrated, mode, kind, values, design, label, barcode, page]);

  const def = KIND_MAP[kind];
  const kindValues = values[kind] ?? defaultValues(kind);
  const setKindValues = (v: Record<string, string>) => {
    setValues((all) => ({ ...all, [kind]: v }));
    setIssued((i) => (i?.type === "page" ? i : null));
    setSavedId(null);
  };

  const custom = kind === "page" || kind === "sequence";
  const validation = custom ? null : def.validate?.(kindValues) ?? null;
  const builtPayload = custom || validation ? "" : def.build(kindValues);
  const qrText = issued?.payload ?? builtPayload;

  /* ---------- render ---------- */
  const qrResult = useMemo<{ rendered: Rendered | null; error: string | null }>(() => {
    if (mode !== "qr" || !qrText) return { rendered: null, error: null };
    try {
      const base = renderQrSvg(qrText, design);
      const r = attribute ? withAttribution(base, { background: design.transparent ? null : "#FFFFFF" }) : base;
      return { rendered: { svg: r.svg, width: r.width, height: r.height, text: qrText, isQr: true, transparent: design.transparent }, error: null };
    } catch (error) {
      return { rendered: null, error: error instanceof Error ? error.message : "Could not make this QR code." };
    }
  }, [mode, qrText, design, attribute]);

  const barcodeResult = useMemo<{ rendered: Rendered | null; error: string | null }>(() => {
    if (mode !== "barcode" || !hydrated) return { rendered: null, error: null };
    const value = issued?.type === "protected" ? issued.payload : barcode.value;
    if (!value.trim()) return { rendered: null, error: null };
    try {
      const base = makeBarcodeSvg(value, { showText: barcode.showText, format: issued ? "CODE128" : barcode.format, color: barcode.color });
      const r = attribute ? withAttribution(base, { background: "#FFFFFF" }) : base;
      return { rendered: { svg: r.svg, width: r.width, height: r.height, text: value, isQr: false }, error: null };
    } catch (error) {
      return { rendered: null, error: error instanceof Error ? error.message : "Could not make this barcode." };
    }
  }, [mode, hydrated, barcode, issued, attribute]);

  const current = mode === "barcode" ? barcodeResult : qrResult;
  const warnings = mode === "qr" ? designWarnings(design) : [];

  /* ---------- actions ---------- */
  function requireSignIn(what: string) {
    if (session) return true;
    toast.info(`Sign in to ${what}.`, { action: { label: "Sign in", onClick: () => (window.location.href = "/app/account") } });
    return false;
  }

  async function issueDynamic() {
    if (!isPro) return upgrade("Dynamic QR codes you can edit after printing");
    if (!requireSignIn("create a dynamic QR")) return;
    if (!isHttpUrl(kindValues.url || "")) return toast.error("Enter a valid website first.");
    setBusy(true);
    try {
      const created = await createDynamicLink(
        label.trim() || "Dynamic QR",
        normaliseUrl(kindValues.url),
        dynamic.maxScans ? Number(dynamic.maxScans) : null,
        dynamic.expiry ? new Date(dynamic.expiry).toISOString() : null,
      );
      const short = `${siteOrigin()}/r/${created.slug}`;
      setIssued({ payload: short, type: "dynamic", id: created.id, note: "Dynamic QR ready. Change where it points any time in My codes." });
      toast.success("Dynamic QR created.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the dynamic QR.");
    } finally {
      setBusy(false);
    }
  }

  async function issueProtected() {
    if (!isPro) return upgrade("PIN-protected codes");
    if (!requireSignIn("protect a code with a PIN")) return;
    if (!/^\d{4,8}$/.test(protect.pin)) return toast.error("Choose a PIN of 4 to 8 digits.");
    const content = mode === "barcode" ? barcode.value.trim() : builtPayload;
    if (!content) return toast.error("Add the content to protect first.");
    setBusy(true);
    try {
      if (mode === "barcode") {
        const saved = await createProtectedBarcode(label.trim() || "Protected barcode", content, protect.pin);
        setIssued({ payload: saved.id, type: "protected", id: saved.id, note: `Unlock link: ${siteOrigin()}/b/${saved.id}` });
      } else {
        const saved = await createProtectedCode(label.trim() || "Protected code", content, protect.pin);
        setIssued({ payload: `${siteOrigin()}/s/${saved.id}`, type: "protected", id: saved.id, note: "Protected QR ready. Share the PIN separately." });
      }
      setProtect({ on: true, pin: "" });
      toast.success("Protected code created.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not protect this code.");
    } finally {
      setBusy(false);
    }
  }

  async function publishPage() {
    if (!isPro) return upgrade("Link pages with menu and WhatsApp button");
    if (!requireSignIn("publish a page")) return;
    const clean = cleanPage(page);
    if (!clean.title) return toast.error("Give your page a title.");
    if (!clean.links.length && !clean.menu.length && !clean.whatsapp) return toast.error("Add at least one link, menu item or WhatsApp number.");
    const bad = clean.links.find((l) => !isHttpUrl(l.url));
    if (bad) return toast.error(`"${bad.title}" needs a valid web address.`);
    clean.links = clean.links.map((l) => ({ ...l, url: normaliseUrl(l.url) }));
    setBusy(true);
    try {
      const name = label.trim() || clean.title;
      if (pageId) {
        await updatePublicPage(pageId, name, clean);
        toast.success("Page updated. Your QR already shows the changes.");
      } else {
        const created = await createPublicPage(name, clean);
        setPageId(created.id);
        setIssued({ payload: `${siteOrigin()}/p/${created.id}`, type: "page", id: created.id, note: "Page published." });
        toast.success("Page published.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not publish the page.");
    } finally {
      setBusy(false);
    }
  }

  async function publishSequence() {
    if (!isPro) return upgrade("Message series: a new message on every scan");
    if (!requireSignIn("create a message series")) return;
    const messages = sequence.map((m) => m.trim()).filter(Boolean);
    if (messages.length < 2) return toast.error("Add at least two messages.");
    setBusy(true);
    try {
      const created = await createSequentialQr(label.trim() || "Message series", messages);
      setIssued({ payload: `${siteOrigin()}/q/${created.slug}`, type: "sequence", id: created.id, note: `Series ready: ${messages.length} messages. Track scans in My codes.` });
      toast.success("Message series created.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the series.");
    } finally {
      setBusy(false);
    }
  }

  async function onSave() {
    if (!requireSignIn("save codes")) return;
    const payload = mode === "barcode" ? barcode.value.trim() : qrText;
    if (!payload) return;
    setSaving(true);
    try {
      const saved = await saveCode({
        label: label.trim() || (mode === "barcode" ? "Barcode" : def.name),
        codeType: mode === "barcode" ? "barcode" : "qr",
        payload,
        contentKind: mode === "barcode" ? barcode.format : issued?.type || kind,
        design: mode === "qr" ? design : null,
      });
      setSavedId(saved.id);
      void logAnalytics("created", saved.id, { kind: mode === "barcode" ? "barcode" : kind });
      toast.success("Saved to My codes.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save this code.");
    } finally {
      setSaving(false);
    }
  }

  const isUrlKind = kind === "url";
  const canProtect = mode === "barcode" || (kind !== "page" && kind !== "url") || (isUrlKind && !dynamic.on);

  return (
    <div>
      <PageHeader
        title="Create"
        description="Pick what the code should do, make it yours, then download or save it."
        action={
          <div className="w-full sm:w-auto sm:min-w-[22rem]">
            <Segmented
              label="Code type"
              value={mode}
              onChange={(m) => {
                setMode(m);
                setIssued(null);
                setSavedId(null);
              }}
              options={[
                { value: "qr", label: <><QrCode className="size-4" /> QR code</> },
                { value: "barcode", label: <><Barcode className="size-4" /> Barcode</> },
                { value: "bulk", label: <><Layers className="size-4" /> Bulk</> },
              ]}
            />
          </div>
        }
      />

      {mode === "bulk" ? (
        <BulkPanel design={design} onDesignChange={setDesign} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
          <div className="min-w-0 space-y-5">
            {mode === "qr" ? (
              <>
                <Panel title="What should it do?">
                  <KindPicker
                    value={kind}
                    onChange={(k) => {
                      setKind(k);
                      setIssued(k === "page" && pageId ? { payload: `${siteOrigin()}/p/${pageId}`, type: "page", id: pageId, note: "" } : null);
                      setSavedId(null);
                      setDynamic((d) => ({ ...d, on: false }));
                      setProtect({ on: false, pin: "" });
                    }}
                  />
                </Panel>

                <Panel title={def.name} action={custom && !isPro ? <ProBadge /> : null}>
                  {kind === "sequence" ? (
                    <>
                      <SequenceBuilder
                        messages={sequence}
                        onChange={(m) => {
                          setSequence(m);
                          setIssued(null);
                        }}
                      />
                      <Button variant="primary" className="mt-5" busy={busy} disabled={issued?.type === "sequence"} onClick={() => void publishSequence()}>
                        {issued?.type === "sequence" ? "Created" : "Create series QR"}
                      </Button>
                    </>
                  ) : kind === "page" ? (
                    <>
                      <PageBuilder page={page} onChange={setPage} />
                      <div className="mt-5 flex flex-wrap items-center gap-3">
                        <Button variant="primary" busy={busy} onClick={() => void publishPage()}>
                          {pageId ? "Update page" : "Publish page"}
                        </Button>
                        {pageId ? (
                          <a href={`/p/${pageId}`} target="_blank" rel="noreferrer" className="text-sm font-semibold text-gold-deep underline-offset-4 hover:underline">
                            Open page
                          </a>
                        ) : null}
                        {pageId ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setPageId(null);
                              setIssued(null);
                              setPage(EMPTY_PAGE);
                            }}
                          >
                            Start a new page
                          </Button>
                        ) : null}
                      </div>
                    </>
                  ) : (
                    <KindForm def={def} values={kindValues} onChange={setKindValues} />
                  )}
                  {validation && Object.keys(kindValues).some((k) => kindValues[k] && !["mode", "security", "hidden"].includes(k)) ? (
                    <p className="mt-3 text-sm text-mute">{validation}</p>
                  ) : null}

                  {isUrlKind ? (
                    <div className="mt-5 space-y-4 rounded-2xl bg-sunk p-4">
                      <Toggle
                        checked={dynamic.on}
                        onChange={(on) => {
                          if (on && !isPro) return upgrade("Dynamic QR codes you can edit after printing");
                          setDynamic((d) => ({ ...d, on }));
                          setIssued(null);
                        }}
                        label={<span className="inline-flex items-center gap-2"><Repeat2 className="size-4 text-gold-deep" /> Editable after printing {!isPro ? <ProBadge /> : null}</span>}
                        description="Change where the QR points later, count scans, and set an expiry or scan limit."
                      />
                      {dynamic.on ? (
                        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                          <Field label="Stop after" optional>
                            <Input inputMode="numeric" placeholder="e.g. 500 scans" value={dynamic.maxScans} onChange={(e) => setDynamic((d) => ({ ...d, maxScans: e.target.value.replace(/\D/g, "").slice(0, 7) }))} />
                          </Field>
                          <Field label="Expires" optional>
                            <Input type="datetime-local" value={dynamic.expiry} onChange={(e) => setDynamic((d) => ({ ...d, expiry: e.target.value }))} />
                          </Field>
                          <Button variant="primary" busy={busy} disabled={!!validation || issued?.type === "dynamic"} onClick={() => void issueDynamic()}>
                            {issued?.type === "dynamic" ? "Created" : "Create dynamic QR"}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </Panel>
              </>
            ) : (
              <Panel title="Barcode" description="For products, stock labels, tickets and ID cards.">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Type" hint={BARCODE_FORMATS.find((f) => f.value === barcode.format)?.hint}>
                    <Select
                      value={barcode.format}
                      disabled={issued?.type === "protected"}
                      onChange={(e) => {
                        setBarcode((b) => ({ ...b, format: e.target.value as BarcodeFormat }));
                        setSavedId(null);
                      }}
                    >
                      {BARCODE_FORMATS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Value" error={barcode.value ? barcodeBlockReason(barcode.value, barcode.format) : null}>
                    <Input
                      value={barcode.value}
                      placeholder={barcode.format === "CODE128" ? "KC-0001" : "5901234123457"}
                      onChange={(e) => {
                        setBarcode((b) => ({ ...b, value: e.target.value }));
                        setIssued(null);
                        setSavedId(null);
                      }}
                    />
                  </Field>
                  <Field label="Bar colour">
                    <Input type="color" value={barcode.color} onChange={(e) => setBarcode((b) => ({ ...b, color: e.target.value }))} className="h-11 p-1" />
                  </Field>
                  <div className="flex items-end pb-2">
                    <div className="w-full">
                      <Toggle checked={barcode.showText} onChange={(v) => setBarcode((b) => ({ ...b, showText: v }))} label="Show the number under the bars" />
                    </div>
                  </div>
                </div>
              </Panel>
            )}

            {mode !== "qr" || !custom ? (
              <Panel>
                <Toggle
                  checked={protect.on}
                  disabled={!canProtect}
                  onChange={(on) => {
                    if (on && !isPro) return upgrade("PIN-protected codes");
                    setProtect({ on, pin: "" });
                    if (!on && issued?.type === "protected") setIssued(null);
                  }}
                  label={<span className="inline-flex items-center gap-2"><Lock className="size-4 text-gold-deep" /> Require a PIN to open {!isPro ? <ProBadge /> : null}</span>}
                  description={
                    mode === "barcode"
                      ? "The barcode holds a private ID. Anyone who scans it in King Codes is asked for the PIN."
                      : "Scanning opens a private page that asks for the PIN before showing the content."
                  }
                />
                {protect.on && issued?.type !== "protected" ? (
                  <div className="mt-4 flex flex-wrap items-end gap-3">
                    <Field label="PIN (4 to 8 digits)" className="w-40">
                      <Input
                        inputMode="numeric"
                        autoComplete="new-password"
                        type="password"
                        value={protect.pin}
                        onChange={(e) => setProtect((p) => ({ ...p, pin: e.target.value.replace(/\D/g, "").slice(0, 8) }))}
                      />
                    </Field>
                    <Button variant="primary" busy={busy} disabled={protect.pin.length < 4} onClick={() => void issueProtected()}>
                      Protect code
                    </Button>
                  </div>
                ) : null}
              </Panel>
            ) : null}

            {mode === "qr" ? (
              <div>
                <Panel title="Design" description="Colours, shapes, your logo and a call-to-action frame.">
                  <DesignPanel design={design} onChange={setDesign} />
                </Panel>
              </div>
            ) : null}
          </div>

          <aside className="min-w-0 lg:sticky lg:top-6 lg:self-start">
            <div className="mb-3">
              <Field label="Name" optional htmlFor="kc-label" hint="Used for file names and in My codes.">
                <Input id="kc-label" value={label} maxLength={80} placeholder={mode === "barcode" ? "Shelf label A1" : `${def.name} QR`} onChange={(e) => setLabel(e.target.value)} />
              </Field>
            </div>
            <PreviewCard
              rendered={current.rendered}
              error={current.error}
              label={label}
              savedId={savedId}
              canSave={!issued || issued.type === "dynamic"}
              saving={saving}
              onSave={() => void onSave()}
              placeholder={
                mode === "barcode"
                  ? "Type a value to see your barcode."
                  : kind === "page"
                    ? "Publish your page to get its QR code."
                    : kind === "sequence"
                      ? "Create the series to get its QR code."
                    : "Fill in the details to see your QR code."
              }
              caption={
                issued ? (
                  <IssuedNote issued={issued} />
                ) : warnings.length ? (
                  <ul className="space-y-1">
                    {warnings.map((w) => (
                      <li key={w.text} className={w.level === "error" ? "text-danger" : "text-warn"}>
                        {w.text}
                      </li>
                    ))}
                  </ul>
                ) : null
              }
              footer={
                !session ? (
                  <p className="text-sm text-mute">
                    Creating and downloading is free with no account.{" "}
                    <Link to="/app/account" className="font-semibold text-gold-deep underline-offset-4 hover:underline">
                      Sign in
                    </Link>{" "}
                    to save codes and track scans.
                  </p>
                ) : null
              }
            />
          </aside>
        </div>
      )}
    </div>
  );
}

function IssuedNote({ issued }: { issued: Issued }) {
  const unlock = issued.type === "protected" && !issued.payload.startsWith("http") ? `${siteOrigin()}/b/${issued.id}` : null;
  const link = unlock || (issued.payload.startsWith("http") ? issued.payload : null);
  return (
    <Notice tone="ok">
      <p className="font-semibold">{issued.note}</p>
      {link ? (
        <div className="mt-2 flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-lg bg-card px-2 py-1 text-xs text-ink">{link}</code>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Copy link"
            onClick={() => void navigator.clipboard?.writeText(link).then(() => toast.success("Link copied."))}
          >
            <Copy className="size-4" />
          </Button>
        </div>
      ) : null}
    </Notice>
  );
}
