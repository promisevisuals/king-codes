import clsx from "clsx";
import { ChevronDown, ImagePlus, RotateCcw, Trash2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, Field, Input, ProBadge, Select, Toggle } from "@/components/ui";
import { DEFAULT_DESIGN, PRESETS, withPreset, type DotStyle, type EyeStyle, type FrameStyle, type QrDesign } from "@/lib/qr/design";
import { readLogo } from "@/lib/qr/export";
import { renderQrSvg } from "@/lib/qr/render";
import { useApp } from "@/lib/app-state";

const DOTS: { value: DotStyle; label: string }[] = [
  { value: "square", label: "Square" },
  { value: "rounded", label: "Rounded" },
  { value: "dots", label: "Dots" },
  { value: "classy", label: "Classy" },
  { value: "diamond", label: "Diamond" },
];
const EYES: { value: EyeStyle; label: string }[] = [
  { value: "square", label: "Square" },
  { value: "rounded", label: "Soft" },
  { value: "circle", label: "Circle" },
  { value: "leaf", label: "Leaf" },
];
const FRAMES: { value: FrameStyle; label: string }[] = [
  { value: "none", label: "None" },
  { value: "label-bottom", label: "Label below" },
  { value: "label-top", label: "Label above" },
  { value: "badge", label: "Badge" },
];

function Section({ title, children, defaultOpen = false, badge }: { title: string; children: ReactNode; defaultOpen?: boolean; badge?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-line first:border-t-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 py-3.5 text-left"
      >
        <span className="flex items-center gap-2 font-semibold text-ink">
          {title} {badge}
        </span>
        <ChevronDown className={clsx("size-4 text-mute transition", open && "rotate-180")} />
      </button>
      {open ? <div className="space-y-4 pb-5">{children}</div> : null}
    </div>
  );
}

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-card pl-1.5 pr-3 focus-within:border-gold">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          aria-label={label}
          className="size-8 cursor-pointer rounded-lg border-0 bg-transparent p-0"
        />
        <input
          value={value}
          onChange={(e) => {
            const v = e.target.value.trim();
            if (/^#?[0-9a-f]{0,6}$/i.test(v)) onChange(v.startsWith("#") ? v.toUpperCase() : `#${v.toUpperCase()}`);
          }}
          className="w-full min-w-0 bg-transparent font-mono text-sm uppercase text-ink outline-none"
          aria-label={`${label} hex value`}
        />
      </div>
    </Field>
  );
}

/** Tiny live swatch of a style, drawn with the real renderer. */
function StyleSwatch({ design }: { design: QrDesign }) {
  const svg = useMemo(() => {
    try {
      return renderQrSvg("KING", { ...design, logo: null, frame: "none", margin: 1 }).svg;
    } catch {
      return "";
    }
  }, [design]);
  return <span className="block size-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function DesignPanel({ design, onChange }: { design: QrDesign; onChange: (d: QrDesign) => void }) {
  const { isPro, upgrade } = useApp();
  const set = <K extends keyof QrDesign>(key: K, value: QrDesign[K]) => onChange({ ...design, [key]: value });
  const [logoBusy, setLogoBusy] = useState(false);

  async function onLogo(file?: File) {
    if (!file) return;
    if (!isPro) {
      upgrade("Your logo in the centre of the QR");
      return;
    }
    setLogoBusy(true);
    try {
      const logo = await readLogo(file);
      onChange({ ...design, logo, ecc: "H" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not read this image.");
    } finally {
      setLogoBusy(false);
    }
  }

  return (
    <div>
      <Section title="Style" defaultOpen>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {PRESETS.map((p) => {
            const d = withPreset(design, p);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onChange(withPreset(design, p))}
                className="group flex flex-col items-center gap-1.5 rounded-xl p-1.5 text-xs font-semibold text-mute hover:bg-sunk hover:text-ink"
              >
                <span className="block size-14 overflow-hidden rounded-lg bg-white p-1 shadow-card">
                  <StyleSwatch design={d} />
                </span>
                {p.name}
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Colours">
        <div className="grid grid-cols-2 gap-3">
          <ColorInput label="Code" value={design.fg} onChange={(v) => set("fg", v)} />
          <ColorInput label="Background" value={design.bg} onChange={(v) => set("bg", v)} />
        </div>
        <Toggle
          checked={!!design.gradient}
          onChange={(on) => set("gradient", on ? { to: "#B8862A", angle: 135 } : null)}
          label="Gradient"
          description="Blend the code from one colour to another."
        />
        {design.gradient ? (
          <div className="grid grid-cols-2 gap-3">
            <ColorInput label="Blend to" value={design.gradient.to} onChange={(v) => set("gradient", { ...design.gradient!, to: v })} />
            <Field label={`Direction · ${design.gradient.angle}°`}>
              <input
                type="range"
                min={0}
                max={315}
                step={45}
                value={design.gradient.angle}
                onChange={(e) => set("gradient", { ...design.gradient!, angle: Number(e.target.value) })}
                className="mt-3 w-full accent-[var(--color-gold)]"
              />
            </Field>
          </div>
        ) : null}
        <Toggle
          checked={!!design.eyeColor}
          onChange={(on) => set("eyeColor", on ? "#B8862A" : null)}
          label="Different colour for the corner squares"
        />
        {design.eyeColor ? <ColorInput label="Corner squares" value={design.eyeColor} onChange={(v) => set("eyeColor", v)} /> : null}
        <Toggle
          checked={design.transparent}
          onChange={(v) => set("transparent", v)}
          label="Transparent background"
          description="For placing on your own artwork. PNG and SVG only."
        />
      </Section>

      <Section title="Shapes">
        <Field label="Pattern">
          <div className="grid grid-cols-5 gap-2">
            {DOTS.map((d) => (
              <button
                key={d.value}
                type="button"
                aria-pressed={design.dot === d.value}
                onClick={() => set("dot", d.value)}
                className={clsx(
                  "flex flex-col items-center gap-1 rounded-xl border p-2 text-xs font-semibold",
                  design.dot === d.value ? "border-gold bg-gold-soft text-ink" : "border-line text-mute hover:text-ink",
                )}
              >
                <span className="block size-10 rounded bg-white p-0.5">
                  <StyleSwatch design={{ ...DEFAULT_DESIGN, dot: d.value, eye: design.eye }} />
                </span>
                {d.label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Corner squares" hint="Circle and Leaf look striking but a few older scanners prefer Square or Soft. Watch the scan check.">
          <div className="grid grid-cols-4 gap-2">
            {EYES.map((d) => (
              <button
                key={d.value}
                type="button"
                aria-pressed={design.eye === d.value}
                onClick={() => set("eye", d.value)}
                className={clsx(
                  "flex flex-col items-center gap-1 rounded-xl border p-2 text-xs font-semibold",
                  design.eye === d.value ? "border-gold bg-gold-soft text-ink" : "border-line text-mute hover:text-ink",
                )}
              >
                <span className="block size-10 rounded bg-white p-0.5">
                  <StyleSwatch design={{ ...DEFAULT_DESIGN, dot: design.dot, eye: d.value }} />
                </span>
                {d.label}
              </button>
            ))}
          </div>
        </Field>
      </Section>

      <Section title="Logo" badge={isPro ? null : <ProBadge />}>
        {design.logo ? (
          <div className="flex items-center gap-3">
            <img src={design.logo} alt="Your logo" className="size-14 rounded-xl bg-white object-contain p-1 shadow-card" />
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-card px-3 text-sm font-semibold text-ink shadow-card hover:bg-sunk">
                <ImagePlus className="size-4" /> Replace
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => void onLogo(e.target.files?.[0])} />
              </label>
              <Button size="sm" variant="danger" onClick={() => onChange({ ...design, logo: null })}>
                <Trash2 className="size-4" /> Remove
              </Button>
            </div>
          </div>
        ) : (
          <label
            className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-line bg-sunk/50 text-sm text-mute hover:border-gold hover:text-ink"
            onClick={(e) => {
              if (!isPro) {
                e.preventDefault();
                upgrade("Your logo in the centre of the QR");
              }
            }}
          >
            <ImagePlus className="size-5" />
            <span className="font-semibold text-ink">{logoBusy ? "Reading logo…" : "Upload your logo"}</span>
            <span>PNG, JPG, SVG or WebP, under 5 MB</span>
            <input type="file" accept="image/*" className="sr-only" disabled={logoBusy} onChange={(e) => void onLogo(e.target.files?.[0])} />
          </label>
        )}
        {design.logo ? (
          <>
            <Field label={`Logo size · ${Math.round(design.logoSize * 100)}%`} hint="Error correction is set to High automatically so the code still scans.">
              <input
                type="range"
                min={0.14}
                max={0.3}
                step={0.01}
                value={design.logoSize}
                onChange={(e) => set("logoSize", Number(e.target.value))}
                className="w-full accent-[var(--color-gold)]"
              />
            </Field>
            <Toggle checked={design.logoPlate} onChange={(v) => set("logoPlate", v)} label="White plate behind logo" />
          </>
        ) : null}
      </Section>

      <Section title="Frame">
        <div className="grid grid-cols-4 gap-2">
          {FRAMES.map((fr) => (
            <button
              key={fr.value}
              type="button"
              aria-pressed={design.frame === fr.value}
              onClick={() => set("frame", fr.value)}
              className={clsx(
                "min-h-11 rounded-xl border px-2 text-sm font-semibold",
                design.frame === fr.value ? "border-gold bg-gold-soft text-ink" : "border-line text-mute hover:text-ink",
              )}
            >
              {fr.label}
            </button>
          ))}
        </div>
        {design.frame !== "none" ? (
          <>
            <Field label="Frame text">
              <Input value={design.frameText} maxLength={28} onChange={(e) => set("frameText", e.target.value)} placeholder="Scan me" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <ColorInput label="Frame colour" value={design.frameColor} onChange={(v) => set("frameColor", v)} />
              <ColorInput label="Text colour" value={design.frameTextColor} onChange={(v) => set("frameTextColor", v)} />
            </div>
          </>
        ) : null}
      </Section>

      <Section title="Advanced">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Quiet zone" hint="White border around the code. Keep 2 or more for print.">
            <Select value={design.margin} onChange={(e) => set("margin", Number(e.target.value))}>
              {[0, 1, 2, 3, 4, 6].map((m) => (
                <option key={m} value={m}>
                  {m} modules
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Error correction" hint={design.logo ? "Locked to High while a logo is used." : "Higher survives scratches and smudges."}>
            <Select value={design.logo ? "H" : design.ecc} disabled={!!design.logo} onChange={(e) => set("ecc", e.target.value as QrDesign["ecc"])}>
              <option value="L">Low (7%)</option>
              <option value="M">Medium (15%)</option>
              <option value="Q">Quartile (25%)</option>
              <option value="H">High (30%)</option>
            </Select>
          </Field>
        </div>
        <Button size="sm" variant="ghost" onClick={() => onChange({ ...DEFAULT_DESIGN, logo: design.logo })}>
          <RotateCcw className="size-4" /> Reset design
        </Button>
      </Section>
    </div>
  );
}
